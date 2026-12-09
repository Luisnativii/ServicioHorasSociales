BEGIN;

DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT FROM public.projects p JOIN public.project_classifications c ON c.project_id = p.id
        WHERE p.titulo = 'Proyecto API #50'
    ) THEN
        RAISE EXCEPTION 'El alta HTTP de Servicio no creó la clasificación del Core';
    END IF;
    IF EXISTS (
        SELECT FROM public.projects p
        WHERE p.naturaleza IS DISTINCT FROM CASE WHEN EXISTS (
            SELECT FROM public.project_classifications c WHERE c.project_id=p.id AND c.clasificacion='SS_INTERNO'
        ) THEN 'INTERNA' ELSE 'EXTERNA' END
    ) THEN
        RAISE EXCEPTION 'La naturaleza quedó desalineada de la clasificación';
    END IF;
    IF NOT EXISTS (SELECT FROM public.hour_movements WHERE aplicativo_origen = 'SERVICIO' AND categoria_horas IS NOT NULL) THEN
        RAISE EXCEPTION 'El alta HTTP de acreditación no registró procedencia y categoría';
    END IF;
END
$check$;

INSERT INTO public.institutions (id, nombre, telefono, contacto_extension)
VALUES ('94400000-0000-4000-8000-000000000001', 'Institución sintética contrato compartido', '22222222', '012');
UPDATE public.institutions SET telefono = NULL WHERE id = '94400000-0000-4000-8000-000000000001';
DO $check$
BEGIN
    IF EXISTS (SELECT FROM public.institutions WHERE id = '94400000-0000-4000-8000-000000000001'
               AND contacto_extension IS NOT NULL) THEN
        RAISE EXCEPTION 'La edición de teléfono dejó una extensión sin teléfono';
    END IF;
END
$check$;

ROLLBACK;
