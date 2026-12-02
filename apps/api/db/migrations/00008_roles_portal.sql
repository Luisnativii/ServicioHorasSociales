-- +goose Up
ALTER TABLE horas_sociales.administrador
  ADD COLUMN rol text NOT NULL DEFAULT 'ADMIN',
  ADD COLUMN version_sesion integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT administrador_rol_valido CHECK (rol IN ('ADMIN', 'SOPORTE')),
  ADD CONSTRAINT administrador_soporte_activo CHECK (rol <> 'SOPORTE' OR activo);
CREATE UNIQUE INDEX administrador_soporte_unico
  ON horas_sociales.administrador (rol) WHERE rol = 'SOPORTE';

-- +goose StatementBegin
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'hs_app') THEN
    REVOKE INSERT, UPDATE, DELETE ON horas_sociales.administrador FROM hs_app;
    GRANT INSERT (correo, contrasena_hash),
      UPDATE (activo, actualizado_en, contrasena_hash, version_sesion)
      ON horas_sociales.administrador TO hs_app;
  END IF;
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
  RAISE EXCEPTION 'Rollback de roles deshabilitado para conservar la protección de cuentas';
END $$;
-- +goose StatementEnd
