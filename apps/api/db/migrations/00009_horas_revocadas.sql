-- +goose Up
CREATE TABLE horas_sociales.hora_revocada (
    movimiento_id uuid PRIMARY KEY REFERENCES horas_sociales.autor_movimiento(movimiento_id),
    solicitud_id uuid NOT NULL UNIQUE,
    estudiante_id uuid NOT NULL,
    revocada_por uuid NOT NULL,
    motivo text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 1 AND 500),
    revocada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- +goose StatementBegin
DO $$ BEGIN
    IF to_regrole('hs_app') IS NOT NULL THEN
        REVOKE UPDATE, DELETE, TRUNCATE ON horas_sociales.hora_revocada FROM hs_app;
    END IF;
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    RAISE EXCEPTION 'Rollback de revocaciones de horas deshabilitado';
END $$;
-- +goose StatementEnd
