package reportes

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const ExportLimit = 5000

type Filter struct {
	From, To, State, Department, Municipality, District, Career, Type string
	Areas                                                             []string
	Category                                                          string
}

type Summary struct {
	Students       int64 `json:"estudiantes"`
	Participations int64 `json:"participaciones"`
	Projects       int64 `json:"proyectos"`
	Internal       int64 `json:"internas"`
	External       int64 `json:"externas"`
	Completed      int64 `json:"cumplimientos_conocidos"`
}

type Row struct {
	Carnet     string  `json:"carnet"`
	Student    string  `json:"estudiante"`
	Project    string  `json:"proyecto"`
	Date       string  `json:"fecha_horas"`
	Category   *string `json:"categoria_horas"`
	Hours      int32   `json:"horas"`
	Nature     string  `json:"naturaleza"`
	Faculty    *string `json:"facultad"`
	Career     *string `json:"carrera"`
	Type       *string `json:"tipo"`
	Area       *string `json:"area"`
	LegacyArea *string `json:"area_css"`
	District   *string `json:"distrito"`
	State      string  `json:"estado"`
}

type Analytics struct {
	Categories []Breakdown  `json:"categorias_horas"`
	Genders    []Breakdown  `json:"generos"`
	Progress   Progress     `json:"avance"`
	Monthly    []Month      `json:"meses"`
	Careers    []Breakdown  `json:"carreras"`
	States     []Breakdown  `json:"estados"`
	Map        []Department `json:"departamentos"`
}

type Progress struct {
	Total    int64 `json:"total"`
	Zero     int64 `json:"sin_horas"`
	Active   int64 `json:"en_avance"`
	Inactive int64 `json:"sin_actividad"`
	Finished int64 `json:"completos"`
}

type Month struct {
	Period   string `json:"periodo"`
	Internal int64  `json:"internas"`
	External int64  `json:"externas"`
}

type Breakdown struct {
	Label string `json:"nombre"`
	Total int64  `json:"total"`
}

type Department struct {
	ID       string `json:"id"`
	Code     string `json:"codigo"`
	Label    string `json:"nombre"`
	Projects int64  `json:"proyectos"`
	Hours    int64  `json:"horas"`
}

type Report struct {
	Analytics    Analytics `json:"analitica"`
	Summary      Summary   `json:"resumen"`
	Rows         []Row     `json:"movimientos"`
	Total        int64     `json:"total"`
	ExportFilter Filter    `json:"-"`
}

type Repository struct{ pool *pgxpool.Pool }

func New(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

// All local calendar days are evaluated as half-open intervals. The legacy
// fields remain separate from canonically attributed dimensions.
const population = `
WITH filters AS (
	SELECT nullif($1,'')::date date_from,nullif($2,'')::date date_to,$3::text state,
		nullif($4,'')::uuid department_id,nullif($5,'')::uuid municipality_id,nullif($6,'')::uuid district_id,
		nullif($7,'')::uuid career_id,nullif($8,'')::uuid type_id,$9::text[] areas,$10::text category
), movement AS (
	SELECT h.id,h.enrollment_id,e.student_id,e.project_id,h.horas,h.naturaleza,h.fecha_horas,h.categoria_horas,
		h.fecha_horas::timestamp AT TIME ZONE 'America/El_Salvador' day_start,
		(h.fecha_horas+1)::timestamp AT TIME ZONE 'America/El_Salvador' day_end
	FROM public.hour_movements h JOIN public.project_enrollments e ON e.id=h.enrollment_id
	CROSS JOIN filters f
	WHERE (f.date_from IS NULL OR h.fecha_horas>=f.date_from) AND (f.date_to IS NULL OR h.fecha_horas<=f.date_to)
      AND (f.category='' OR h.categoria_horas=f.category OR (f.category='SIN_CLASIFICAR' AND h.categoria_horas IS NULL))
), filtered AS (
	SELECT m.*,s.carnet,s.genero,s.nombre_completo,p.titulo,p.estado,p.atributos->>'area_css' legacy_area,
		ca.nombre career,fa.nombre faculty,t.nombre project_type,a.nombre area,d.nombre district,mu.department_id
	FROM movement m JOIN public.students s ON s.id=m.student_id
	JOIN public.projects p ON p.id=m.project_id
	LEFT JOIN public.geo_districts d ON d.id=p.district_id
	LEFT JOIN public.geo_municipalities mu ON mu.id=d.municipality_id
	CROSS JOIN filters f
	LEFT JOIN LATERAL (
		SELECT c.career_id,c.faculty_id FROM public.student_career_periods c
		WHERE c.student_id=m.student_id AND c.valid_from<=m.day_start
		  AND (c.valid_until IS NULL OR c.valid_until>=m.day_end)
		  AND NOT EXISTS (
			SELECT FROM public.student_career_periods other
			WHERE other.student_id=c.student_id AND other.valid_from IS DISTINCT FROM c.valid_from
			  AND (other.valid_from IS NULL OR other.valid_from<m.day_end)
			  AND (other.valid_until IS NULL OR other.valid_until>m.day_start))
		ORDER BY c.valid_from DESC LIMIT 1
	) ah ON true
	LEFT JOIN public.careers ca ON ca.id=ah.career_id
	LEFT JOIN public.faculties fa ON fa.id=ah.faculty_id
	LEFT JOIN LATERAL (
		SELECT c.tipo_id,c.area_id FROM horas_sociales.proyecto_clasificacion c
		WHERE c.proyecto_id=m.project_id AND c.vigente_desde<=m.day_start
		  AND NOT EXISTS (SELECT FROM horas_sociales.proyecto_clasificacion other
			WHERE other.proyecto_id=m.project_id AND other.vigente_desde>m.day_start AND other.vigente_desde<m.day_end)
		ORDER BY c.vigente_desde DESC LIMIT 1
	) ph ON true
	LEFT JOIN horas_sociales.tipo_proyecto t ON t.id=ph.tipo_id
	LEFT JOIN horas_sociales.area a ON a.id=ph.area_id
	WHERE (f.state='' OR p.estado=f.state)
	  AND (f.department_id IS NULL OR mu.department_id=f.department_id)
	  AND (f.municipality_id IS NULL OR d.municipality_id=f.municipality_id)
	  AND (f.district_id IS NULL OR d.id=f.district_id)
	  AND (f.career_id IS NULL OR ah.career_id=f.career_id)
	  AND (f.type_id IS NULL OR ph.tipo_id=f.type_id)
	  AND (cardinality(f.areas)=0 OR ph.area_id::text=ANY(f.areas))
)`

const summaryCTEs = `
, cohort AS (SELECT DISTINCT student_id FROM filtered),
book AS MATERIALIZED (
	SELECT c.student_id,h.fecha_horas,h.horas,h.naturaleza
	FROM cohort c JOIN public.project_enrollments e ON e.student_id=c.student_id
	JOIN public.hour_movements h ON h.enrollment_id=e.id
	CROSS JOIN filters f
	WHERE f.date_to IS NULL OR h.fecha_horas<=f.date_to
), candidates AS (
	SELECT student_id FROM book GROUP BY student_id
	HAVING sum(horas) FILTER (WHERE naturaleza='INTERNA')>=300
	   AND sum(horas) FILTER (WHERE naturaleza='EXTERNA')>=300
), daily AS (
	SELECT b.student_id,b.fecha_horas,
		coalesce(sum(b.horas) FILTER (WHERE b.naturaleza='INTERNA'),0) internal,
		coalesce(sum(b.horas) FILTER (WHERE b.naturaleza='EXTERNA'),0) external
	FROM book b JOIN candidates c USING (student_id)
	GROUP BY b.student_id,b.fecha_horas
), cumulative AS (
	SELECT student_id,fecha_horas,sum(internal) OVER days internal,sum(external) OVER days external
	FROM daily WINDOW days AS (PARTITION BY student_id ORDER BY fecha_horas ROWS UNBOUNDED PRECEDING)
), first_completion AS (
	SELECT student_id,min(fecha_horas) completed_at
	FROM cumulative WHERE internal>=300 AND external>=300 GROUP BY student_id
), summary AS (
	SELECT count(*) movements,count(DISTINCT student_id) students,
		count(DISTINCT enrollment_id) participations,count(DISTINCT project_id) projects,
		coalesce(sum(horas) FILTER (WHERE naturaleza='INTERNA'),0) internal,
		coalesce(sum(horas) FILTER (WHERE naturaleza='EXTERNA'),0) external,
		(SELECT count(*) FROM first_completion c CROSS JOIN filters f
		  WHERE f.date_from IS NULL OR c.completed_at>=f.date_from) completed
	FROM filtered
)`

const summarySQL = population + summaryCTEs + `SELECT * FROM summary`

// The activity breakdowns use the historical dimensions of filtered movements.
// Progress uses the current career and total hours through the reporting cutoff.
const analyticsCTEs = `
, cutoff AS (
	SELECT coalesce(date_to,(now() AT TIME ZONE 'America/El_Salvador')::date) AS day FROM filters
), activity AS (
	SELECT DISTINCT student_id FROM filtered CROSS JOIN cutoff WHERE fecha_horas<=cutoff.day
), eligible AS (
	SELECT s.id FROM public.students s CROSS JOIN filters f CROSS JOIN cutoff c
	WHERE (f.career_id IS NULL OR s.career_id=f.career_id)
	  AND (
	    (f.state='' AND f.department_id IS NULL AND f.municipality_id IS NULL
	      AND f.district_id IS NULL AND f.type_id IS NULL AND cardinality(f.areas)=0 AND f.category='')
	    OR EXISTS (SELECT FROM activity WHERE student_id=s.id)
	    OR (f.category='' AND EXISTS (
	      SELECT FROM public.project_enrollments e JOIN public.projects p ON p.id=e.project_id
	      LEFT JOIN public.geo_districts d ON d.id=p.district_id
	      LEFT JOIN public.geo_municipalities mu ON mu.id=d.municipality_id
	      LEFT JOIN LATERAL (
	        SELECT x.tipo_id,x.area_id FROM horas_sociales.proyecto_clasificacion x
	        WHERE (f.type_id IS NOT NULL OR cardinality(f.areas)>0)
	          AND x.proyecto_id=p.id AND x.vigente_desde <= (c.day::timestamp AT TIME ZONE 'America/El_Salvador')
	          AND NOT EXISTS (
	            SELECT FROM horas_sociales.proyecto_clasificacion other
	            WHERE other.proyecto_id=p.id
	              AND other.vigente_desde > (c.day::timestamp AT TIME ZONE 'America/El_Salvador')
	              AND other.vigente_desde < ((c.day+1)::timestamp AT TIME ZONE 'America/El_Salvador'))
	        ORDER BY x.vigente_desde DESC LIMIT 1
	      ) cls ON true
	      WHERE e.student_id=s.id AND e.asignada_en < ((c.day+1)::timestamp AT TIME ZONE 'America/El_Salvador')
	        AND (f.date_from IS NULL OR e.cerrada_en IS NULL OR e.cerrada_en>=(f.date_from::timestamp AT TIME ZONE 'America/El_Salvador'))
	        AND (f.state='' OR p.estado=f.state)
	        AND (f.department_id IS NULL OR mu.department_id=f.department_id)
	        AND (f.municipality_id IS NULL OR d.municipality_id=f.municipality_id)
	        AND (f.district_id IS NULL OR d.id=f.district_id)
	        AND (f.type_id IS NULL OR cls.tipo_id=f.type_id)
	        AND (cardinality(f.areas)=0 OR cls.area_id::text=ANY(f.areas))
	    ))
	  )
), balances AS (
	SELECT s.id, count(h.id) AS movements,
	  coalesce(sum(h.horas) FILTER (WHERE h.naturaleza='INTERNA'),0) AS internal,
	  coalesce(sum(h.horas) FILTER (WHERE h.naturaleza='EXTERNA'),0) AS external
	FROM eligible s CROSS JOIN cutoff c
	LEFT JOIN public.project_enrollments e ON e.student_id=s.id
	LEFT JOIN public.hour_movements h ON h.enrollment_id=e.id AND h.fecha_horas<=c.day
	GROUP BY s.id
), progress AS (
	SELECT count(*) total, count(*) FILTER (WHERE movements=0) sin_horas,
	  count(*) FILTER (WHERE movements>0 AND (internal<300 OR external<300) AND a.student_id IS NOT NULL) en_avance,
	  count(*) FILTER (WHERE movements>0 AND (internal<300 OR external<300) AND a.student_id IS NULL) sin_actividad,
	  count(*) FILTER (WHERE internal>=300 AND external>=300) completos
	FROM balances b LEFT JOIN activity a ON a.student_id=b.id
), monthly AS (
	SELECT to_char(fecha_horas,'YYYY-MM') periodo,
	  coalesce(sum(horas) FILTER (WHERE naturaleza='INTERNA'),0) internas,
	  coalesce(sum(horas) FILTER (WHERE naturaleza='EXTERNA'),0) externas
	FROM filtered GROUP BY 1
), careers AS (
	SELECT coalesce(career,'Sin dato histórico') nombre, sum(horas) total FROM filtered GROUP BY 1
), categories AS (
 SELECT coalesce(categoria_horas,'SIN_CLASIFICAR') nombre,sum(horas) total FROM filtered GROUP BY 1
), genders AS (
 SELECT CASE genero WHEN 'HOMBRE' THEN 'Masculino' WHEN 'MUJER' THEN 'Femenino' ELSE 'Sin registrar' END nombre,
  count(DISTINCT student_id) total FROM filtered GROUP BY 1
), states AS (
	SELECT estado nombre,count(DISTINCT project_id) total FROM filtered GROUP BY 1
), geography AS (
	SELECT coalesce(d.id::text,'') id,coalesce(d.codigo,'') codigo,coalesce(d.nombre,'Sin distrito vinculado') nombre,
	  count(DISTINCT f.project_id) proyectos,sum(f.horas) horas
	FROM filtered f LEFT JOIN public.geo_departments d ON d.id=f.department_id GROUP BY 1,2,3
), analytics AS (
SELECT jsonb_build_object(
	'avance',(SELECT to_jsonb(p) FROM progress p),
	'meses',coalesce((SELECT jsonb_agg(m ORDER BY periodo) FROM monthly m),'[]'::jsonb),
	'carreras',coalesce((SELECT jsonb_agg(c ORDER BY total DESC,nombre) FROM careers c),'[]'::jsonb),
	'categorias_horas',coalesce((SELECT jsonb_agg(c ORDER BY total DESC,nombre) FROM categories c),'[]'::jsonb),
 'generos',coalesce((SELECT jsonb_agg(g ORDER BY total DESC,nombre) FROM genders g),'[]'::jsonb),
 'estados',coalesce((SELECT jsonb_agg(s ORDER BY total DESC,nombre) FROM states s),'[]'::jsonb),
	'departamentos',coalesce((SELECT jsonb_agg(g ORDER BY proyectos DESC,nombre) FROM geography g),'[]'::jsonb)
) payload
)`

const dashboardSQL = population + summaryCTEs + analyticsCTEs + `SELECT summary.*, analytics.payload FROM summary CROSS JOIN analytics`

func (r *Repository) Query(ctx context.Context, f Filter, limit int, offset int64, export bool) (Report, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return Report{}, err
	}
	defer tx.Rollback(ctx)
	if f.Areas == nil {
		f.Areas = []string{}
	}
	args := []any{f.From, f.To, f.State, f.Department, f.Municipality, f.District, f.Career, f.Type, f.Areas, f.Category}
	report := Report{Rows: make([]Row, 0)}
	fields := []any{&report.Total, &report.Summary.Students, &report.Summary.Participations,
		&report.Summary.Projects, &report.Summary.Internal, &report.Summary.External, &report.Summary.Completed}
	query := summarySQL
	if !export {
		query = dashboardSQL
		fields = append(fields, &report.Analytics)
	}
	if err = tx.QueryRow(ctx, query, args...).Scan(fields...); err != nil {
		return Report{}, err
	}
	if export && report.Total > ExportLimit {
		return report, tx.Commit(ctx)
	}
	rows, err := tx.Query(ctx, population+`
	SELECT carnet,nombre_completo,titulo,fecha_horas::text,horas,naturaleza,faculty,career,
		project_type,area,legacy_area,district,estado,categoria_horas FROM filtered
	ORDER BY fecha_horas DESC,id LIMIT $11 OFFSET $12`, append(args, limit, offset)...)
	if err != nil {
		return Report{}, err
	}
	for rows.Next() {
		var row Row
		err = rows.Scan(&row.Carnet, &row.Student, &row.Project, &row.Date, &row.Hours, &row.Nature, &row.Faculty,
			&row.Career, &row.Type, &row.Area, &row.LegacyArea, &row.District, &row.State, &row.Category)
		if err != nil {
			rows.Close()
			return Report{}, err
		}
		report.Rows = append(report.Rows, row)
	}
	if err = rows.Err(); err != nil {
		return Report{}, err
	}
	if export {
		report.ExportFilter = f
		if err = labelFilters(ctx, tx, &report.ExportFilter); err != nil {
			return Report{}, err
		}
	}
	return report, tx.Commit(ctx)
}

func labelFilters(ctx context.Context, tx pgx.Tx, f *Filter) error {
	return tx.QueryRow(ctx, `
	SELECT coalesce((SELECT nombre FROM public.geo_departments WHERE id=nullif($1,'')::uuid),$1),
	       coalesce((SELECT nombre FROM public.geo_municipalities WHERE id=nullif($2,'')::uuid),$2),
	       coalesce((SELECT nombre FROM public.geo_districts WHERE id=nullif($3,'')::uuid),$3),
	       coalesce((SELECT nombre FROM public.careers WHERE id=nullif($4,'')::uuid),$4),
	       coalesce((SELECT nombre FROM horas_sociales.tipo_proyecto WHERE id=nullif($5,'')::uuid),$5),
	       ARRAY(SELECT coalesce(a.nombre,v.id) FROM unnest($6::text[]) WITH ORDINALITY v(id, pos)
	             LEFT JOIN horas_sociales.area a ON a.id=v.id::uuid
	             GROUP BY coalesce(a.nombre,v.id) ORDER BY min(v.pos))
	`, f.Department, f.Municipality, f.District, f.Career, f.Type, f.Areas).
		Scan(&f.Department, &f.Municipality, &f.District, &f.Career, &f.Type, &f.Areas)
}
