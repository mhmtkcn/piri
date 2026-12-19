package main

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

func fromIP(ip string) func(*http.Request) {
	return func(r *http.Request) { r.Header.Set("X-Forwarded-For", ip) }
}

func withDevice(tok string) func(*http.Request) {
	return func(r *http.Request) { r.AddCookie(&http.Cookie{Name: deviceCookieName, Value: tok}) }
}

const ownerPW = "correct horse battery"

// signUpOwner creates an active account and returns the browser's device token.
func signUpOwner(t *testing.T, h *harness, name string) string {
	t.Helper()
	code := h.invite(1)
	r := h.do("POST", "/api/account/register", `{"username":"`+name+`","password":"`+ownerPW+`","invite":"`+code+`"}`, "")
	if r.code != http.StatusCreated {
		t.Fatalf("register: %d %v", r.code, r.body)
	}
	return deviceFrom(t, h, r)
}

func deviceFrom(t *testing.T, h *harness, r resp) string {
	t.Helper()
	for _, line := range r.header.Values("Set-Cookie") {
		c, err := http.ParseSetCookie(line)
		if err == nil && c.Name == deviceCookieName {
			if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode || c.Path != "/" {
				t.Fatalf("device cookie attributes: %+v", c)
			}
			return c.Value
		}
	}
	t.Fatal("no device cookie set")
	return ""
}

// failFromManyAddresses fails a sign-in for user from n different IPv6 networks.
func failFromManyAddresses(h *harness, user string, n int) {
	for i := 0; i < n; i++ {
		h.do("POST", "/api/account/login", `{"username":"`+user+`","password":"wrong-password-xx"}`, "", fromIP(fmt.Sprintf("2001:db8:%x::1", i)))
	}
}

func TestOthersCannotLockOwnerOutOfKnownBrowser(t *testing.T) {
	h := newHarness(t)
	dev := signUpOwner(t, h, "mehmet")
	failFromManyAddresses(h, "mehmet", 20)

	r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("198.51.100.7"), withDevice(dev))
	if r.code != http.StatusOK {
		t.Fatalf("owner on a known browser: got %d %v, want 200", r.code, r.body)
	}
	// The per-account limit still protects the account from new browsers.
	r = h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("198.51.100.8"))
	if r.code != http.StatusTooManyRequests {
		t.Fatalf("new browser after a guessing burst: got %d, want 429", r.code)
	}
}

func TestKnownBrowserStillHasItsOwnLimit(t *testing.T) {
	h := newHarness(t)
	dev := signUpOwner(t, h, "mehmet")
	for i := 0; i < 8; i++ {
		h.do("POST", "/api/account/login", `{"username":"mehmet","password":"wrong-password-xx"}`, "", fromIP(fmt.Sprintf("192.0.2.%d", i+1)), withDevice(dev))
	}
	r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("192.0.2.200"), withDevice(dev))
	if r.code != http.StatusTooManyRequests {
		t.Fatalf("stolen device cookie must not allow unlimited guessing: got %d", r.code)
	}
}

func TestDeviceOfOneUserDoesNotHelpAnother(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	other := signUpOwner(t, h, "attacker")
	failFromManyAddresses(h, "mehmet", 8)
	r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("198.51.100.9"), withDevice(other))
	if r.code != http.StatusTooManyRequests {
		t.Fatalf("another account's device cookie bypassed the limit: got %d", r.code)
	}
}

func TestFirstSignInRemembersBrowser(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("198.51.100.10"))
	if r.code != http.StatusOK {
		t.Fatalf("login: %d", r.code)
	}
	dev := deviceFrom(t, h, r)
	failFromManyAddresses(h, "mehmet", 8)
	if r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "", fromIP("198.51.100.10"), withDevice(dev)); r.code != http.StatusOK {
		t.Fatalf("remembered browser: got %d", r.code)
	}
}

func TestIPv6GroupedByNetwork(t *testing.T) {
	if a, b := limitKey("2001:db8:1:2::5"), limitKey("2001:db8:1:2:ffff::9"); a != b || a != "2001:db8:1:2::/64" {
		t.Fatalf("same /64 gave %q and %q", a, b)
	}
	if limitKey("2001:db8:1:3::5") == limitKey("2001:db8:1:2::5") {
		t.Fatal("different /64s share a key")
	}
	if k := limitKey("::ffff:192.0.2.4"); k != "192.0.2.4" {
		t.Fatalf("mapped IPv4: %q", k)
	}
	h := newHarness(t)
	// 20 different users, each failed from a new address in the same /64: the network is blocked.
	for i := 0; i < 20; i++ {
		h.do("POST", "/api/account/login", fmt.Sprintf(`{"username":"user%02d","password":"wrong-password-xx"}`, i), "", fromIP(fmt.Sprintf("2001:db8:9:9::%x", i+1)))
	}
	r := h.do("POST", "/api/account/login", `{"username":"another","password":"wrong-password-xx"}`, "", fromIP("2001:db8:9:9::abcd"))
	if r.code != http.StatusTooManyRequests {
		t.Fatalf("rotating addresses inside one /64: got %d, want 429", r.code)
	}
}

func TestBusyHashingAnswersFastAndIsNotAFailure(t *testing.T) {
	h := newHarness(t)
	signUpOwner(t, h, "mehmet")
	old := hashWait
	hashWait = 50 * time.Millisecond
	defer func() { hashWait = old }()
	for i := 0; i < cap(hashSlots); i++ {
		hashSlots <- struct{}{}
	}
	start := time.Now()
	for i := 0; i < 10; i++ {
		r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, "")
		if r.code != http.StatusServiceUnavailable || r.header.Get("Retry-After") == "" {
			t.Fatalf("busy: got %d", r.code)
		}
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Fatalf("busy answers took %v", d)
	}
	for i := 0; i < cap(hashSlots); i++ {
		<-hashSlots
	}
	if r := h.do("POST", "/api/account/login", `{"username":"mehmet","password":"`+ownerPW+`"}`, ""); r.code != http.StatusOK {
		t.Fatalf("after busy answers the owner should not be limited: got %d", r.code)
	}
}

func TestAdminResetForgetsBrowsers(t *testing.T) {
	h := newHarness(t)
	dev := signUpOwner(t, h, "mehmet")
	now := time.Now()
	h.st.Update(func(d *Data) error {
		if !d.deviceTrusted(dev, "mehmet", now) {
			t.Fatal("device not stored")
		}
		d.endDevices("mehmet")
		return nil
	})
	h.st.View(func(d *Data) error {
		if d.deviceTrusted(dev, "mehmet", now) {
			t.Fatal("device still trusted after endDevices")
		}
		return nil
	})
}
