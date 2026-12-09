-- Ejecutar como propietario del esquema del Core después de su migración 019
-- y del aprovisionamiento del rol de Servicio. El rol se pasa con -v app_role=...
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('hs.servicio_app_role', :'app_role', true);
DO $guard$
DECLARE
    app_role_oid oid := current_setting('hs.servicio_app_role')::regrole;
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE oid = app_role_oid AND rolcanlogin
        AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
        OR has_schema_privilege(app_role_oid, 'public', 'CREATE')
        OR has_any_column_privilege(app_role_oid, 'public.users', 'SELECT')
        OR has_column_privilege(app_role_oid, 'public.students', 'dui_hash', 'SELECT, UPDATE')
        OR has_column_privilege(app_role_oid, 'public.students', 'dui_cifrado', 'SELECT, UPDATE')
        OR has_column_privilege(app_role_oid, 'public.projects', 'naturaleza', 'UPDATE')
        OR has_table_privilege(app_role_oid, 'public.hour_movements', 'DELETE, UPDATE, TRUNCATE')
    THEN
        RAISE EXCEPTION 'El rol de Servicio no está aislado del propietario del Core';
    END IF;
END;
$guard$;

GRANT USAGE ON SCHEMA public TO :"app_role";
GRANT SELECT ON public.faculties, public.careers, public.geo_departments,
    public.geo_municipalities, public.geo_districts, public.student_career_periods TO :"app_role";
GRANT SELECT (id, carnet, nombres, apellidos, nombre_completo, correo_institucional, career_id, activo, genero),
    INSERT (carnet, nombres, apellidos, correo_institucional, career_id),
    UPDATE (carnet, nombres, apellidos, correo_institucional, career_id)
    ON public.students TO :"app_role";
GRANT SELECT (id, nombre, codigo_css, activo, district_id, ubicacion, contacto_nombre, contacto_email, telefono, contacto_extension),
    INSERT (nombre, district_id, contacto_nombre, contacto_email, telefono, contacto_extension),
    UPDATE (activo, nombre, district_id, contacto_nombre, contacto_email, telefono, contacto_extension)
    ON public.institutions TO :"app_role";
GRANT SELECT (id, institution_id, district_id, titulo, descripcion, correlativo_css, naturaleza, estado,
        fecha_inicio, fecha_cierre, cupos, atributos, ubicacion, updated_at),
    INSERT (institution_id, district_id, titulo, descripcion, naturaleza, estado, fecha_inicio, cupos),
    UPDATE (district_id, titulo, descripcion, fecha_inicio, cupos, estado, fecha_cierre)
    ON public.projects TO :"app_role";
GRANT EXECUTE ON FUNCTION public.fn_servicio_project_naturaleza(uuid, text) TO :"app_role";
GRANT EXECUTE ON FUNCTION public.fn_servicio_revocar_hora(uuid, uuid) TO :"app_role";
GRANT SELECT (id, project_id, student_id, estado, asignada_en, cerrada_en),
    INSERT (project_id, student_id), UPDATE (estado, cerrada_en)
    ON public.project_enrollments TO :"app_role";
GRANT SELECT (id, enrollment_id, horas, naturaleza, fecha_horas, registrado_en, solicitud_id, origen,
        concepto, descripcion, registrado_por, categoria_horas, aplicativo_origen),
    INSERT (enrollment_id, horas, naturaleza, fecha_horas, solicitud_id, origen, concepto, categoria_horas, aplicativo_origen)
    ON public.hour_movements TO :"app_role";
GRANT INSERT (tabla, registro_id, operacion, datos_antes, datos_despues, actor)
    ON public.auditoria TO :"app_role";
COMMIT;
