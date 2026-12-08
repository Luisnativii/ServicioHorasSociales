package workbook

import (
	"fmt"
	"io"
	"time"

	"github.com/xuri/excelize/v2"
)

const (
	Summary       = "Resumen"
	Movements     = "Movimientos"
	internalColor = "246182"
	externalColor = "A65C3F"
)

type Metric struct {
	Label string
	Value int64
}

type Month struct {
	Period   string `json:"periodo"`
	Internal int64  `json:"internas"`
	External int64  `json:"externas"`
}

type Book struct {
	file                                   *excelize.File
	err                                    error
	title, subtitle, heading, amount, date int
}

func New() *Book {
	b := &Book{file: excelize.NewFile()}
	b.check(b.file.SetSheetName("Sheet1", Summary))
	b.check(b.file.SetDefaultFont("Calibri"))
	b.title = b.style("183449", "FFFFFF", 22, 0)
	b.subtitle = b.style("E8EFF0", "25455B", 11, 0)
	b.heading = b.style("E8EFF0", "194D6D", 11, 0)
	b.amount = b.style("F4F7F7", "183449", 25, 3)
	dateFormat := "yyyy-mm-dd"
	date, err := b.file.NewStyle(&excelize.Style{CustomNumFmt: &dateFormat})
	b.check(err)
	b.date = date
	b.HideGrid(Summary)
	return b
}

func (b *Book) check(err error) {
	if b.err == nil {
		b.err = err
	}
}

func (b *Book) style(bg, color string, size float64, number int) int {
	id, err := b.file.NewStyle(&excelize.Style{
		Fill:      excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{bg}},
		Font:      &excelize.Font{Color: color, Bold: true, Size: size},
		Alignment: &excelize.Alignment{Vertical: "center", Indent: 1, WrapText: true},
		NumFmt:    number,
	})
	b.check(err)
	return id
}

func cell(column, row int) string {
	name, _ := excelize.CoordinatesToCellName(column, row)
	return name
}

func (b *Book) AddSheet(name string) {
	_, err := b.file.NewSheet(name)
	b.check(err)
	b.HideGrid(name)
}

func (b *Book) HideGrid(sheet string) {
	show := false
	b.check(b.file.SetSheetView(sheet, 0, &excelize.ViewOptions{ShowGridLines: &show}))
}

func (b *Book) Widths(sheet string, widths ...float64) {
	for i, width := range widths {
		column, _ := excelize.ColumnNumberToName(i + 1)
		b.check(b.file.SetColWidth(sheet, column, column, width))
	}
}

func (b *Book) Title(sheet, title, subtitle string, columns int) {
	b.band(sheet, 1, 1, columns, 2, title, b.title)
	b.band(sheet, 1, 3, columns, 3, subtitle, b.subtitle)
	b.check(b.file.SetRowHeight(sheet, 1, 24))
	b.check(b.file.SetRowHeight(sheet, 2, 18))
	b.check(b.file.SetRowHeight(sheet, 3, 25))
}

func (b *Book) band(sheet string, x, y, endX, endY int, text any, style int) {
	start, end := cell(x, y), cell(endX, endY)
	if start != end {
		b.check(b.file.MergeCell(sheet, start, end))
	}
	b.check(b.file.SetCellValue(sheet, start, text))
	b.check(b.file.SetCellStyle(sheet, start, end, style))
}

func (b *Book) Note(sheet string, row, columns int, text string) {
	b.band(sheet, 1, row, columns, row, text, b.subtitle)
	b.check(b.file.SetRowHeight(sheet, row, 28))
}

func (b *Book) Cards(sheet string, row int, metrics ...Metric) {
	for i, metric := range metrics {
		column := i*2 + 1
		b.band(sheet, column, row, column+1, row, metric.Label, b.heading)
		b.band(sheet, column, row+1, column+1, row+2, metric.Value, b.amount)
	}
	b.check(b.file.SetRowHeight(sheet, row, 27))
}

func (b *Book) Table(sheet, name string, col, row int, headers []any, rows [][]any) {
	lastColumn := col + len(headers) - 1
	head := cell(col, row)
	b.check(b.file.SetSheetRow(sheet, head, &headers))
	b.check(b.file.SetRowHeight(sheet, row, 25))
	b.check(b.file.SetCellStyle(sheet, head, cell(lastColumn, row), b.heading))
	for i, values := range rows {
		b.check(b.file.SetSheetRow(sheet, cell(col, row+i+1), &values))
		for j, value := range values {
			if _, ok := value.(time.Time); ok {
				address := cell(col+j, row+i+1)
				b.check(b.file.SetCellStyle(sheet, address, address, b.date))
			}
		}
	}
	if len(rows) != 0 {
		striped := true
		b.check(b.file.AddTable(sheet, &excelize.Table{
			Name: name, Range: head + ":" + cell(lastColumn, row+len(rows)),
			StyleName: "TableStyleMedium2", ShowRowStripes: &striped,
		}))
	}
}

func (b *Book) Freeze(sheet string, row int) {
	b.check(b.file.SetPanes(sheet, &excelize.Panes{
		Freeze: true, YSplit: row, TopLeftCell: cell(1, row+1), ActivePane: "bottomLeft",
	}))
}

func Date(value string) any {
	date, err := time.Parse(time.DateOnly, value)
	// Pre-1901 dates are kept as text to avoid Excel's 1900 date ambiguity.
	if err != nil || date.Year() < 1901 {
		return value
	}
	return date
}

func (b *Book) Trend(sheet, at, source string, startColumn, headerRow int, months []Month) {
	if len(months) == 0 {
		return
	}
	b.chart(sheet, at, source, "Horas acreditadas por mes", excelize.ColStacked,
		startColumn, headerRow, len(months), []string{internalColor, externalColor}, 460)
}

func (b *Book) Distribution(sheet, at, source, title string, startColumn, headerRow, count int) {
	if count == 0 {
		return
	}
	b.chart(sheet, at, source, title, excelize.Bar,
		startColumn, headerRow, count, []string{internalColor}, 430)
}

func (b *Book) chart(sheet, at, source, title string, kind excelize.ChartType, startColumn, headerRow, count int, colors []string, width uint) {
	ref := func(column, row int) string {
		name, _ := excelize.ColumnNumberToName(column)
		return fmt.Sprintf("$%s$%d", name, row)
	}
	label := fmt.Sprintf("'%s'!%s:%s", source, ref(startColumn, headerRow+1), ref(startColumn, headerRow+count))
	series := make([]excelize.ChartSeries, 0, len(colors))
	for i, color := range colors {
		column := startColumn + i + 1
		series = append(series, excelize.ChartSeries{
			Name:       fmt.Sprintf("'%s'!%s", source, ref(column, headerRow)),
			Categories: label,
			Values:     fmt.Sprintf("'%s'!%s:%s", source, ref(column, headerRow+1), ref(column, headerRow+count)),
			Fill:       excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{color}},
		})
	}
	b.check(b.file.AddChart(sheet, at, &excelize.Chart{
		Type: kind, Series: series, Title: excelize.ChartTitle{Paragraph: []excelize.RichTextRun{{Text: title}}},
		Legend: excelize.ChartLegend{Position: "bottom"}, Dimension: excelize.ChartDimension{Width: width, Height: 280},
	}))
}

func (b *Book) Write(out io.Writer) error {
	defer b.file.Close()
	if b.err != nil {
		return b.err
	}
	return b.file.Write(out)
}

func (b *Book) Months(sheet, name string, col, row int, months []Month) {
	values := make([][]any, 0, len(months))
	for _, month := range months {
		values = append(values, []any{month.Period, month.Internal, month.External})
	}
	b.Table(sheet, name, col, row, []any{"Mes", "Internas", "Externas"}, values)
}

func Nature(value string) string {
	switch value {
	case "INTERNA":
		return "Internas"
	case "EXTERNA":
		return "Externas"
	default:
		return value
	}
}
