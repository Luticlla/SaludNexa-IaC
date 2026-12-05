BEGIN;

CREATE TABLE teleconsultas (
    cita_id           UUID PRIMARY KEY REFERENCES citas(id),
    chime_meeting_id  VARCHAR(64) NOT NULL,
    creado_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
    finalizado_en     TIMESTAMPTZ
);

COMMIT;
