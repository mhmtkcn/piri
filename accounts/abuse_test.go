package main

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

func TestPendingSignInsCountTowardsTheLimit(t *testing.T) {
	h := newHarness(t)
	if r := h.do("POST", "/api/account/register", `{"username":"waiting","password":"`+ownerPW+`"}`, ""); r.code != http.StatusAccepted {
		t.Fatalf("request: %d", r.code)
	}
	var last resp
	for i := 0; i < 9; i++ {
		last = h.do("POST", "/api/account/login", `{"username":"waiting","password":"`+ownerPW+`"}`, "", fromIP(fmt.Sprintf("198.51.100.%d", i+1)))
	}
	if last.code != http.StatusTooManyRequests {
		t.Fatalf("ninth sign-in to a pending account: got %d, want 429", last.code)
	}
}

func TestSuccessfulSignInsAreLimitedPerAddress(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	h.srv.limits.rules["login-try"] = rule{3, 15 * time.Minute}
	login := func(ip string) int {
		return h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP(ip)).code
	}
	for i := 0; i < 3; i++ {
		if c := login("198.51.100.1"); c != http.StatusOK {
			t.Fatalf("sign-in %d: got %d", i+1, c)
		}
	}
	if c := login("198.51.100.1"); c != http.StatusTooManyRequests {
		t.Fatalf("over the allowance: got %d, want 429", c)
	}
	if c := login("198.51.100.2"); c != http.StatusOK {
		t.Fatalf("another address: got %d, want 200", c)
	}
}

func TestBadInviteDoesNotRevealUsernames(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	probe := func(name string) resp {
		return h.do("POST", "/api/account/register", `{"username":"`+name+`","password":"a long enough password","invite":"AAAA-BBBB-CCCC-DDDD"}`, "", fromIP("198.51.100.3"))
	}
	taken, free := probe("mehmet"), probe("nobody")
	if taken.code != free.code || taken.body["error"] != free.body["error"] {
		t.Fatalf("taken: %d %v, free: %d %v", taken.code, taken.body, free.code, free.body)
	}
}

func TestFullQueueDoesNotRevealUsernames(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	h.st.Update(func(d *Data) error {
		for i := 0; i < maxPending; i++ {
			d.Users[fmt.Sprintf("waiting%d", i)] = &User{Status: statusPending}
		}
		return nil
	})
	for _, name := range []string{"mehmet", "nobody"} {
		if r := h.do("POST", "/api/account/register", `{"username":"`+name+`","password":"a long enough password"}`, "", fromIP("198.51.100.4")); r.code != http.StatusServiceUnavailable {
			t.Fatalf("%s: got %d, want 503", name, r.code)
		}
	}
}

func TestTakenNameDoesNotUseUpTheInvite(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	code := h.invite(1)
	if r := h.do("POST", "/api/account/register", `{"username":"mehmet","password":"`+ownerPW+`","invite":"`+code+`"}`, ""); r.code != http.StatusConflict {
		t.Fatalf("taken name: got %d, want 409", r.code)
	}
	if r := h.do("POST", "/api/account/register", `{"username":"second","password":"`+ownerPW+`","invite":"`+code+`"}`, ""); r.code != http.StatusCreated {
		t.Fatalf("invite after a taken name: got %d, want 201", r.code)
	}
}

func TestRegistrationFloodDoesNotSwitchOffSignInLimits(t *testing.T) {
	l := newLimiter()
	now := time.Now()
	l.now = func() time.Time { return now }
	for i := 0; i < maxKeys+10; i++ {
		l.fail("register-ip:" + itoa(i))
	}
	for i := 0; i < 8; i++ {
		l.fail("login-ip:198.51.100.5", "login-user:mehmet")
	}
	if l.blocked("login-user:mehmet") == 0 {
		t.Fatal("guesses were not counted while the registration table was full")
	}
}
