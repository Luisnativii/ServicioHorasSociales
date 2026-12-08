package horas

import (
	"cmp"
	"io"
	"maps"
	"slices"
	"time"

	"horas-sociales/api/internal/platform/workbook"
)

func WriteXLSX(out io.Writer, ledger Ledger) error {
	b := workbook.New()
	b.AddSheet(workbook.Movements)
	b.Widths(workbook.Summary, 46, 47, 13, 14, 20, 17, 17, 17)
	b.Title(workbook.Summary, "Resumen de horas por estudiante", ledger.Profile.Name+" · "+ledger.Profile.Carnet, 8)
	p := ledger.Progress
	projects := make(map[string]projectHours)
	details := make([][]any, 0, len(ledger.Items))
	for _, row := range ledger.Items {
		project := projects[row.ProjectID]
		project.id, project.name = row.ProjectID, row.Project
		project.total += int64(row.Hours)
		if row.Nature == "INTERNA" {
			project.internal += int64(row.Hours)
		} else {
			project.external += int64(row.Hours)
		}
		projects[row.ProjectID] = project
		concept := ""
		if row.Concept != nil {
			concept = *row.Concept
		}
		details = append(details, []any{row.Project, concept, workbook.Date(row.Date), int64(row.Hours), workbook.Nature(row.Nature),
			originLabel(row.Origin), row.Recorded.UTC().Format(time.RFC3339), DisplayCategory(row.Category)})
	}
	b.Cards(workbook.Summary, 5,
		workbook.Metric{Label: "Horas internas", Value: p.Internal},
		workbook.Metric{Label: "Horas externas", Value: p.External},
		workbook.Metric{Label: "Total acreditado", Value: p.Internal + p.External},
		workbook.Metric{Label: "Proyectos con horas", Value: int64(len(projects))},
	)
	b.Note(workbook.Summary, 8, 8, "La meta se evalúa por separado para las horas internas y externas. Los registros se agrupan por fecha de actividad.")
	b.Table(workbook.Summary, "MetasEstudiante", 1, 10, []any{"Naturaleza", "Acreditadas", "Meta", "Pendientes"}, [][]any{
		{"Internas", p.Internal, p.Goal, p.InternalMissing}, {"Externas", p.External, p.Goal, p.ExternalMissing},
	})
	active := "Inactivo"
	if ledger.Profile.Active {
		active = "Activo"
	}
	b.Table(workbook.Summary, "ExpedienteEstudiante", 1, 15, []any{"Dato del expediente", "Información"}, [][]any{
		{"Carnet", ledger.Profile.Carnet}, {"Carrera", ledger.Profile.Career}, {"Facultad", ledger.Profile.Faculty},
		{"Correo institucional", ledger.Profile.Email}, {"Estado", active},
	})
	const dataRow = 44
	projectRows := make([][]any, 0, len(projects))
	for _, project := range slices.SortedFunc(maps.Values(projects), func(a, b projectHours) int {
		if rank := cmp.Compare(b.total, a.total); rank != 0 {
			return rank
		}
		if rank := cmp.Compare(a.name, b.name); rank != 0 {
			return rank
		}
		return cmp.Compare(a.id, b.id)
	}) {
		projectRows = append(projectRows, []any{project.name, project.total, project.internal, project.external})
	}
	b.Table(workbook.Summary, "HorasPorProyecto", 1, dataRow, []any{"Proyecto con horas", "Total", "Internas", "Externas"}, projectRows)
	months := make([]workbook.Month, 0, len(ledger.Monthly))
	for _, m := range ledger.Monthly {
		months = append(months, workbook.Month{Period: m.Period, Internal: m.Internal, External: m.External})
	}
	b.Months(workbook.Summary, "EvolucionEstudiante", 6, dataRow, months)
	b.Trend(workbook.Summary, "A23", workbook.Summary, 6, dataRow, months)
	b.Distribution(workbook.Summary, "D23", workbook.Summary, "Horas por proyecto · hasta 8 proyectos", 1, dataRow, min(len(projectRows), 8))
	if len(details) == 0 {
		b.Note(workbook.Summary, 23, 8, "Este estudiante todavía no tiene horas acreditadas.")
	}

	b.Widths(workbook.Movements, 49, 58, 20, 11, 15, 21, 29, 25)
	b.Title(workbook.Movements, "Movimientos del expediente", "Manual indica captura directa. Importación indica incorporación desde registros anteriores.", 8)
	b.Table(workbook.Movements, "MovimientosEstudiante", 1, 5, []any{
		"Proyecto", "Concepto", "Fecha de actividad", "Horas", "Naturaleza", "Origen", "Registro (UTC)", "Categoría de horas",
	}, details)
	b.Freeze(workbook.Movements, 5)
	return b.Write(out)
}

type projectHours struct {
	id, name                  string
	total, internal, external int64
}

func originLabel(origin string) string {
	switch origin {
	case "IMPORTACION":
		return "Importación"
	case "MANUAL":
		return "Manual"
	default:
		return origin
	}
}
