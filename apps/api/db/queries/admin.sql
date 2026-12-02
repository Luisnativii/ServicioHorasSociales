-- name: CreateAdministrador :one
INSERT INTO horas_sociales.administrador (correo, contrasena_hash)
VALUES ($1, $2)
RETURNING *;

-- name: GetAdministradorPorCorreo :one
SELECT * FROM horas_sociales.administrador WHERE correo = $1;

-- name: GetAdministradorPorID :one
SELECT * FROM horas_sociales.administrador WHERE id = $1;

-- name: ListAdministradores :many
SELECT id, correo, activo, creado_en, actualizado_en, rol
FROM horas_sociales.administrador
ORDER BY
  CASE WHEN sqlc.arg(descendente)::boolean THEN creado_en END DESC,
  CASE WHEN sqlc.arg(descendente)::boolean THEN id END DESC,
  CASE WHEN NOT sqlc.arg(descendente)::boolean THEN creado_en END ASC,
  CASE WHEN NOT sqlc.arg(descendente)::boolean THEN id END ASC
LIMIT sqlc.arg(limite)::integer OFFSET sqlc.arg(desplazamiento)::bigint;

-- name: SetAdministradorActivo :one
UPDATE horas_sociales.administrador
SET activo = $2, actualizado_en = now(),
    version_sesion = version_sesion + CASE WHEN activo <> $2 THEN 1 ELSE 0 END
WHERE id = $1 AND rol = 'ADMIN'
RETURNING *;

-- name: CountAdministradores :one
SELECT count(*)::int AS total FROM horas_sociales.administrador;

-- name: ResetAdministradorPassword :one
UPDATE horas_sociales.administrador
SET contrasena_hash = $2, actualizado_en = now(), version_sesion = version_sesion + 1
WHERE id = $1 AND rol = 'ADMIN'
RETURNING *;

-- name: GetAdministradorSesion :one
SELECT id, correo, activo, rol, version_sesion
FROM horas_sociales.administrador WHERE id = $1;
