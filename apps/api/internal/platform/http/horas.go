package httpserver

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"horas-sociales/api/internal/modules/horas"
	"horas-sociales/api/internal/platform/auth"
)

func HorasRoutes(repo *horas.Repository, enabled bool) func(chi.Router) {
	return func(r chi.Router) {
		r.Get("/estudiantes/{id}/horas", listHours(repo, enabled))
		r.Get("/estudiantes/{id}/horas.xlsx", exportHours(repo))
		r.Post("/estudiantes/{id}/horas/{movimiento}/revocacion", revokeHours(repo, enabled))
		r.Post("/proyectos/{id}/participaciones/{participacion}/horas", registerHours(repo, enabled))
	}
}

func listHours(repo *horas.Repository, enabled bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		student, err := catalogoUUID(chi.URLParam(r, "id"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		query, err := url.ParseQuery(r.URL.RawQuery)
		if err != nil {
			WriteError(w, r, "bad_request")
			return
		}
		for key := range query {
			if key != "page" && key != "page_size" {
				WriteError(w, r, "bad_request")
				return
			}
		}
		page, err := ParsePagination(query, map[string]string{"fecha_horas": "fecha_horas"}, "fecha_horas")
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		ledger, err := repo.List(ctx, student, page.PageSize, page.Offset, false)
		if !enabled {
			for i := range ledger.Items {
				ledger.Items[i].Revocable = false
			}
		}
		writeHours(w, r, http.StatusOK, struct {
			Items    []horas.Movement `json:"movimientos"`
			Progress horas.Progress   `json:"avance"`
			Page     paginaCatalogo   `json:"pagina"`
			Monthly  []horas.Month    `json:"meses"`
		}{ledger.Items, ledger.Progress, paginaCatalogo{page.Page, page.PageSize, ledger.Total}, ledger.Monthly}, err)
	}
}

func revokeHours(repo *horas.Repository, enabled bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !enabled {
			writeFieldError(w, r, "service_unavailable", "escritura_core")
			return
		}
		student, err := catalogoUUID(chi.URLParam(r, "id"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		movement, err := catalogoUUID(chi.URLParam(r, "movimiento"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		identity, ok := auth.FromContext(r.Context())
		if !ok {
			WriteError(w, r, "unauthorized")
			return
		}
		actor, err := catalogoUUID(identity.ID)
		if err != nil {
			WriteError(w, r, "unauthorized")
			return
		}
		var body struct {
			Motivo string `json:"motivo"`
		}
		if err := ReadJSON(w, r, &body); err != nil {
			WriteInputError(w, r, err)
			return
		}
		body.Motivo = strings.TrimSpace(body.Motivo)
		if body.Motivo == "" || utf8.RuneCountInString(body.Motivo) > 500 || strings.ContainsRune(body.Motivo, 0) {
			writeFieldError(w, r, "bad_request", "motivo")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		if err := repo.Revoke(ctx, student, movement, actor, body.Motivo); err != nil {
			writeHours(w, r, http.StatusOK, nil, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func exportHours(repo *horas.Repository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		student, err := catalogoUUID(chi.URLParam(r, "id"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		if r.URL.RawQuery != "" {
			WriteError(w, r, "bad_request")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		result, err := repo.List(ctx, student, horas.ExportLimit, 0, true)
		if err != nil {
			writeHours(w, r, http.StatusOK, nil, err)
			return
		}
		if result.Total > horas.ExportLimit {
			WriteError(w, r, "payload_too_large")
			return
		}
		var content bytes.Buffer
		if err = horas.WriteXLSX(&content, result); err != nil {
			WriteError(w, r, "internal_error")
			return
		}
		writeXLSX(w, &content, "resumen-horas-"+result.Profile.Carnet+".xlsx")
	}
}

func registerHours(repo *horas.Repository, enabled bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !enabled {
			writeFieldError(w, r, "service_unavailable", "escritura_core")
			return
		}
		project, err := catalogoUUID(chi.URLParam(r, "id"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		enrollment, err := catalogoUUID(chi.URLParam(r, "participacion"))
		if err != nil {
			WriteInputError(w, r, err)
			return
		}
		identity, ok := auth.FromContext(r.Context())
		if !ok {
			WriteError(w, r, "unauthorized")
			return
		}
		actor, err := catalogoUUID(identity.ID)
		if err != nil {
			WriteError(w, r, "unauthorized")
			return
		}
		var body struct {
			Hours    int32  `json:"horas"`
			Category string `json:"categoria_horas"`
			Date     string `json:"fecha_horas"`
			Concept  string `json:"concepto"`
			Request  string `json:"solicitud_id"`
		}
		if err := ReadJSON(w, r, &body); err != nil {
			WriteInputError(w, r, err)
			return
		}
		if horas.CategoryLabel(body.Category) == "" {
			writeFieldError(w, r, "bad_request", "categoria_horas")
			return
		}
		if body.Hours <= 0 {
			writeFieldError(w, r, "bad_request", "horas")
			return
		}
		if date, err := time.Parse(time.DateOnly, body.Date); err != nil || date.Year() < 1 {
			writeFieldError(w, r, "bad_request", "fecha_horas")
			return
		}
		body.Concept = strings.TrimSpace(body.Concept)
		if body.Concept == "" || utf8.RuneCountInString(body.Concept) > 500 || strings.ContainsRune(body.Concept, 0) {
			writeFieldError(w, r, "bad_request", "concepto")
			return
		}
		key, err := catalogoUUID(body.Request)
		if err != nil {
			writeFieldError(w, r, "bad_request", "solicitud_id")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		item, err := repo.Register(ctx, project, enrollment, actor, horas.Credit{Hours: body.Hours, Category: body.Category, Date: body.Date, Concept: body.Concept, Request: key})
		status := http.StatusCreated
		if item.Replayed {
			status = http.StatusOK
		}
		writeHours(w, r, status, item, err)
	}
}

func writeHours(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	switch {
	case err == nil:
		WriteJSON(w, r, status, result)
	case errors.Is(err, pgx.ErrNoRows):
		WriteError(w, r, "not_found")
	case errors.Is(err, horas.ErrClosed):
		writeFieldError(w, r, "conflict", "estado_participacion")
	case errors.Is(err, horas.ErrDate):
		writeFieldError(w, r, "bad_request", "fecha_horas")
	case errors.Is(err, horas.ErrConflict):
		writeFieldError(w, r, "conflict", "solicitud_id")
	default:
		WriteError(w, r, "service_unavailable")
	}
}
