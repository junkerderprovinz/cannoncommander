package web

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// spellings returns p in ways a proxy or a browser may leave it: escaped
// letters and slashes, empty and dotted segments, and detours through the
// prefixes the server lets pass its checks.
func spellings(p string) []string {
	segments := strings.Split(strings.TrimPrefix(p, "/"), "/")
	out := []string{p, "/" + p, p + "/", p + "%2F", strings.ToUpper(p)}
	for i, s := range segments {
		with := func(before, segment string) {
			head := strings.Join(segments[:i], "/")
			if head != "" {
				head = "/" + head
			}
			tail := strings.Join(append([]string{segment}, segments[i+1:]...), "/")
			out = append(out, head+before+tail)
		}
		with("/", fmt.Sprintf("%%%02x%s", s[0], s[1:]))
		for _, before := range []string{"//", "%2F", "%2f", "/%2F", "%2F/", "/./", "/%2e/", "/x/../", "/x/%2e%2e/", "/x%2F..%2F", "/x%2F%2e%2e%2F", "%5C", "/%00"} {
			if i > 0 || before[0] == '/' {
				with(before, s)
			}
		}
	}
	for _, door := range []string{"/dav", "/api/signin/v1", "/signin", "/api/signin/v1/me", "/s", "/assets"} {
		up := strings.Count(door, "/")
		for _, dots := range []string{"/..", "/%2e%2e", "%2F..", "%2F%2e%2e"} {
			out = append(out, door+strings.Repeat(dots, up)+p, door+strings.Repeat(dots, up)+strings.ReplaceAll(p, "/", "%2F"))
		}
	}
	return out
}

func answersData(rec *httptest.ResponseRecorder) bool {
	return rec.Code < 300 && strings.Contains(rec.Header().Get("Content-Type"), "json")
}

func TestAnOddlyWrittenAddressOpensNothing(t *testing.T) {
	h := newServer(t, withAdminPassword(t))
	admin := signIn(t, h, "admin", strong)
	if rec := send(t, h, "POST", "/api/signin/v1/accounts", map[string]string{"name": "anna", "password": strong, "role": "user"}, "Cookie", admin); rec.Code != http.StatusOK {
		t.Fatalf("new account: %d %s", rec.Code, rec.Body)
	}
	member := signIn(t, h, "anna", strong)
	reads := []string{"/api/v1/admin/users", "/api/v1/admin/rules", "/api/signin/v1/accounts", "/api/signin/v1/log", "/api/signin/v1/settings"}
	for _, p := range reads {
		if rec := send(t, h, "GET", p, nil, "Cookie", admin); !answersData(rec) {
			t.Fatalf("the admin reads %s: %d %s", p, rec.Code, rec.Body)
		}
		for _, s := range spellings(p) {
			if rec := send(t, h, "GET", s, nil); answersData(rec) {
				t.Errorf("GET %s without a sign-in: %d %s", s, rec.Code, rec.Body)
			}
			if rec := send(t, h, "GET", s, nil, "Cookie", member); answersData(rec) {
				t.Errorf("GET %s by a user who is no admin: %d %s", s, rec.Code, rec.Body)
			}
		}
	}

	group := map[string]string{"name": "gruppe"}
	foreign := []string{"Cookie", admin, "Origin", "https://evil.test", "Sec-Fetch-Site", "cross-site"}
	for _, s := range spellings("/api/v1/admin/groups") {
		for who, header := range map[string][]string{"nobody": nil, "a user who is no admin": {"Cookie", member}, "another site": foreign} {
			if rec := send(t, h, "POST", s, group, header...); rec.Code < 300 {
				t.Errorf("POST %s by %s: %d %s", s, who, rec.Code, rec.Body)
			}
		}
	}
	if rec := send(t, h, "POST", "/api/v1/admin/groups", group, "Cookie", admin); rec.Code >= 300 {
		t.Fatalf("the admin adds a group: %d %s", rec.Code, rec.Body)
	}
}
