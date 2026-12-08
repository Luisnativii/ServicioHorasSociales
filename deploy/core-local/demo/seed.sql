\set ON_ERROR_STOP on
\encoding UTF8
BEGIN;
SET LOCAL TIME ZONE 'America/El_Salvador';
SELECT pg_advisory_xact_lock(hashtext('horas_sociales_demo:v1'));

-- Entidades públicas y sedes verificadas. Los proyectos, identificadores,
-- contactos, personas, relaciones y sus historiales son ficticios.
-- UCA: https://uca.edu.sv/campus/mapa-del-campus-uca/
-- MINSAL: https://www.salud.gob.sv/directorio/
-- BINAES: https://centrohistorico.gob.sv/destinos-turisticos/binaes-biblioteca-nacional-de-el-salvador/
-- MUNA: https://www.cultura.gob.sv/marco-institucional/direccion-nacional-de-museos-y-salas-de-exposicion/museo-nacional-de-antropologia-muna/
-- Teatro: https://www.cultura.gob.sv/marco-institucional/direccion-nacional-de-artes/teatro-nacional-de-santa-ana/

CREATE FUNCTION pg_temp.demo_id(kind text, item text)
RETURNS uuid LANGUAGE sql IMMUTABLE STRICT
AS $$ SELECT md5('hs-demo-v1:' || kind || ':' || item)::uuid $$;

DO $guard$
BEGIN
    IF current_database() <> 'horas_sociales_demo' THEN
        RAISE EXCEPTION 'La semilla solo puede cargarse en horas_sociales_demo';
    END IF;
    IF NOT EXISTS (SELECT FROM horas_sociales.administrador WHERE activo) THEN
        RAISE EXCEPTION 'Crea una cuenta ADMIN local antes de cargar la semilla';
    END IF;
    IF EXISTS (SELECT FROM public.students WHERE carnet !~ '^9850[0-9]{4}$')
       OR EXISTS (SELECT FROM public.institutions WHERE codigo_css IS NULL OR codigo_css !~ '^D[0-9]{3}$')
       OR EXISTS (SELECT FROM public.projects WHERE (atributos->>'fuente') IS DISTINCT FROM 'demostracion-local-v1') THEN
        RAISE EXCEPTION 'La base contiene registros ajenos a la semilla; se conservó sin cambios';
    END IF;
END
$guard$;

CREATE TEMP TABLE demo_config ON COMMIT DROP AS
SELECT DATE '2026-11-26' AS corte, id AS admin_id
FROM horas_sociales.administrador
WHERE activo
ORDER BY correo
LIMIT 1;

SELECT set_config('app.actor', 'admin:' || admin_id, true) FROM demo_config;

CREATE TEMP TABLE demo_institution ON COMMIT DROP AS
SELECT v.*, pg_temp.demo_id('institution', n::text) AS id, d.id AS district_id
FROM (VALUES
    (1, 'Universidad Centroamericana José Simeón Cañas', 'UCA', 'ACADEMICA', 'La Libertad', 'Antiguo Cuscatlán', 'Bulevar Los Próceres', 'Coordinación universitaria'),
    (2, 'Biblioteca Nacional de El Salvador', 'BINAES', 'GUBERNAMENTAL', 'San Salvador', 'San Salvador', '4.ª Calle Oriente, Centro Histórico', 'Servicios a lectores'),
    (3, 'Hospital Nacional Especializado Rosales', 'HNR', 'GUBERNAMENTAL', 'San Salvador', 'San Salvador', 'Final Calle Arce y 25.ª Avenida Norte', 'Recepción institucional'),
    (4, 'Hospital Nacional San Rafael', 'HNSR', 'GUBERNAMENTAL', 'La Libertad', 'Santa Tecla', '4.ª Calle Oriente, Santa Tecla', 'Atención al usuario'),
    (5, 'Hospital Nacional San Juan de Dios de Santa Ana', 'HSJD', 'GUBERNAMENTAL', 'Santa Ana', 'Santa Ana', 'Final 13.ª Avenida Sur, Santa Ana', 'Atención al usuario'),
    (6, 'Museo Nacional de Antropología Dr. David J. Guzmán', 'MUNA', 'GUBERNAMENTAL', 'San Salvador', 'San Salvador', 'Avenida La Revolución, colonia San Benito', 'Servicios educativos'),
    (7, 'Teatro Nacional de Santa Ana', 'TNSA', 'GUBERNAMENTAL', 'Santa Ana', 'Santa Ana', '2.ª Calle Poniente y Avenida Independencia Norte', 'Coordinación cultural')
) v(n, nombre, sigla, tipo, departamento, distrito, direccion, contacto)
LEFT JOIN (
    SELECT d.id, d.nombre, p.nombre AS departamento
    FROM public.geo_districts d
    JOIN public.geo_municipalities m ON m.id=d.municipality_id
    JOIN public.geo_departments p ON p.id=m.department_id
) d ON d.nombre=v.distrito AND d.departamento=v.departamento;

DO $geo$
BEGIN
    IF (SELECT count(*) FROM demo_institution) <> 7
       OR EXISTS (SELECT FROM demo_institution WHERE district_id IS NULL) THEN
        RAISE EXCEPTION 'Carga primero el catálogo territorial BCR/ONEC';
    END IF;
END
$geo$;

INSERT INTO public.institutions(id, nombre, sigla, tipo, direccion, ubicacion, district_id, codigo_css, contacto_nombre, contacto_email)
SELECT id, nombre, sigla, tipo, direccion, direccion, district_id,
       'D' || lpad(n::text, 3, '0'), contacto, lower(sigla) || '@serviciosocial.example'
FROM demo_institution
ON CONFLICT (id) DO NOTHING;

INSERT INTO horas_sociales.tipo_proyecto(id, nombre)
SELECT pg_temp.demo_id('type', nombre), nombre
FROM (VALUES ('Apoyo institucional'), ('Intervención comunitaria'), ('Acompañamiento educativo'), ('Investigación aplicada')) AS c(nombre)
ON CONFLICT (id) DO NOTHING;
INSERT INTO horas_sociales.area(id, nombre)
SELECT pg_temp.demo_id('area', nombre), nombre
FROM (VALUES ('Educación'), ('Salud comunitaria'), ('Cultura y patrimonio'), ('Tecnología e innovación'), ('Desarrollo comunitario')) AS c(nombre)
ON CONFLICT (id) DO NOTHING;
INSERT INTO horas_sociales.modalidad(id, nombre)
SELECT pg_temp.demo_id('mode', nombre), nombre
FROM (VALUES ('Presencial'), ('Híbrida'), ('Virtual')) AS c(nombre)
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE demo_project ON COMMIT DROP AS
SELECT v.*, pg_temp.demo_id('project', v.n::text) AS id,
       i.id AS institution_id, COALESCE(d.id, i.district_id) AS district_id,
       c.corte - v.inicio AS fecha_inicio, c.corte - v.cierre AS fecha_cierre
FROM (VALUES
   (1, 1, 'Tutorías entre pares en matemáticas', 'Desarrollo de sesiones de acompañamiento para estudiantes de primer ingreso y revisión de guías de estudio.', 'INTERNA', 'FINALIZADO', 280, 32, 12, 'Acompañamiento educativo', 'Educación', 'Presencial', NULL),
   (2, 1, 'Accesibilidad en recursos de aprendizaje', 'Revisión de materiales digitales y elaboración de guías accesibles para cursos universitarios.', 'INTERNA', 'ACTIVO', 145, NULL, 10, 'Apoyo institucional', 'Tecnología e innovación', 'Híbrida', NULL),
   (3, 1, 'Memoria de iniciativas estudiantiles', 'Organización, descripción y digitalización de materiales de iniciativas universitarias.', 'INTERNA', 'ACTIVO', 125, NULL, 8, 'Investigación aplicada', 'Cultura y patrimonio', 'Híbrida', NULL),
   (4, 2, 'Alfabetización digital para personas adultas', 'Acompañamiento en el uso de herramientas digitales y preparación de guías para sesiones prácticas.', 'EXTERNA', 'FINALIZADO', 240, 20, 10, 'Acompañamiento educativo', 'Tecnología e innovación', 'Presencial', NULL),
   (5, 4, 'Orientación y accesibilidad para usuarios del hospital', 'Pruebas de señalización y materiales de orientación. La intervención se limita a apoyo no clínico.', 'EXTERNA', 'FINALIZADO', 205, 8, 12, 'Apoyo institucional', 'Salud comunitaria', 'Presencial', NULL),
   (6, 3, 'Guías comunitarias de prevención y autocuidado', 'Producción de materiales de comunicación clara para jornadas informativas no clínicas.', 'EXTERNA', 'ABANDONADO', 185, 56, 5, 'Intervención comunitaria', 'Salud comunitaria', 'Híbrida', NULL),
   (7, 7, 'Accesibilidad en visitas guiadas', 'Diseño de apoyos para recorridos culturales y revisión de barreras de acceso.', 'EXTERNA', 'CANCELADO', 100, 24, 6, 'Apoyo institucional', 'Cultura y patrimonio', 'Presencial', NULL),
   (8, 2, 'Mediación lectora para comunidades', 'Planificación de círculos de lectura, materiales de apoyo y acompañamiento a participantes.', 'EXTERNA', 'ACTIVO', 140, NULL, 10, 'Acompañamiento educativo', 'Educación', 'Presencial', 'Mejicanos'),
   (9, 6, 'Patrimonio en lectura fácil', 'Adaptación de fichas de sala y diseño de materiales de lenguaje claro para visitas educativas.', 'EXTERNA', 'ACTIVO', 125, NULL, 8, 'Apoyo institucional', 'Cultura y patrimonio', 'Híbrida', NULL),
   (10, 5, 'Mapeo de servicios de apoyo comunitario', 'Organización de referencias públicas sobre servicios de apoyo, con revisión de calidad de datos.', 'EXTERNA', 'ACTIVO', 100, NULL, 8, 'Investigación aplicada', 'Desarrollo comunitario', 'Virtual', NULL),
   (11, 7, 'Cartelera cultural accesible', 'Edición de materiales de difusión y elaboración de formatos accesibles para actividades culturales.', 'EXTERNA', 'ACTIVO', 75, NULL, 5, 'Apoyo institucional', 'Cultura y patrimonio', 'Híbrida', NULL),
   (12, 4, 'Materiales de orientación en salas de espera', 'Preparación de materiales para explicar servicios y trámites en lenguaje claro.', 'EXTERNA', 'PAUSADO', 82, NULL, 6, 'Apoyo institucional', 'Salud comunitaria', 'Presencial', NULL),
   (13, 6, 'Recorrido de patrimonio para centros escolares', 'Diseño preliminar de actividades educativas para adaptar visitas a grupos escolares.', 'EXTERNA', 'BORRADOR', NULL, NULL, 8, 'Acompañamiento educativo', 'Cultura y patrimonio', 'Presencial', NULL)
) v(n, institucion, titulo, descripcion, naturaleza, estado, inicio, cierre, cupos, tipo, area, modalidad, ejecucion)
JOIN demo_institution i ON i.n=v.institucion
CROSS JOIN demo_config c
LEFT JOIN public.geo_districts d ON d.nombre=v.ejecucion;

INSERT INTO public.projects(id, institution_id, district_id, titulo, descripcion, naturaleza, estado, fecha_inicio, fecha_cierre, cupos, correlativo_css, atributos)
SELECT id, institution_id, district_id, titulo,
       descripcion || ' Escenario ficticio para demostración del portal.',
       naturaleza, estado, fecha_inicio, fecha_cierre, cupos,
       lpad(n::text, 3, '0'), jsonb_build_object('fuente', 'demostracion-local-v1')
FROM demo_project
ON CONFLICT (id) DO NOTHING;

INSERT INTO horas_sociales.proyecto_clasificacion(proyecto_id, vigente_desde, tipo_id, area_id, modalidad_id)
SELECT id, COALESCE(fecha_inicio, c.corte)::timestamp,
       pg_temp.demo_id('type', CASE WHEN n=8 THEN 'Intervención comunitaria' ELSE tipo END),
       pg_temp.demo_id('area', CASE WHEN n=8 THEN 'Desarrollo comunitario' ELSE area END),
       pg_temp.demo_id('mode', modalidad)
FROM demo_project CROSS JOIN demo_config c
ON CONFLICT DO NOTHING;

INSERT INTO horas_sociales.proyecto_clasificacion(proyecto_id, vigente_desde, tipo_id, area_id, modalidad_id)
SELECT id, (c.corte - 60)::timestamp, pg_temp.demo_id('type', tipo),
       pg_temp.demo_id('area', area), pg_temp.demo_id('mode', modalidad)
FROM demo_project CROSS JOIN demo_config c WHERE n=8
ON CONFLICT DO NOTHING;

INSERT INTO horas_sociales.proyecto_responsable(proyecto_id, nombre, correo)
SELECT id, 'Coordinación de ' || lower(area), 'proyecto.' || n || '@serviciosocial.example'
FROM demo_project
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE demo_student ON COMMIT DROP AS
SELECT v.*, pg_temp.demo_id('student', n::text) AS id, k.id AS career_id,
       k.faculty_id, a.id AS previous_career_id, a.faculty_id AS previous_faculty_id,
       '9850' || lpad(n::text, 4, '0') AS carnet
FROM (VALUES
   (1, 'Valeria Isabel', 'Alvarado Rivas', 'Ingeniería Informática', NULL, NULL, true, 'MUJER'),
   (2, 'Diego Alejandro', 'Mejía Escobar', 'Ingeniería Industrial', NULL, NULL, true, 'HOMBRE'),
   (3, 'Lucía Fernanda', 'Santos Molina', 'Licenciatura en Psicología', NULL, NULL, true, 'MUJER'),
   (4, 'Gabriel Ernesto', 'Flores Pineda', 'Licenciatura en Diseño', 'Licenciatura en Comunicación Social', 108, true, 'HOMBRE'),
   (5, 'Camila Sofía', 'Ramos Vásquez', 'Licenciatura en Administración de Empresas', NULL, NULL, true, 'MUJER'),
   (6, 'Mateo Andrés', 'Cruz Guardado', 'Ingeniería Civil', NULL, NULL, true, 'HOMBRE'),
   (7, 'Natalia Beatriz', 'Gómez Murcia', 'Licenciatura en Comunicación Social', NULL, NULL, true, 'MUJER'),
   (8, 'Daniel Esteban', 'Méndez Zepeda', 'Arquitectura', NULL, NULL, true, 'HOMBRE'),
   (9, 'Mariana Elena', 'Portillo Lara', 'Licenciatura en Economía', NULL, NULL, true, 'MUJER'),
   (10, 'Adrián Emilio', 'Bonilla Arévalo', 'Ingeniería Informática', NULL, NULL, true, 'HOMBRE'),
   (11, 'Ximena Alejandra', 'Quintanilla Ayala', 'Licenciatura en Idioma Inglés', NULL, NULL, true, NULL),
   (12, 'Fernando José', 'Aguilar Calderón', 'Licenciatura en Mercadeo', NULL, NULL, true, 'HOMBRE'),
   (13, 'Paola Victoria', 'Alfaro Monge', 'Licenciatura en Ciencias Jurídicas', NULL, NULL, true, 'MUJER'),
   (14, 'Sebastián Luis', 'Aparicio Menjívar', 'Ingeniería Energética', NULL, NULL, true, 'HOMBRE'),
   (15, 'Renata Gabriela', 'Ventura Lemus', 'Licenciatura en Psicología', NULL, NULL, true, 'MUJER'),
   (16, 'Nicolás Antonio', 'Carranza Trejo', 'Ingeniería Eléctrica', NULL, NULL, true, 'HOMBRE'),
   (17, 'Isabel María', 'Díaz Alfaro', 'Licenciatura en Diseño', NULL, NULL, true, 'MUJER'),
   (18, 'Tomás Javier', 'Rojas Blanco', 'Ingeniería Informática', 'Licenciatura en Administración de Empresas', 77, true, 'HOMBRE'),
   (19, 'Andrea Daniela', 'Peña Marroquín', 'Licenciatura en Filosofía', NULL, NULL, true, NULL),
   (20, 'José Manuel', 'Vega Abarca', 'Licenciatura en Contaduría Pública', NULL, NULL, false, 'HOMBRE'),
   (21, 'Melissa Carolina', 'Campos Henríquez', 'Licenciatura en Comunicación Social', NULL, NULL, true, 'MUJER'),
   (22, 'Samuel Mauricio', 'Orellana Solís', 'Ingeniería Mecánica', NULL, NULL, true, 'HOMBRE'),
   (23, 'Elena Patricia', 'Castro Beltrán', 'Profesorado en Idioma Inglés', 'Licenciatura en Idioma Inglés', 45, true, 'MUJER'),
   (24, 'Andrés Roberto', 'Monterrosa Vides', 'Ingeniería Química', NULL, NULL, true, 'HOMBRE')
) v(n, nombres, apellidos, carrera, anterior, cambio_dias, activo, genero)
LEFT JOIN public.careers k ON k.nombre=v.carrera AND k.activo
LEFT JOIN public.careers a ON a.nombre=v.anterior AND a.activo;

DO $academic$
BEGIN
    IF (SELECT count(*) FROM demo_student) <> 24 OR EXISTS (
        SELECT FROM demo_student WHERE career_id IS NULL OR (anterior IS NOT NULL AND previous_career_id IS NULL)
    ) THEN
        RAISE EXCEPTION 'El catálogo de carreras local no coincide con la semilla';
    END IF;
END
$academic$;

INSERT INTO public.students(id, carnet, nombres, apellidos, correo_institucional, career_id, activo, created_at, genero)
SELECT id, carnet, nombres, apellidos, 'demo.' || carnet || '@uca.edu.sv',
       career_id, activo, (c.corte - 320 + n)::timestamp, genero
FROM demo_student CROSS JOIN demo_config c
ON CONFLICT (id) DO NOTHING;

UPDATE public.student_career_periods AS h
SET valid_from=(c.corte - COALESCE(e.cambio_dias, 320-e.n))::timestamp,
    reason=CASE WHEN e.cambio_dias IS NULL THEN 'Ingreso a la carrera' ELSE 'Cambio de plan de estudios registrado' END
FROM demo_student e CROSS JOIN demo_config c
WHERE h.student_id=e.id AND h.career_id=e.career_id AND h.valid_until IS NULL
  AND h.reason IS NULL AND h.actor='admin:' || c.admin_id;

INSERT INTO public.student_career_periods(student_id, career_id, faculty_id, valid_from, valid_until, actor, reason)
SELECT e.id, e.previous_career_id, e.previous_faculty_id, (c.corte - 320 + e.n)::timestamp,
       (c.corte - e.cambio_dias)::timestamp, 'admin:' || c.admin_id, 'Ingreso a la carrera anterior'
FROM demo_student e CROSS JOIN demo_config c
WHERE e.previous_career_id IS NOT NULL AND NOT EXISTS (
   SELECT FROM public.student_career_periods h
   WHERE h.student_id=e.id AND h.career_id=e.previous_career_id
     AND h.valid_until=(c.corte - e.cambio_dias)::timestamp
);

INSERT INTO horas_sociales.coordinador_carrera(carrera_id, nombre)
SELECT id, CASE nombre WHEN 'Ingeniería Informática' THEN 'Rocío Marisol Alfaro'
                      WHEN 'Licenciatura en Psicología' THEN 'Víctor Manuel Perla'
                      ELSE 'Patricia Carolina Coto' END
FROM public.careers
WHERE nombre IN ('Ingeniería Informática', 'Licenciatura en Psicología', 'Licenciatura en Diseño')
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE demo_participation ON COMMIT DROP AS
SELECT v.*, pg_temp.demo_id('participation', estudiante || ':' || proyecto) AS id,
       p.id AS project_id, e.id AS student_id, e.career_id, p.naturaleza,
       c.corte - v.asignacion AS fecha_asignacion, c.corte - v.cierre AS fecha_cierre
FROM (VALUES
    (1,1,'FINALIZADA',268,32,300,'Tutoría, preparación y revisión de ejercicios'),
    (1,4,'FINALIZADA',226,20,304,'Acompañamiento en talleres de habilidades digitales'),
    (2,1,'FINALIZADA',260,32,312,'Tutoría grupal y preparación de materiales'),
    (2,4,'FINALIZADA',217,20,300,'Sesiones de alfabetización y apoyo individual'),
    (3,1,'FINALIZADA',247,32,300,'Acompañamiento académico a primer ingreso'),
    (3,5,'FINALIZADA',191,8,306,'Validación de materiales de orientación a usuarios'),
    (4,1,'FINALIZADA',243,32,310,'Diseño de guías y acompañamiento en tutorías'),
    (4,5,'FINALIZADA',187,8,300,'Revisión de señalización y orientación no clínica'),
    (5,1,'FINALIZADA',230,32,310,'Organización de sesiones y materiales de tutoría'),
    (5,8,'EN_CURSO',114,NULL,128,'Facilitación y seguimiento de círculos de lectura'),
    (6,2,'EN_CURSO',132,NULL,210,'Adaptación de materiales y pruebas de accesibilidad'),
    (6,5,'FINALIZADA',181,8,300,'Observación de recorridos y revisión de accesos'),
    (7,2,'EN_CURSO',121,NULL,118,'Revisión de textos para recursos accesibles'),
    (7,8,'EN_CURSO',126,NULL,157,'Facilitación de lecturas y preparación de sesiones'),
    (8,9,'EN_CURSO',106,NULL,97,'Prototipos de fichas con diseño de lectura fácil'),
    (9,2,'EN_CURSO',93,NULL,64,'Inventario y revisión de documentos digitales'),
    (9,9,'EN_CURSO',76,NULL,26,'Revisión de fichas y retroalimentación de lectura'),
    (10,3,'EN_CURSO',83,NULL,48,'Indexación y descripción de archivos'),
    (11,8,'ASIGNADA',12,NULL,0,'Inducción prevista'),
    (12,9,'ASIGNADA',6,NULL,0,'Inducción prevista'),
    (16,6,'RETIRADA',134,70,38,'Redacción de materiales de autocuidado'),
    (17,7,'CANCELADA',71,24,0,'Actividad cancelada'),
    (18,3,'EN_CURSO',113,NULL,162,'Digitalización y descripción del archivo'),
    (18,10,'EN_CURSO',94,NULL,70,'Organización de datos del directorio comunitario'),
    (19,3,'ASIGNADA',3,NULL,0,'Inducción prevista'),
    (21,6,'RETIRADA',151,56,66,'Documentación de guías comunitarias'),
    (22,1,'FINALIZADA',200,32,150,'Preparación de guías de apoyo a las tutorías'),
    (22,5,'FINALIZADA',159,8,190,'Revisión de señalización en recorridos'),
    (23,11,'EN_CURSO',36,NULL,30,'Adaptación de formatos para cartelera cultural'),
    (24,4,'FINALIZADA',204,20,300,'Apoyo a talleres y revisión de guías prácticas')
) v(estudiante, proyecto, estado, asignacion, cierre, horas, concepto)
JOIN demo_student e ON e.n=v.estudiante
JOIN demo_project p ON p.n=v.proyecto
CROSS JOIN demo_config c;

INSERT INTO public.project_enrollments(id, project_id, student_id, estado, asignada_en, cerrada_en, created_at)
SELECT id, project_id, student_id, estado, fecha_asignacion + TIME '09:00',
       fecha_cierre + TIME '16:00', fecha_asignacion + TIME '09:00'
FROM demo_participation
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.project_careers(project_id, career_id)
SELECT DISTINCT project_id, career_id FROM demo_participation
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE demo_movement ON COMMIT DROP AS
SELECT p.id AS enrollment_id, p.naturaleza, p.concepto,
       pg_temp.demo_id('hour', p.estudiante || ':' || p.proyecto || ':' || bloques.bloque) AS id,
       pg_temp.demo_id('request', p.estudiante || ':' || p.proyecto || ':' || bloques.bloque) AS solicitud_id,
       LEAST(20, p.horas - ((bloques.bloque - 1)*20)) AS horas,
       p.fecha_asignacion + 2 + (
           (COALESCE(p.fecha_cierre, c.corte) - p.fecha_asignacion - 4) * bloques.bloque / ((p.horas + 19)/20)
       ) AS fecha_horas,
       CASE WHEN p.proyecto IN (1, 4) AND bloques.bloque <= 4 THEN 'IMPORTACION' ELSE 'MANUAL' END AS origen,
       CASE
           WHEN p.proyecto IN (1, 4) AND bloques.bloque <= 4 THEN NULL
           WHEN p.proyecto IN (1, 4, 7, 10, 13) THEN 'TERRITORIO'
           WHEN p.proyecto IN (3, 6, 9, 12) THEN 'HABILIDADES_BLANDAS'
           ELSE 'PROFESIONALIZANTES'
       END AS categoria_horas
FROM demo_participation p CROSS JOIN demo_config c
CROSS JOIN LATERAL generate_series(1, (p.horas+19)/20) bloques(bloque);

INSERT INTO public.hour_movements(id, enrollment_id, horas, naturaleza, fecha_horas, concepto, origen, registrado_en, solicitud_id, categoria_horas)
SELECT id, enrollment_id, horas, naturaleza, fecha_horas, concepto, origen,
       fecha_horas + TIME '16:30', solicitud_id, categoria_horas
FROM demo_movement
ON CONFLICT (id) DO NOTHING;

INSERT INTO horas_sociales.autor_movimiento(movimiento_id, administrador_id)
SELECT m.id, c.admin_id FROM demo_movement m CROSS JOIN demo_config c
WHERE m.origen='MANUAL'
ON CONFLICT DO NOTHING;

INSERT INTO horas_sociales.cierre_evento(proyecto_id, participacion_id, estado, fecha_cierre, cerrada_en, actor_id, motivo)
SELECT p.id, NULL, p.estado, p.fecha_cierre, p.fecha_cierre + TIME '16:00', c.admin_id,
    CASE p.estado WHEN 'ABANDONADO' THEN 'Todas las participaciones se retiraron.'
                  WHEN 'CANCELADO' THEN 'Reprogramación de las actividades previstas.'
                  ELSE 'Fin del período de actividades y entrega de resultados.' END
FROM demo_project p CROSS JOIN demo_config c WHERE p.fecha_cierre IS NOT NULL
UNION ALL
SELECT e.project_id, e.id, e.estado, e.fecha_cierre, e.fecha_cierre + TIME '16:00', c.admin_id,
    CASE e.estado WHEN 'RETIRADA' THEN 'Cambio de disponibilidad académica.'
                  WHEN 'CANCELADA' THEN 'Cierre por cancelación del proyecto.'
                  ELSE 'Actividades de la participación completadas.' END
FROM demo_participation e CROSS JOIN demo_config c WHERE e.fecha_cierre IS NOT NULL
ON CONFLICT DO NOTHING;

DO $checks$
BEGIN
    IF (SELECT count(*) FROM public.students WHERE carnet LIKE '9850%') <> 24
       OR (SELECT count(*) FROM public.projects WHERE atributos->>'fuente'='demostracion-local-v1') <> 13
       OR (SELECT count(*) FROM public.project_enrollments p JOIN demo_participation s ON s.id=p.id) <> 30
       OR EXISTS (
           SELECT FROM demo_participation e JOIN demo_project p ON p.id=e.project_id
           WHERE p.fecha_inicio > e.fecha_asignacion OR
                 (p.fecha_cierre IS NOT NULL AND (e.fecha_cierre IS NULL OR e.fecha_cierre > p.fecha_cierre))
       )
       OR EXISTS (
           SELECT FROM demo_movement m JOIN demo_participation p ON m.enrollment_id=p.id
           WHERE m.fecha_horas < p.fecha_asignacion OR (p.fecha_cierre IS NOT NULL AND m.fecha_horas > p.fecha_cierre)
       )
       OR (SELECT count(*) FROM (
           SELECT p.estudiante FROM demo_participation p
           JOIN public.hour_movements h ON h.enrollment_id=p.id
           GROUP BY p.estudiante
           HAVING sum(h.horas) FILTER (WHERE h.naturaleza='INTERNA') >= 300
              AND sum(h.horas) FILTER (WHERE h.naturaleza='EXTERNA') >= 300
       ) completos) <> 4 THEN
        RAISE EXCEPTION 'Fallo de integridad del conjunto de demostración';
    END IF;
END
$checks$;

SELECT (SELECT count(*) FROM demo_institution) AS instituciones,
       (SELECT count(*) FROM demo_project) AS proyectos,
       (SELECT count(*) FROM demo_student) AS estudiantes,
       (SELECT count(*) FROM demo_participation) AS participaciones,
       (SELECT count(*) FROM demo_movement) AS movimientos;
COMMIT;
