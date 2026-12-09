\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT current_database() AS base, current_setting('server_version') AS version;
SELECT name, checksum IS NOT NULL AS verificada FROM public.schema_migrations ORDER BY name;
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
    AND (table_name, column_name) IN (
        ('institutions','contacto_extension'), ('hour_movements','origen'),
        ('hour_movements','concepto'), ('hour_movements','categoria_horas'),
        ('hour_movements','aplicativo_origen'), ('students','genero')
    )
ORDER BY table_name, column_name;
SELECT to_regclass('public.student_career_periods') AS vigencias,
       to_regclass('public.goose_db_version') AS registro_goose,
       to_regprocedure('public.fn_servicio_project_naturaleza(uuid,text)') AS cambio_naturaleza;
SELECT conrelid::regclass AS tabla, conname, pg_get_constraintdef(oid) AS definicion
FROM pg_constraint
WHERE conrelid IN ('public.projects'::regclass, 'public.project_enrollments'::regclass,
    'public.institutions'::regclass, 'public.hour_movements'::regclass)
    AND contype = 'c'
ORDER BY tabla, conname;
SELECT (SELECT count(*) FROM public.students) AS estudiantes,
       (SELECT count(*) FROM public.institutions) AS instituciones,
       (SELECT count(*) FROM public.projects) AS proyectos,
       (SELECT count(*) FROM public.project_enrollments) AS participaciones,
       (SELECT count(*) FROM public.hour_movements) AS movimientos;

COMMIT;
