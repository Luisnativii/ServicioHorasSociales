package reportes

import (
	"io"
	"maps"
	"slices"
	"strings"

	"horas-sociales/api/internal/modules/horas"
	"horas-sociales/api/internal/platform/workbook"
)

func WriteXLSX(out io.Writer, report Report, filter Filter) error {
	b := workbook.New()
	b.AddSheet(workbook.Movements)
	b.Widths(workbook.Summary, 35, 34, 13, 17, 17, 17, 13, 34, 16)
	b.Title(workbook.Summary, "Actividad de horas sociales", "Portal de Horas Sociales · Selección exportada desde Reportes", 9)
	b.Cards(workbook.Summary, 5,
		workbook.Metric{Label: "Horas acreditadas", Value: report.Summary.Internal + report.Summary.External},
		workbook.Metric{Label: "Estudiantes con actividad", Value: report.Summary.Students},
		workbook.Metric{Label: "Proyectos con actividad", Value: report.Summary.Projects},
		workbook.Metric{Label: "Cumplimientos fechados", Value: report.Summary.Completed},
	)
	b.Note(workbook.Summary, 8, 9, "Las cifras y gráficos corresponden a los movimientos que coinciden con los filtros de la descarga.")

	monthly := map[string]workbook.Month{}
	careers := map[string]int64{}
	details := make([][]any, 0, len(report.Rows))
	for _, row := range report.Rows {
		period := row.Date
		if len(row.Date) >= 7 {
			period = row.Date[:7]
		}
		month := monthly[period]
		month.Period = period
		if row.Nature == "INTERNA" {
			month.Internal += int64(row.Hours)
		} else {
			month.External += int64(row.Hours)
		}
		monthly[period] = month
		career := history(row.Career)
		careers[career] += int64(row.Hours)
		details = append(details, []any{row.Carnet, row.Student, row.Project, workbook.Date(row.Date), int64(row.Hours),
			workbook.Nature(row.Nature), history(row.Faculty), career, history(row.Type), history(row.Area),
			optional(row.LegacyArea), optional(row.District), row.State, horas.DisplayCategory(row.Category)})
	}
	months := make([]workbook.Month, 0, len(monthly))
	for _, key := range slices.Sorted(maps.Keys(monthly)) {
		months = append(months, monthly[key])
	}
	careerNames := slices.SortedFunc(maps.Keys(careers), func(a, b string) int {
		if careers[a] == careers[b] {
			return strings.Compare(a, b)
		}
		if careers[a] > careers[b] {
			return -1
		}
		return 1
	})
	careerRows := make([][]any, 0, len(careerNames))
	for _, name := range careerNames {
		careerRows = append(careerRows, []any{name, careers[name]})
	}

	const dataRow = 30
	b.Table(workbook.Summary, "IndicadoresActividad", 1, dataRow, []any{"Indicador", "Valor"}, [][]any{
		{"Horas internas", report.Summary.Internal}, {"Horas externas", report.Summary.External},
		{"Participaciones", report.Summary.Participations}, {"Movimientos", report.Total},
	})
	b.Table(workbook.Summary, "FiltrosActividad", 1, dataRow+7, []any{"Filtro aplicado", "Selección"}, filterRows(filter))
	b.Months(workbook.Summary, "EvolucionActividad", 4, dataRow, months)
	b.Table(workbook.Summary, "HorasPorCarrera", 8, dataRow, []any{"Carrera histórica", "Horas"}, careerRows)
	b.Trend(workbook.Summary, "A10", workbook.Summary, 4, dataRow, months)
	b.Distribution(workbook.Summary, "E10", workbook.Summary, "Horas por carrera · hasta 8 categorías", 8, dataRow, min(len(careerRows), 8))
	if len(details) == 0 {
		b.Note(workbook.Summary, 11, 9, "No hay movimientos con los filtros aplicados.")
	}

	b.Widths(workbook.Movements, 15, 39, 52, 20, 10, 15, 43, 36, 28, 30, 30, 23, 19, 25)
	b.Title(workbook.Movements, "Movimientos de horas", "Detalle de la selección exportada · la fecha corresponde a la actividad", 14)
	b.Table(workbook.Movements, "MovimientosActividad", 1, 5, []any{"Carnet", "Estudiante", "Proyecto", "Fecha de actividad",
		"Horas", "Naturaleza", "Facultad histórica", "Carrera histórica", "Tipo histórico", "Área histórica", "Área CSS original", "Municipio de ejecución", "Estado vigente", "Categoría de horas"}, details)
	b.Freeze(workbook.Movements, 5)
	return b.Write(out)
}

func filterRows(filter Filter) [][]any {
	fields := [][2]string{
		{"Actividad desde", filter.From}, {"Actividad hasta", filter.To}, {"Estado vigente", filter.State},
		{"Departamento vigente", filter.Department}, {"Agrupación territorial", filter.Municipality}, {"Municipio de ejecución", filter.District},
		{"Carrera histórica", filter.Career}, {"Tipo histórico", filter.Type},
	}
	if filter.Category != "" {
		fields = append(fields, [2]string{"Categoría de horas", horas.DisplayCategory(&filter.Category)})
	}
	for _, area := range filter.Areas {
		fields = append(fields, [2]string{"Área histórica", area})
	}
	rows := make([][]any, 0, len(fields))
	for _, field := range fields {
		if field[1] != "" {
			rows = append(rows, []any{field[0], field[1]})
		}
	}
	if len(rows) == 0 {
		return [][]any{{"Período", "Todo el historial"}}
	}
	return rows
}

func history(value *string) string {
	if value == nil {
		return "Sin dato histórico"
	}
	return *value
}

func optional(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
