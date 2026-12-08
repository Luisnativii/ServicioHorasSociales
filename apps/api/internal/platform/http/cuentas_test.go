package httpserver

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"horas-sociales/api/internal/modules/admin"
	"horas-sociales/api/internal/platform/auth"
	"horas-sociales/api/internal/platform/password"
)

func tokenValido(t *testing.T, tokens *auth.Tokens, id pgtype.UUID) string {
	t.Helper()
	raw, err := tokens.Issue(id.String())
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func prepararCSRFConAcceso(t *testing.T, browser *auth.Browser, router http.Handler, acceso string) string {
	t.Helper()
	w := httptest.NewRecorder()
	req := httptest.NewRequest("GET", "http://localhost/api/v1/auth/csrf", nil)
	req.Host = "localhost"
	req.Header.Set("Origin", "http://localhost")
	req.AddCookie(&http.Cookie{Name: auth.CookieName, Value: acceso})
	router.ServeHTTP(w, req)
	if w.Code != http.StatusNoContent {
		t.Fatalf("csrf con acceso: %d %s", w.Code, w.Body.String())
	}
	for _, c := range w.Result().Cookies() {
		if c.Name == auth.CSRFCookie {
			return c.Value
		}
	}
	t.Fatal("cookie CSRF no preparada")
	return ""
}

func peticionCuentas(t *testing.T, router http.Handler, metodo, ruta string, acceso, csrf, body string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	req := httptest.NewRequest(metodo, "http://localhost"+ruta, strings.NewReader(body))
	req.Host = "localhost"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "http://localhost")
	if acceso != "" {
		req.AddCookie(&http.Cookie{Name: auth.CookieName, Value: acceso})
	}
	if csrf != "" {
		req.AddCookie(&http.Cookie{Name: auth.CSRFCookie, Value: csrf})
		req.Header.Set("X-CSRF-Token", csrf)
	}
	router.ServeHTTP(w, req)
	return w
}

type roleAccounts struct {
	buscadorFalso
	rows map[pgtype.UUID]admin.Administrator
}

func (f *roleAccounts) FindSession(_ context.Context, id pgtype.UUID) (admin.Administrator, error) {
	account, found := f.rows[id]
	if !found {
		return account, admin.ErrNotFound
	}
	return account, nil
}

func (f *roleAccounts) SetActive(_ context.Context, id pgtype.UUID, active bool) (admin.Administrator, error) {
	account := f.rows[id]
	account.Activo = active
	account.VersionSesion++
	f.rows[id] = account
	return account, nil
}

func (f *roleAccounts) ResetPassword(_ context.Context, id pgtype.UUID, hash string) (admin.Administrator, error) {
	account := f.rows[id]
	account.ContrasenaHash = hash
	account.VersionSesion++
	f.rows[id] = account
	return account, nil
}

func TestSupportAccountPermissions(t *testing.T) {
	support := cuentaDePrueba(true)
	support.Rol = admin.RoleSupport
	operator := support
	operator.ID.Bytes[0]++
	operator.Rol = "ADMIN"
	store := &roleAccounts{buscadorFalso: buscadorFalso{cuenta: support},
		rows: map[pgtype.UUID]admin.Administrator{support.ID: support, operator.ID: operator}}
	tokens, browser, router := routerDePrueba(t, store, nil)
	supportToken := tokenValido(t, tokens, support.ID)
	adminToken := tokenValido(t, tokens, operator.ID)
	supportCSRF := prepararCSRFConAcceso(t, browser, router, supportToken)
	adminCSRF := prepararCSRFConAcceso(t, browser, router, adminToken)
	path := "/api/v1/admin/cuentas"
	target := path + "/" + operator.ID.String()
	own := path + "/" + support.ID.String()
	check := func(method, path, token, csrf, body string, want int) {
		t.Helper()
		got := peticionCuentas(t, router, method, path, token, csrf, body)
		if got.Code != want {
			t.Fatalf("%s %s: got %d want %d", method, path, got.Code, want)
		}
	}
	check("GET", path, "", "", "", 401)
	check("GET", path, adminToken, "", "", 403)
	check("GET", path, supportToken, "", "", 200)
	check("POST", target+"/desactivar", adminToken, adminCSRF, "", 403)
	check("POST", own+"/desactivar", supportToken, supportCSRF, "", 403)
	check("POST", own+"/contrasena", supportToken, supportCSRF, "", 403)
	check("POST", target+"/contrasena", supportToken, "", "", 403)
	check("POST", target+"/contrasena", adminToken, adminCSRF, "", 403)
	check("POST", target+"/contrasena", supportToken, supportCSRF, `{"contrasena":"sin números"}`, 400)
	check("POST", target+"/contrasena", supportToken, supportCSRF, `{"contrasena":"password456"}`, 204)
	updated := store.rows[operator.ID]
	if ok, err := password.Verify(context.Background(), []byte("password456"), updated.ContrasenaHash); !ok || err != nil {
		t.Fatal("la contraseña nueva no quedó guardada como hash")
	}
	check("GET", "/api/v1/auth/me", adminToken, "", "", 401)
	adminToken, err := tokens.Issue(operator.ID.String(), updated.VersionSesion)
	if err != nil {
		t.Fatal(err)
	}
	check("GET", "/api/v1/auth/me", adminToken, "", "", 200)
	check("POST", target+"/desactivar", supportToken, supportCSRF, "", 200)
	check("GET", "/api/v1/auth/me", adminToken, "", "", 401)
	check("POST", target+"/activar", supportToken, supportCSRF, "", 200)
	check("GET", "/api/v1/auth/me", adminToken, "", "", 401)
	check("GET", "/api/v1/auth/me", supportToken, "", "", 200)
}
