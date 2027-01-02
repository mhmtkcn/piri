package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const origin = "https://piri.test"

type harness struct {
	t   *testing.T
	srv *Server
	h   http.Handler
	st  *Store
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	st := &Store{path: filepath.Join(t.TempDir(), "accounts.json")}
	s := NewServer(st, origin)
	return &harness{t: t, srv: s, h: s.Handler(), st: st}
}

type resp struct {
	code   int
	body   map[string]any
	cookie *http.Cookie
	header http.Header
}

func (h *harness) do(method, path, payload, cookie string, edit ...func(*http.Request)) resp {
	h.t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(payload))
	r.RemoteAddr = "127.0.0.1:5000"
	r.Header.Set("X-Forwarded-For", "203.0.113.9")
	if method == http.MethodPost {
		r.Header.Set("Origin", origin)
		r.Header.Set("Content-Type", "application/json")
	}
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: cookieName, Value: cookie})
	}
	for _, e := range edit {
		e(r)
	}
	w := httptest.NewRecorder()
	h.h.ServeHTTP(w, r)
	out := resp{code: w.Code, header: w.Header()}
	json.Unmarshal(w.Body.Bytes(), &out.body)
	for _, c := range w.Result().Cookies() {
		if c.Name == cookieName {
			out.cookie = c
		}
	}
	return out
}

func (h *harness) invite(uses int) string {
	h.t.Helper()
	code, _ := newInviteCode()
	err := h.st.Update(func(d *Data) error {
		d.Invites[inviteKey(code)] = &Invite{Created: time.Now(), Expires: time.Now().Add(time.Hour), Uses: uses}
		return nil
	})
	if err != nil {
		h.t.Fatal(err)
	}
	return code
}

func TestInviteSignUpSignsIn(t *testing.T) {
	h := newHarness(t)
	code := h.invite(1)
	r := h.do("POST", "/api/account/register", `{"username":"Mehmet","password":"correct horse battery","invite":"`+strings.ToLower(code)+`"}`, "")
	if r.code != http.StatusCreated || r.body["user"] != "mehmet" || r.cookie == nil {
		t.Fatalf("register: %+v", r)
	}
	c := r.cookie
	if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" {
		t.Fatalf("cookie flags: %+v", c)
	}
	if me := h.do("GET", "/api/account/me", "", ""); me.code != 200 || me.body["user"] != nil {
		t.Fatalf("signed-out me = %d %v, want 200 with no user", me.code, me.body)
	}
	if me := h.do("GET", "/api/account/me", "", c.Value); me.code != 200 || me.body["user"] != "mehmet" {
		t.Fatalf("me: %+v", me)
	}
	// The invite was single use.
	if r := h.do("POST", "/api/account/register", `{"username":"second","password":"correct horse battery","invite":"`+code+`"}`, ""); r.code != http.StatusBadRequest {
		t.Fatalf("reused invite: %+v", r)
	}
}

func TestRequestNeedsApproval(t *testing.T) {
	h := newHarness(t)
	r := h.do("POST", "/api/account/register", `{"username":"ana","password":"a long enough password"}`, "")
	if r.code != http.StatusAccepted || r.body["status"] != "pending" || r.cookie != nil {
		t.Fatalf("request: %+v", r)
	}
	if r := h.do("POST", "/api/account/login", `{"username":"ana","password":"a long enough password"}`, ""); r.code != http.StatusForbidden || r.cookie != nil {
		t.Fatalf("pending login: %+v", r)
	}
	// A wrong password on a pending account looks like any wrong password.
	if r := h.do("POST", "/api/account/login", `{"username":"ana","password":"not the password"}`, ""); r.code != http.StatusUnauthorized {
		t.Fatalf("pending wrong password: %+v", r)
	}
	if err := setStatus(h.st, "approve", "ana"); err != nil {
		t.Fatal(err)
	}
	if r := h.do("POST", "/api/account/login", `{"username":"ana","password":"a long enough password"}`, ""); r.code != 200 || r.cookie == nil {
		t.Fatalf("approved login: %+v", r)
	}
}

func TestNoUsernameEnumerationOnLogin(t *testing.T) {
	h := newHarness(t)
	h.do("POST", "/api/account/register", `{"username":"real","password":"a long enough password","invite":"`+h.invite(1)+`"}`, "")
	a := h.do("POST", "/api/account/login", `{"username":"real","password":"wrong password here"}`, "")
	b := h.do("POST", "/api/account/login", `{"username":"ghost","password":"wrong password here"}`, "")
	if a.code != b.code || a.body["error"] != b.body["error"] {
		t.Fatalf("responses differ: %+v vs %+v", a, b)
	}
}

func TestCrossSiteAndMalformedRequestsAreRefused(t *testing.T) {
	h := newHarness(t)
	body := `{"username":"x","password":"y"}`
	cases := map[string]func(*http.Request){
		"other origin": func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") },
		"no origin":    func(r *http.Request) { r.Header.Del("Origin") },
		"form post":    func(r *http.Request) { r.Header.Set("Content-Type", "application/x-www-form-urlencoded") },
	}
	for name, edit := range cases {
		if r := h.do("POST", "/api/account/login", body, "", edit); r.code < 400 || r.code == http.StatusUnauthorized {
			t.Errorf("%s: got %d", name, r.code)
		}
	}
	if r := h.do("POST", "/api/account/login", `{"username":"x","password":"y","admin":true}`, ""); r.code != http.StatusBadRequest {
		t.Errorf("unknown field: %d", r.code)
	}
	if r := h.do("POST", "/api/account/login", `{"username":"`+strings.Repeat("a", 5000)+`"}`, ""); r.code != http.StatusRequestEntityTooLarge {
		t.Errorf("large body: %d", r.code)
	}
	if r := h.do("GET", "/api/account/login", "", ""); r.code != http.StatusMethodNotAllowed && r.code != http.StatusNotFound {
		t.Errorf("GET login: %d", r.code)
	}
}

func TestResponsesAreNotCached(t *testing.T) {
	h := newHarness(t)
	r := h.do("GET", "/api/account/me", "", "")
	if r.code != http.StatusOK || r.header.Get("Cache-Control") != "no-store" || r.header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("%+v", r)
	}
}

func TestLoginRateLimit(t *testing.T) {
	h := newHarness(t)
	var last resp
	for i := 0; i < 9; i++ {
		last = h.do("POST", "/api/account/login", `{"username":"target","password":"guess guess guess"}`, "")
	}
	if last.code != http.StatusTooManyRequests || last.header.Get("Retry-After") == "" {
		t.Fatalf("expected 429, got %+v", last)
	}
	// Another client address is limited per username too.
	r := h.do("POST", "/api/account/login", `{"username":"target","password":"guess guess guess"}`, "", func(r *http.Request) { r.Header.Set("X-Forwarded-For", "198.51.100.7") })
	if r.code != http.StatusTooManyRequests {
		t.Fatalf("per-user limit: %+v", r)
	}
}

func TestForwardedForIsTrustedOnlyFromLoopback(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "192.0.2.1:1234"
	r.Header.Set("X-Forwarded-For", "203.0.113.5")
	if ip := clientIP(r); ip != "192.0.2.1" {
		t.Fatalf("spoofed: %s", ip)
	}
	r.RemoteAddr = "127.0.0.1:1"
	r.Header.Set("X-Forwarded-For", "1.1.1.1, 203.0.113.5")
	if ip := clientIP(r); ip != "203.0.113.5" {
		t.Fatalf("proxy: %s", ip)
	}
}

func TestLogoutAndPasswordChangeEndSessions(t *testing.T) {
	h := newHarness(t)
	code := h.invite(1)
	a := h.do("POST", "/api/account/register", `{"username":"lena","password":"first password ok","invite":"`+code+`"}`, "").cookie.Value
	b := h.do("POST", "/api/account/login", `{"username":"lena","password":"first password ok"}`, "").cookie.Value
	if r := h.do("POST", "/api/account/password", `{"current":"first password ok","new":"second password ok"}`, a); r.code != 200 {
		t.Fatalf("change: %+v", r)
	}
	if r := h.do("GET", "/api/account/me", "", b); r.body["user"] != nil {
		t.Fatal("other session survived a password change")
	}
	if r := h.do("GET", "/api/account/me", "", a); r.body["user"] == nil {
		t.Fatal("current session should survive")
	}
	if r := h.do("POST", "/api/account/logout", `{}`, a); r.code != 200 || r.cookie == nil || r.cookie.MaxAge >= 0 {
		t.Fatalf("logout: %+v", r)
	}
	if r := h.do("GET", "/api/account/me", "", a); r.body["user"] != nil {
		t.Fatal("session survived logout")
	}
}

func TestDisableEndsSessions(t *testing.T) {
	h := newHarness(t)
	tok := h.do("POST", "/api/account/register", `{"username":"omar","password":"a long enough password","invite":"`+h.invite(1)+`"}`, "").cookie.Value
	if err := setStatus(h.st, "disable", "omar"); err != nil {
		t.Fatal(err)
	}
	if r := h.do("GET", "/api/account/me", "", tok); r.body["user"] != nil {
		t.Fatal("disabled user still signed in")
	}
	if r := h.do("POST", "/api/account/login", `{"username":"omar","password":"a long enough password"}`, ""); r.code != http.StatusUnauthorized {
		t.Fatalf("disabled login: %+v", r)
	}
}

func TestStoreHoldsNoSecretsInTheClear(t *testing.T) {
	h := newHarness(t)
	code := h.invite(2)
	tok := h.do("POST", "/api/account/register", `{"username":"kai","password":"plain text password","invite":"`+code+`"}`, "").cookie.Value
	raw, _ := os.ReadFile(h.st.path)
	for _, secret := range []string{tok, code, strings.ReplaceAll(code, "-", ""), "plain text password"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("store contains %q", secret)
		}
	}
	if fi, _ := os.Stat(h.st.path); fi.Mode().Perm() != 0o600 {
		t.Fatalf("store mode %v", fi.Mode().Perm())
	}
}

func TestRules(t *testing.T) {
	for _, u := range []string{"ab", "-lead", "has space", "ünï", strings.Repeat("a", 33)} {
		if _, err := normalizeUsername(u); err == nil {
			t.Errorf("username %q accepted", u)
		}
	}
	if err := checkPasswordRules("someone", "short"); err == nil {
		t.Error("short password accepted")
	}
	if err := checkPasswordRules("longusername1", "LongUserName1"); err == nil {
		t.Error("password equal to username accepted")
	}
}

func TestOldHashesAreUpgraded(t *testing.T) {
	salt := []byte("0123456789abcdef")
	key, _ := derive("upgrade me please", salt, 200_000)
	old := hashScheme + "$200000$" + b64.EncodeToString(salt) + "$" + b64.EncodeToString(key)
	if ok, rehash, _ := verifyPassword(old, "upgrade me please"); !ok || !rehash {
		t.Fatalf("ok=%v rehash=%v", ok, rehash)
	}
	weak := hashScheme + "$1000$" + b64.EncodeToString(salt) + "$"
	k2, _ := derive("weak but right", salt, 1000)
	if ok, rehash, _ := verifyPassword(weak+b64.EncodeToString(k2), "weak but right"); !ok || !rehash {
		t.Fatalf("weak hash: ok=%v rehash=%v", ok, rehash)
	}
	if ok, _, _ := verifyPassword(old, "wrong"); ok {
		t.Fatal("wrong password verified")
	}
}

func TestConcurrentRegistrationsDoNotLoseWrites(t *testing.T) {
	h := newHarness(t)
	code := h.invite(6)
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			h.do("POST", "/api/account/register", `{"username":"user`+string(rune('a'+i))+`x","password":"a long enough password","invite":"`+code+`"}`, "",
				func(r *http.Request) { r.Header.Set("X-Forwarded-For", "203.0.113."+string(rune('1'+i))) })
		}(i)
	}
	wg.Wait()
	h.st.View(func(d *Data) error {
		if len(d.Users) != 6 || d.Invites[inviteKey(code)].Used != 6 {
			t.Fatalf("users=%d used=%d", len(d.Users), d.Invites[inviteKey(code)].Used)
		}
		return nil
	})
}

func TestEnableDoesNotSkipApproval(t *testing.T) {
	h := newHarness(t)
	h.do("POST", "/api/account/register", `{"username":"waiting","password":"a long enough password"}`, "")
	if err := setStatus(h.st, "enable", "waiting"); err == nil {
		t.Fatal("enable activated a pending account")
	}
	if err := setStatus(h.st, "approve", "waiting"); err != nil {
		t.Fatal(err)
	}
	setStatus(h.st, "disable", "waiting")
	if err := setStatus(h.st, "approve", "waiting"); err == nil {
		t.Fatal("approve re-enabled a disabled account")
	}
	if err := setStatus(h.st, "enable", "waiting"); err != nil {
		t.Fatal(err)
	}
}

func TestLimiterStaysBounded(t *testing.T) {
	l := newLimiter()
	now := time.Now()
	l.now = func() time.Time { return now }
	for i := 0; i < maxKeys+500; i++ {
		l.fail("login-ip:" + itoa(i))
	}
	if len(l.hits) > maxKeys {
		t.Fatalf("%d keys", len(l.hits))
	}
	now = now.Add(time.Hour) // every entry expires; the next failure sweeps them
	l.fail("login-ip:fresh")
	if len(l.hits) != 1 {
		t.Fatalf("after sweep: %d keys", len(l.hits))
	}
}
