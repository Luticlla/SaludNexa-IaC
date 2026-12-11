BEGIN;

-- Lo que respondió la pasarela, para reconciliar pagos que quedaron en duda.
ALTER TABLE pagos
    ADD COLUMN pasarela_estado  VARCHAR(30),
    ADD COLUMN pasarela_detalle VARCHAR(60),
    ADD COLUMN intentos         INT NOT NULL DEFAULT 0 CHECK (intentos >= 0),
    ADD COLUMN actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now();

-- Un mismo cobro de la pasarela no puede quedar asociado a dos citas.
CREATE UNIQUE INDEX uq_pagos_pasarela
    ON pagos (pasarela_pago_id)
    WHERE pasarela_pago_id IS NOT NULL;

COMMIT;
