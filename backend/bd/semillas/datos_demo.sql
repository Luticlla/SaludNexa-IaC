-- Datos de prueba para desarrollo local. No se corre en AWS.
-- Se puede volver a ejecutar sin duplicar nada.
-- Los correos usan el dominio .test (reservado) para no escribirle a nadie por error.

BEGIN;

INSERT INTO regiones (nombre)
VALUES ('La Libertad'), ('Cajamarca'), ('Lambayeque')
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO especialidades (nombre)
VALUES ('Medicina General'), ('Cardiología'), ('Pediatría'), ('Dermatología')
ON CONFLICT (nombre) DO NOTHING;

-- cognito_sub = token que se usa en modo local (AUTH_MODE=local)
INSERT INTO usuarios (cognito_sub, nombres, correo, telefono, rol) VALUES
  ('local-paciente-1', 'Ana Lucía Torres Mendoza',    'ana.torres@correo.test',     '+51948215307', 'paciente'),
  ('local-paciente-2', 'José Manuel Rodríguez Paredes', 'jmrodriguez@correo.test',  '+51976402118', 'paciente'),
  ('local-paciente-3', 'María Fernanda Sánchez Cruz', 'mafe.sanchez@correo.test',   '+51963580244', 'paciente'),
  ('local-paciente-4', 'Pedro Alvarado Linares',      'pedro.alvarado@correo.test', NULL,           'paciente'),
  ('local-medico-1',   'Luis Alberto Vega Castillo',  'lvega@saludnexa.test',       '+51944718052', 'medico'),
  ('local-medico-2',   'Rosa Elena Quispe Huamán',    'rquispe@saludnexa.test',     '+51952306471', 'medico'),
  ('local-medico-3',   'Jorge Chávez Ramírez',        'jchavez@saludnexa.test',     '+51979114630', 'medico'),
  ('local-medico-4',   'Carmen Zapata Ruiz',          'czapata@saludnexa.test',     '+51941837295', 'medico'),
  ('local-gerencia-1', 'Marco Antonio Díaz Salazar',  'mdiaz@saludnexa.test',       NULL,           'gerencia')
ON CONFLICT (cognito_sub) DO NOTHING;

INSERT INTO medicos (usuario_id, cmp, especialidad_id, region_id, tarifa)
SELECT u.id, m.cmp, e.id, r.id, m.tarifa
FROM (VALUES
  ('local-medico-1', '045812', 'Cardiología',      'La Libertad', 120.00),
  ('local-medico-2', '052371', 'Pediatría',        'Cajamarca',    80.00),
  ('local-medico-3', '061204', 'Medicina General', 'Lambayeque',   50.00),
  ('local-medico-4', '038957', 'Dermatología',     'La Libertad',  90.00)
) AS m (sub, cmp, especialidad, region, tarifa)
JOIN usuarios u       ON u.cognito_sub = m.sub
JOIN especialidades e ON e.nombre = m.especialidad
JOIN regiones r       ON r.nombre = m.region
ON CONFLICT (usuario_id) DO NOTHING;

-- Citas alrededor de hoy (hora de Perú). Solo se cargan si la tabla está vacía.
-- La de Ana con el Dr. Vega debe ser la más antigua: la usan las pruebas de teleconsulta.
WITH datos (paciente, medico, dia, hora, motivo, modalidad, estado, creada_hace) AS (
  VALUES
    ('local-paciente-1', 'local-medico-1',  1, time '10:00',
     'Control de presión. Tomo losartán desde marzo y esta semana me ha salido alta en las mañanas.',
     'virtual', 'confirmada', 9),
    ('local-paciente-4', 'local-medico-4', -5, time '11:00',
     'Manchas en los brazos que pican',
     'presencial', 'cancelada', 8),
    ('local-paciente-2', 'local-medico-3', -3, time '09:30',
     'Dolor de garganta y fiebre desde el domingo',
     'presencial', 'atendida', 5),
    ('local-paciente-3', 'local-medico-2',  2, time '16:00',
     'Mi hijo de 3 años tiene tos en las noches hace una semana',
     'virtual', 'pendiente', 1)
),
nuevas AS (
  INSERT INTO citas (paciente_id, medico_id, inicio, fin, motivo, modalidad, estado, creado_en)
  SELECT p.id, m.id,
         (hoy + d.dia + d.hora) AT TIME ZONE 'America/Lima',
         (hoy + d.dia + d.hora + interval '30 minutes') AT TIME ZONE 'America/Lima',
         d.motivo, d.modalidad, d.estado,
         now() - make_interval(days => d.creada_hace)
  FROM datos d
  CROSS JOIN (SELECT (now() AT TIME ZONE 'America/Lima')::date AS hoy) AS lima
  JOIN usuarios p ON p.cognito_sub = d.paciente
  JOIN usuarios m ON m.cognito_sub = d.medico
  WHERE NOT EXISTS (SELECT 1 FROM citas)
  RETURNING id, medico_id, estado, creado_en
)
-- La consulta ya atendida quedó pagada con Mercado Pago
INSERT INTO pagos (cita_id, monto, pasarela_pago_id, estado, creado_en)
SELECT n.id, md.tarifa, '1325870461', 'pagado', n.creado_en
FROM nuevas n
JOIN medicos md ON md.usuario_id = n.medico_id
WHERE n.estado = 'atendida';

COMMIT;
