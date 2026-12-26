package main

import (
	"net/http"
	"testing"
	"time"
)

func TestPasswordChangeRechecksSessionAtCommit(t *testing.T) {
	h := newHarness(t)
	token := h.do("POST", "/api/account/register", `{"username":"lena","password":"first password ok","invite":"`+h.invite(1)+`"}`, "").cookie.Value
	now := time.Now()
	calls := 0
	h.srv.now = func() time.Time {
		calls++
		if calls == 1 {
			return now
		}
		return now.Add(365 * 24 * time.Hour)
	}
	r := h.do("POST", "/api/account/password", `{"current":"first password ok","new":"second password ok"}`, token)
	if r.code != http.StatusUnauthorized {
		t.Fatalf("expired session committed password change: %+v", r)
	}
	h.srv.now = time.Now
	if r := h.do("POST", "/api/account/login", `{"username":"lena","password":"first password ok"}`, ""); r.code != http.StatusOK {
		t.Fatalf("original password must remain usable: %+v", r)
	}
}
