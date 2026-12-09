BEGIN;
CREATE OR REPLACE FUNCTION public.fn_servicio_revocar_hora(p_movimiento uuid, p_estudiante uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $$
    DELETE FROM public.hour_movements h
    USING public.project_enrollments e, public.projects p
    WHERE h.id = p_movimiento AND h.aplicativo_origen = 'SERVICIO' AND h.origen = 'MANUAL'
      AND h.enrollment_id = e.id AND e.student_id = p_estudiante AND e.project_id = p.id
      AND e.estado IN ('ASIGNADA','EN_CURSO') AND p.estado = 'ACTIVO'
    RETURNING h.id
$$;
REVOKE ALL ON FUNCTION public.fn_servicio_revocar_hora(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_servicio_revocar_hora(uuid, uuid) TO :"app_role";
COMMIT;
