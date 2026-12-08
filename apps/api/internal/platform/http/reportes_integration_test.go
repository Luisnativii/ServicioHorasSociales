package httpserver

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"

	"horas-sociales/api/internal/modules/reportes"
	"horas-sociales/api/internal/platform/auth"
)

func TestReportesAPIPostgreSQL(t *testing.T) {
	router, session := catalogoIntegracion(t, func(pool *pgxpool.Pool) func(chi.Router) {
		return ReportesRoutes(reportes.New(pool))
	})
	const path = "/api/v1/reportes/actividad"
	const filter = "?desde=2021-01-01&hasta=2021-02-03"
	request := func(url string, authorized bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "https://portal.test"+url, nil)
		if authorized {
			r.AddCookie(&http.Cookie{Name: auth.CookieName, Value: session})
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	type report struct {
		Analytics reportes.Analytics `json:"analitica"`
		Summary   reportes.Summary   `json:"resumen"`
		Rows      []reportes.Row     `json:"movimientos"`
		Page      paginaCatalogo     `json:"pagina"`
	}
	read := func(query string) report {
		t.Helper()
		var result report
		w := request(path+query, true)
		if w.Code != 200 {
			t.Fatalf("estado %d: %s", w.Code, w.Body.String())
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	result := read(filter)
	expected := reportes.Summary{Students: 1, Participations: 2, Projects: 2, Internal: 300, External: 300, Completed: 1}
	if result.Summary != expected || result.Page.Total != 3 || len(result.Rows) != 3 {
		t.Fatalf("resultado inesperado: %+v", result)
	}
	pageTwo := read(filter + "&page_size=1&page=2")
	var internal, external int64
	for _, month := range pageTwo.Analytics.Monthly {
		internal += month.Internal
		external += month.External
	}
	progress := pageTwo.Analytics.Progress
	if len(pageTwo.Rows) != 1 || internal != expected.Internal || external != expected.External ||
		len(pageTwo.Analytics.Monthly) != 2 || progress.Finished != 1 ||
		progress.Zero+progress.Active+progress.Inactive+progress.Finished != progress.Total {
		t.Fatalf("agregados dependientes de la página o avance inconsistente: %+v", pageTwo.Analytics)
	}
	first, ambiguous, legacy := result.Rows[2], result.Rows[1], result.Rows[0]
	if first.Carnet != "00007401" || first.Career == nil || *first.Career != "Carrera Académica A" ||
		first.Area == nil || *first.Area != "Área sintética A #50" || ambiguous.Career != nil || ambiguous.Type != nil ||
		legacy.Area != nil || legacy.LegacyArea == nil || *legacy.LegacyArea != "Área original literal #74" {
		t.Fatalf("atribución inesperada: %+v", result.Rows)
	}
	const area = "00000000-0000-4000-8000-000000050002"
	narrow := read(filter + "&area_id=" + area + "&area_id=" + area + "&page_size=1")
	if narrow.Summary.Students != 1 || narrow.Summary.Internal != 300 || narrow.Summary.External != 0 ||
		narrow.Page.Total != 1 || len(narrow.Rows) != 1 || narrow.Analytics.Progress.Finished != 1 {
		t.Fatalf("filtro produjo duplicados: %+v", narrow)
	}
	categorized := read(filter + "&categoria_horas=HABILIDADES_BLANDAS")
	if categorized.Page.Total != 1 || len(categorized.Rows) != 1 ||
		categorized.Rows[0].Category == nil || *categorized.Rows[0].Category != "HABILIDADES_BLANDAS" ||
		len(categorized.Analytics.Categories) != 1 || categorized.Analytics.Categories[0].Total != 300 {
		t.Fatalf("categoría inesperada: %+v", categorized)
	}
	if len(result.Analytics.Genders) != 1 || result.Analytics.Genders[0].Label != "Femenino" || result.Analytics.Genders[0].Total != 1 {
		t.Fatalf("género debe contar estudiantes únicos: %+v", result.Analytics.Genders)
	}
	if historic := read(filter + "&categoria_horas=SIN_CLASIFICAR"); historic.Page.Total != 2 {
		t.Fatalf("deben conservarse las horas históricas sin categoría: %+v", historic)
	}
	outside := read("?desde=2021-02-02&hasta=2021-02-02")
	if outside.Summary.Completed != 0 || outside.Summary.External != 250 {
		t.Fatalf("cumplimiento adelantado: %+v", outside)
	}
	for _, check := range []struct {
		query      string
		authorized bool
		status     int
	}{
		{path + ".xlsx" + filter, false, 401},
		{path + "?desde=2021-02-01&hasta=2021-01-01", true, 400},
		{path + ".xlsx" + filter + "&page=1", true, 400},
		{path + ".xlsx?desde=2022-02-01&hasta=2022-02-01", true, 413},
	} {
		if w := request(check.query, check.authorized); w.Code != check.status || w.Header().Get("Content-Disposition") != "" {
			t.Fatalf("respuesta inesperada %d en %s", w.Code, check.query)
		}
	}
	w := request(path+".xlsx"+filter, true)
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment") ||
		w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("descarga inesperada: %d", w.Code)
	}
	book := readXLSX(t, w.Body.Bytes(), true)
	assertCells(t, book, "Resumen", map[string]string{
		"A6": "600", "C6": "1", "E6": "2", "G6": "1", "B31": "300", "B32": "300", "B34": "3",
	})
	assertCells(t, book, "Movimientos", map[string]string{
		"A6": "00007401", "B6": "=No ejecutar", "E6": "50", "C8": "=Proyecto sintético #74", "G7": "Sin dato histórico", "N5": "Categoría de horas", "N6": "Sin clasificar", "N8": "Habilidades blandas",
	})
	for _, cell := range []string{"A6", "B6", "C8"} {
		if formula, err := book.GetCellFormula("Movimientos", cell); err != nil || formula != "" {
			t.Fatalf("texto interpretado como fórmula en %s: %q, %v", cell, formula, err)
		}
	}

	w = request(path+".xlsx"+filter+"&area_id="+area, true)
	if w.Code != 200 {
		t.Fatalf("Excel filtrado inesperado: %d %s", w.Code, w.Body.String())
	}
	filtered := readXLSX(t, w.Body.Bytes(), true)
	assertCells(t, filtered, "Resumen", map[string]string{"A6": "300", "B40": "Área sintética A #50"})
	assertCells(t, filtered, "Movimientos", map[string]string{"A6": "00007401", "E6": "300", "A7": ""})

	w = request(path+".xlsx"+filter+"&categoria_horas=HABILIDADES_BLANDAS", true)
	if w.Code != 200 {
		t.Fatalf("exportación por categoría: %d", w.Code)
	}
	byCategory := readXLSX(t, w.Body.Bytes(), true)
	assertCells(t, byCategory, "Movimientos", map[string]string{"N6": "Habilidades blandas", "A7": ""})

	w = request(path+".xlsx?desde=2020-01-01&hasta=2020-01-01", true)
	if w.Code != 200 {
		t.Fatalf("Excel vacío inesperado: %d %s", w.Code, w.Body.String())
	}
	empty := readXLSX(t, w.Body.Bytes(), false)
	assertCells(t, empty, "Resumen", map[string]string{"A6": "0"})
	assertCells(t, empty, "Movimientos", map[string]string{"A5": "Carnet", "A6": ""})
}

func readXLSX(t *testing.T, data []byte, hasCharts bool) *excelize.File {
	t.Helper()
	b, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = b.Close() })
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	charts := 0
	for _, file := range archive.File {
		if strings.HasPrefix(file.Name, "xl/charts/chart") && strings.HasSuffix(file.Name, ".xml") {
			charts++
		}
	}
	if (hasCharts && charts != 2) || (!hasCharts && charts != 0) {
		t.Fatalf("cantidad inesperada de gráficos nativos: %d", charts)
	}
	return b
}

func assertCells(t *testing.T, b *excelize.File, sheet string, want map[string]string) {
	t.Helper()
	for address, expected := range want {
		actual, err := b.GetCellValue(sheet, address, excelize.Options{RawCellValue: true})
		if err != nil || actual != expected {
			t.Errorf("%s!%s = %q, esperado %q, error: %v", sheet, address, actual, expected, err)
		}
	}
}
