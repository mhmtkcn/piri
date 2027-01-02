package main

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

const (
	cookieName       = "__Host-piri_session"
	deviceCookieName = "__Host-piri_device"
)

type Server struct {
	store  *Store
	origin string // e.g. https://piri.akcin.net; state-changing requests must come from it
	now    func() time.Time
	limits *limiter
	secure bool // Secure cookies; off only for local tests over plain HTTP
}

func NewServer(store *Store, origin string) *Server {
	return &Server{store: store, origin: strings.TrimRight(origin, "/"), now: time.Now, limits: newLimiter(), secure: true}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/account/me", s.me)
	mux.HandleFunc("POST /api/account/login", s.post(s.login))
	mux.HandleFunc("POST /api/account/logout", s.post(s.logout))
	mux.HandleFunc("POST /api/account/register", s.post(s.register))
	mux.HandleFunc("POST /api/account/password", s.post(s.password))
	mux.HandleFunc("/api/account/", func(w http.ResponseWriter, r *http.Request) { reply(w, http.StatusNotFound, msg("Not found.")) })
	return headers(mux)
}

func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

type body map[string]any

func msg(text string) body { return body{"error": text} }

func reply(w http.ResponseWriter, code int, b body) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if b != nil {
		json.NewEncoder(w).Encode(b)
	}
}

func internal(w http.ResponseWriter, err error) {
	log.Printf("error: %v", err)
	reply(w, http.StatusInternalServerError, msg("Something went wrong. Try again in a minute."))
}

// post guards every state-changing endpoint: same-origin JSON only, small bodies, no unknown fields.
// SameSite=Strict cookies plus this Origin check stop cross-site request forgery.
func (s *Server) post(fn func(http.ResponseWriter, *http.Request, []byte)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o == "" || o != s.origin {
			reply(w, http.StatusForbidden, msg("This request must come from the piri site."))
			return
		}
		if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
			reply(w, http.StatusUnsupportedMediaType, msg("Send JSON."))
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 4097))
		if err != nil || len(b) > 4096 {
			reply(w, http.StatusRequestEntityTooLarge, msg("Request too large."))
			return
		}
		fn(w, r, b)
	}
}

func decode(b []byte, v any) error {
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return err
	}
	if dec.More() {
		return errors.New("trailing data")
	}
	return nil
}

// clientIP trusts X-Forwarded-For only from the local reverse proxy, and only its last entry,
// which is the address Caddy itself saw. IPv6 addresses are grouped by their /64, since one
// home or server usually holds a whole /64 and could otherwise use a new address per attempt.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			if p := strings.TrimSpace(parts[len(parts)-1]); net.ParseIP(p) != nil {
				return limitKey(p)
			}
		}
	}
	return limitKey(host)
}

// limitKey is the rate-limit key of an address: IPv4 as is, IPv6 as its /64 network.
func limitKey(host string) string {
	a, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	a = a.Unmap().WithZone("")
	if a.Is4() {
		return a.String()
	}
	p, err := a.Prefix(64)
	if err != nil {
		return host
	}
	return p.String()
}

func (s *Server) setCookie(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteStrictMode})
}

// setDeviceCookie marks this browser as one the account has signed in from. It is not a
// session: it signs nobody in, it only keeps this browser's sign-ins out of the shared limit.
func (s *Server) setDeviceCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{Name: deviceCookieName, Value: token, Path: "/", MaxAge: int(deviceLifetime / time.Second),
		HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteStrictMode})
}

func cookieValue(r *http.Request, name string) string {
	c, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return c.Value
}

func sessionToken(r *http.Request) string { return cookieValue(r, cookieName) }

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	var user string
	var ok bool
	err := s.store.View(func(d *Data) error {
		user, _, ok = d.sessionUser(sessionToken(r), s.now())
		return nil
	})
	if err != nil {
		internal(w, err)
		return
	}
	// Signed out is a normal answer, not an error: browsers log every 4xx in the console.
	if !ok {
		reply(w, http.StatusOK, body{"user": nil})
		return
	}
	reply(w, http.StatusOK, body{"user": user})
}

var errWrong = errors.New("Wrong username or password.")

type credentials struct {
	Username string `json:"username"`
	Password string `json:"password"`
	Invite   string `json:"invite,omitempty"`
}

func (s *Server) login(w http.ResponseWriter, r *http.Request, raw []byte) {
	var c credentials
	if decode(raw, &c) != nil || c.Invite != "" {
		reply(w, http.StatusBadRequest, msg("Send a username and a password."))
		return
	}
	ip := clientIP(r)
	user, _ := normalizeUsername(c.Username)
	device := cookieValue(r, deviceCookieName)
	now := s.now()
	var stored, status string
	var trusted bool
	if err := s.store.View(func(d *Data) error {
		if u, ok := d.Users[user]; ok {
			stored, status = u.Hash, u.Status
		}
		trusted = d.deviceTrusted(device, user, now)
		return nil
	}); err != nil {
		internal(w, err)
		return
	}
	// Failed sign-ins count per address and per account. A browser this account has signed in
	// from before gets its own count instead of the account's, so someone guessing, or trying to
	// lock the owner out, from elsewhere can't stop the owner signing in from their own browser.
	userKey := "login-user:" + user
	if trusted {
		userKey = "login-device:" + digest(device)
	}
	if wait := s.limits.blocked("login-ip:"+ip, userKey); wait > 0 {
		tooMany(w, wait)
		return
	}
	// Every attempt that gets this far costs a password hash, right or wrong, so each address
	// has an allowance of those too.
	if wait := s.limits.take("login-try:" + ip); wait > 0 {
		tooMany(w, wait)
		return
	}
	// Hash outside the lock. Unknown users are checked against a dummy hash so timing gives nothing away.
	ok, rehash, err := verifyPassword(stored, c.Password)
	if stored == "" {
		_, _, err = verifyPassword(dummyHash, c.Password)
		ok = false
	}
	if errors.Is(err, errBusy) {
		busy(w)
		return
	}
	if !ok || status == statusDisabled {
		s.limits.fail("login-ip:"+ip, userKey)
		reply(w, http.StatusUnauthorized, msg(errWrong.Error()))
		return
	}
	if status == statusPending {
		// Anyone can request an account, so signing in to one that isn't approved yet counts like a failure.
		s.limits.fail("login-ip:"+ip, userKey)
		reply(w, http.StatusForbidden, body{"error": "Your account is waiting for approval.", "status": statusPending})
		return
	}
	newHash := ""
	if rehash {
		newHash, _ = hashPassword(c.Password) // if busy, upgrade at a later sign-in
	}
	token, err := newSessionToken()
	if err != nil {
		internal(w, err)
		return
	}
	newDevice := ""
	if !trusted {
		if newDevice, err = newSessionToken(); err != nil {
			internal(w, err)
			return
		}
	}
	err = s.store.Update(func(d *Data) error {
		u, ok := d.Users[user]
		// The account may have changed while the password was being checked.
		if !ok || u.Hash != stored || u.Status != statusActive {
			return errWrong
		}
		if newHash != "" {
			u.Hash = newHash
		}
		u.LastLogin = now
		d.addSession(user, token, now)
		if newDevice != "" {
			d.addDevice(user, newDevice, now)
		}
		return nil
	})
	if errors.Is(err, errWrong) {
		reply(w, http.StatusUnauthorized, msg(errWrong.Error()))
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	s.limits.clear(userKey)
	s.setCookie(w, token, int(sessionLifetime/time.Second))
	if newDevice != "" {
		s.setDeviceCookie(w, newDevice)
	}
	reply(w, http.StatusOK, body{"user": user})
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request, _ []byte) {
	if tok := sessionToken(r); tok != "" {
		if err := s.store.Update(func(d *Data) error { delete(d.Sessions, digest(tok)); return nil }); err != nil {
			internal(w, err)
			return
		}
	}
	s.setCookie(w, "", -1)
	reply(w, http.StatusOK, body{"user": nil})
}

type inputError struct {
	code int
	text string
}

func (e inputError) Error() string { return e.text }

func (s *Server) register(w http.ResponseWriter, r *http.Request, raw []byte) {
	var c credentials
	if decode(raw, &c) != nil {
		reply(w, http.StatusBadRequest, msg("Send a username and a password."))
		return
	}
	ip := clientIP(r)
	if wait := s.limits.blocked("register-ip:" + ip); wait > 0 {
		tooMany(w, wait)
		return
	}
	// Every attempt counts, successful or not: requests create rows an admin has to read.
	s.limits.fail("register-ip:" + ip)
	user, err := normalizeUsername(c.Username)
	if err != nil {
		reply(w, http.StatusBadRequest, msg(err.Error()))
		return
	}
	if err := checkPasswordRules(user, c.Password); err != nil {
		reply(w, http.StatusBadRequest, msg(err.Error()))
		return
	}
	hash, err := hashPassword(c.Password)
	if errors.Is(err, errBusy) {
		busy(w)
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	token, err := newSessionToken()
	if err != nil {
		internal(w, err)
		return
	}
	device, err := newSessionToken()
	if err != nil {
		internal(w, err)
		return
	}
	now := s.now()
	status := statusPending
	err = s.store.Update(func(d *Data) error {
		// Check the invite and the queue before the username, so a request that can't succeed
		// gets the same answer whether or not the name exists.
		u := &User{Hash: hash, Status: statusPending, Created: now}
		if strings.TrimSpace(c.Invite) != "" {
			id, ok := d.redeem(c.Invite, now)
			if !ok {
				return inputError{http.StatusBadRequest, "That invite code is not valid or has been used."}
			}
			u.Status, u.Approved, u.Invite, u.LastLogin = statusActive, now, id, now
		} else if d.pendingCount() >= maxPending {
			return inputError{http.StatusServiceUnavailable, "New requests are paused. Ask for an invite code instead."}
		}
		if _, taken := d.Users[user]; taken {
			return inputError{http.StatusConflict, "That username is taken."} // nothing is saved, so the invite stays unused
		}
		d.Users[user] = u
		if u.Status == statusActive {
			d.addSession(user, token, now)
			d.addDevice(user, device, now)
		}
		status = u.Status
		return nil
	})
	var ie inputError
	if errors.As(err, &ie) {
		reply(w, ie.code, msg(ie.text))
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	if status == statusActive {
		log.Printf("account created with invite: %s", user)
		s.setCookie(w, token, int(sessionLifetime/time.Second))
		s.setDeviceCookie(w, device)
		reply(w, http.StatusCreated, body{"user": user, "status": status})
		return
	}
	log.Printf("access requested: %s (approve with: piri-accounts approve %s)", user, user)
	reply(w, http.StatusAccepted, body{"user": nil, "status": status})
}

func (s *Server) password(w http.ResponseWriter, r *http.Request, raw []byte) {
	var c struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if decode(raw, &c) != nil {
		reply(w, http.StatusBadRequest, msg("Send the current and the new password."))
		return
	}
	var user, key, stored string
	var ok bool
	if err := s.store.View(func(d *Data) error {
		user, key, ok = d.sessionUser(sessionToken(r), s.now())
		if ok {
			stored = d.Users[user].Hash
		}
		return nil
	}); err != nil {
		internal(w, err)
		return
	}
	if !ok {
		reply(w, http.StatusUnauthorized, msg("Sign in first."))
		return
	}
	if wait := s.limits.blocked("password-user:" + user); wait > 0 {
		tooMany(w, wait)
		return
	}
	good, _, err := verifyPassword(stored, c.Current)
	if errors.Is(err, errBusy) {
		busy(w)
		return
	}
	if !good {
		s.limits.fail("password-user:" + user)
		reply(w, http.StatusBadRequest, msg("The current password is wrong."))
		return
	}
	if err := checkPasswordRules(user, c.New); err != nil {
		reply(w, http.StatusBadRequest, msg(err.Error()))
		return
	}
	hash, err := hashPassword(c.New)
	if errors.Is(err, errBusy) {
		busy(w)
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	err = s.store.Update(func(d *Data) error {
		activeUser, activeKey, active := d.sessionUser(sessionToken(r), s.now())
		if !active || activeUser != user || activeKey != key {
			return inputError{http.StatusUnauthorized, "Sign in first."}
		}
		u, ok := d.Users[user]
		if !ok || u.Hash != stored {
			return inputError{http.StatusConflict, "The password changed meanwhile. Sign in again."}
		}
		u.Hash = hash
		d.endSessions(user, key) // sign out everywhere else
		return nil
	})
	var ie inputError
	if errors.As(err, &ie) {
		reply(w, ie.code, msg(ie.text))
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	reply(w, http.StatusOK, body{"user": user})
}

// busy answers when no password-hashing slot came free in time. It doesn't count as a failure.
func busy(w http.ResponseWriter) {
	w.Header().Set("Retry-After", "5")
	reply(w, http.StatusServiceUnavailable, msg("Sign-in is busy right now. Try again in a few seconds."))
}

func tooMany(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Retry-After", itoa(int(wait.Seconds())+1))
	reply(w, http.StatusTooManyRequests, msg("Too many attempts. Wait a few minutes and try again."))
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

// limiter allows a fixed number of failures per key in a sliding window. Memory and work stay
// bounded under a flood from many addresses: expired keys are swept at most every 30 seconds, and
// beyond maxKeys new keys are not recorded (existing ones, including per-username keys, still count).
// Each rule has its own maxKeys, so cheap requests such as malformed registrations can't use up
// the room for failed sign-ins. Those cost a password hash each, which is too slow to fill it.
type limiter struct {
	mu        sync.Mutex
	hits      map[string][]time.Time
	count     map[string]int // keys in hits per rule name
	rules     map[string]rule
	now       func() time.Time
	lastSweep time.Time
}

const maxKeys = 100_000

type rule struct {
	max    int
	window time.Duration
}

func newLimiter() *limiter {
	return &limiter{hits: map[string][]time.Time{}, count: map[string]int{}, now: time.Now, rules: map[string]rule{
		"login-try":     {40, 15 * time.Minute},
		"login-ip":      {20, 15 * time.Minute},
		"login-user":    {8, 15 * time.Minute},
		"login-device":  {8, 15 * time.Minute},
		"register-ip":   {5, time.Hour},
		"password-user": {5, 15 * time.Minute},
	}}
}

func ruleName(key string) string { return key[:strings.IndexByte(key, ':')] }

func (l *limiter) rule(key string) rule { return l.rules[ruleName(key)] }

func (l *limiter) drop(key string) {
	if _, known := l.hits[key]; known {
		delete(l.hits, key)
		l.count[ruleName(key)]--
	}
}

func (l *limiter) recent(key string, now time.Time) []time.Time {
	r := l.rule(key)
	keep := l.hits[key][:0]
	for _, t := range l.hits[key] {
		if now.Sub(t) < r.window {
			keep = append(keep, t)
		}
	}
	if len(keep) == 0 {
		l.drop(key)
		return nil
	}
	l.hits[key] = keep
	return keep
}

func (l *limiter) blocked(keys ...string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.wait(keys...)
}

// take records one use of key, or returns how long to wait if its allowance is used up.
// Checking and recording in one step keeps parallel requests from slipping past the limit.
func (l *limiter) take(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	if wait := l.wait(key); wait > 0 {
		return wait
	}
	l.record(key)
	return 0
}

func (l *limiter) wait(keys ...string) time.Duration {
	now := l.now()
	var wait time.Duration
	for _, k := range keys {
		r, hits := l.rule(k), l.recent(k, now)
		if len(hits) >= r.max {
			if w := r.window - now.Sub(hits[0]); w > wait {
				wait = w
			}
		}
	}
	return wait
}

func (l *limiter) fail(keys ...string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.record(keys...)
}

func (l *limiter) record(keys ...string) {
	now := l.now()
	if len(l.hits) > maxKeys/2 && now.Sub(l.lastSweep) > 30*time.Second {
		l.lastSweep = now
		for k := range l.hits {
			l.recent(k, now)
		}
	}
	for _, k := range keys {
		hits := l.recent(k, now)
		if hits == nil {
			if l.count[ruleName(k)] >= maxKeys {
				continue
			}
			l.count[ruleName(k)]++
		}
		l.hits[k] = append(hits, now)
	}
}

func (l *limiter) clear(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.drop(key)
}
