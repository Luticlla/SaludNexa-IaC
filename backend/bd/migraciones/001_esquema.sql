-- =========================================================
-- SaludNexa Perú · Migración 001: esquema inicial
-- =========================================================

BEGIN;

-- Permite combinar igualdad (médico) y rangos (horario) en una restricción EXCLUDE
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE regiones (
    id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre  VARCHAR(60) NOT NULL UNIQUE
);

CREATE TABLE especialidades (
    id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre  VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE usuarios (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cognito_sub  VARCHAR(64)  NOT NULL UNIQUE,
    nombres      VARCHAR(120) NOT NULL,
    correo       VARCHAR(120) NOT NULL,
    telefono     VARCHAR(20),
    rol          VARCHAR(20)  NOT NULL
                 CHECK (rol IN ('paciente', 'medico', 'gerencia')),
    creado_en    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- El correo es único sin importar mayúsculas: Ana@x.pe y ana@x.pe son la misma persona
CREATE UNIQUE INDEX uq_usuarios_correo ON usuarios (lower(correo));

CREATE TABLE medicos (
    usuario_id       UUID PRIMARY KEY REFERENCES usuarios(id),
    cmp              VARCHAR(20) NOT NULL UNIQUE,
    especialidad_id  INT NOT NULL REFERENCES especialidades(id),
    region_id        INT NOT NULL REFERENCES regiones(id),
    tarifa           NUMERIC(8,2) NOT NULL CHECK (tarifa >= 0)
);

CREATE TABLE citas (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    paciente_id  UUID NOT NULL REFERENCES usuarios(id),
    medico_id    UUID NOT NULL REFERENCES medicos(usuario_id),
    inicio       TIMESTAMPTZ NOT NULL,
    fin          TIMESTAMPTZ NOT NULL,
    motivo       TEXT,
    modalidad    VARCHAR(20) NOT NULL DEFAULT 'virtual'
                 CHECK (modalidad IN ('virtual', 'presencial')),
    estado       VARCHAR(20) NOT NULL DEFAULT 'pendiente'
                 CHECK (estado IN ('pendiente', 'confirmada', 'cancelada', 'atendida')),
    creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_citas_horario CHECK (fin > inicio),
    -- Un médico no puede tener dos citas activas que se crucen (10:00-10:30 choca con 10:15-10:45)
    CONSTRAINT ex_citas_medico_horario EXCLUDE USING gist (
        medico_id WITH =,
        tstzrange(inicio, fin) WITH &&
    ) WHERE (estado <> 'cancelada')
);

CREATE TABLE pagos (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cita_id           UUID NOT NULL UNIQUE REFERENCES citas(id),
    monto             NUMERIC(8,2) NOT NULL CHECK (monto >= 0),
    moneda            VARCHAR(3) NOT NULL DEFAULT 'PEN' CHECK (moneda ~ '^[A-Z]{3}$'),
    pasarela_pago_id  VARCHAR(60),                  -- id del pago en Mercado Pago
    estado            VARCHAR(20) NOT NULL DEFAULT 'pendiente'
                      CHECK (estado IN ('pendiente', 'pagado', 'fallido', 'reembolsado')),
    creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================
-- Índices: aceleran las búsquedas (ligados a los RNF)
-- =========================================================

-- RNF-29: buscar médicos por especialidad y región en < 1,5 s
CREATE INDEX idx_medicos_busqueda ON medicos (especialidad_id, region_id);

-- RNF-26: cargar la agenda del día de un médico en < 1 s
CREATE INDEX idx_citas_medico_inicio ON citas (medico_id, inicio);

-- RNF-20: abrir el historial de un paciente en < 2 s
CREATE INDEX idx_citas_paciente ON citas (paciente_id, inicio DESC);

COMMIT;
