package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base32"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
)

const (
	statusActive   = "active"
	statusPending  = "pending"
	statusDisabled = "disabled"

	sessionLifetime    = 30 * 24 * time.Hour
	maxSessionsPerUser = 10
	deviceLifetime     = 365 * 24 * time.Hour
	maxDevicesPerUser  = 10
	maxPending         = 100
)

type User struct {
	Hash      string    `json:"hash"`
	Status    string    `json:"status"`
	Created   time.Time `json:"created"`
	Approved  time.Time `json:"approved,omitzero"`
	LastLogin time.Time `json:"last_login,omitzero"`
	Invite    string    `json:"invite,omitempty"` // id of the invite used, if any
}

type Invite struct {
	Created time.Time `json:"created"`
	Expires time.Time `json:"expires"`
	Uses    int       `json:"uses"`
	Used    int       `json:"used"`
	Note    string    `json:"note,omitempty"`
}

type Session struct {
	User    string    `json:"user"`
	Created time.Time `json:"created"`
	Expires time.Time `json:"expires"`
}

// Device is a browser an account has signed in from before. It doesn't sign anyone in: it only
// lets that browser keep its own sign-in limit, so failed attempts from elsewhere can't lock it out.
type Device = Session

// Data is the whole account file. Invite codes, session and device tokens are stored only as SHA-256 hashes,
// so a copy of the file cannot be used to sign in or to redeem an invite.
type Data struct {
	Version  int                 `json:"version"`
	Users    map[string]*User    `json:"users"`
	Invites  map[string]*Invite  `json:"invites"`
	Sessions map[string]*Session `json:"sessions"`
	Devices  map[string]*Device  `json:"devices,omitempty"`
}

// Store keeps every operation on the JSON file under an exclusive lock, so the running
// service and the admin command line can change accounts at the same time safely.
type Store struct{ path string }

var errNotFound = errors.New("not found")

func (s *Store) lock() (*os.File, error) {
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(s.path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return f, nil
}

func (s *Store) load() (*Data, error) {
	d := &Data{Version: 1, Users: map[string]*User{}, Invites: map[string]*Invite{}, Sessions: map[string]*Session{}, Devices: map[string]*Device{}}
	b, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return d, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, d); err != nil {
		return nil, fmt.Errorf("account file %s is damaged: %w", s.path, err)
	}
	if d.Version != 1 {
		return nil, fmt.Errorf("account file version %d is not supported", d.Version)
	}
	if d.Users == nil {
		d.Users = map[string]*User{}
	}
	if d.Invites == nil {
		d.Invites = map[string]*Invite{}
	}
	if d.Sessions == nil {
		d.Sessions = map[string]*Session{}
	}
	if d.Devices == nil {
		d.Devices = map[string]*Device{}
	}
	return d, nil
}

func (s *Store) save(d *Data) error {
	now := time.Now()
	for _, m := range []map[string]*Session{d.Sessions, d.Devices} {
		for k, v := range m {
			if _, ok := d.Users[v.User]; !ok || now.After(v.Expires) {
				delete(m, k)
			}
		}
	}
	b, err := json.MarshalIndent(d, "", " ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".accounts-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(append(b, '\n')); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp.Name(), s.path); err != nil {
		return err
	}
	if dir, err := os.Open(filepath.Dir(s.path)); err == nil {
		dir.Sync()
		dir.Close()
	}
	return nil
}

// View runs fn on the current data without saving.
func (s *Store) View(fn func(*Data) error) error {
	l, err := s.lock()
	if err != nil {
		return err
	}
	defer l.Close()
	d, err := s.load()
	if err != nil {
		return err
	}
	return fn(d)
}

// Update runs fn and saves the result if fn returns nil.
func (s *Store) Update(fn func(*Data) error) error {
	l, err := s.lock()
	if err != nil {
		return err
	}
	defer l.Close()
	d, err := s.load()
	if err != nil {
		return err
	}
	if err := fn(d); err != nil {
		return err
	}
	return s.save(d)
}

var usernameRE = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{2,31}$`)

func normalizeUsername(u string) (string, error) {
	u = strings.ToLower(strings.TrimSpace(u))
	if !usernameRE.MatchString(u) {
		return "", errors.New("Use 3 to 32 letters, digits, dots, dashes or underscores for the username, starting with a letter or digit.")
	}
	return u, nil
}

func digest(secret string) string {
	h := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(h[:])
}

func newSessionToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

var inviteAlphabet = base32.NewEncoding("ABCDEFGHJKLMNPQRSTUVWXYZ23456789").WithPadding(base32.NoPadding)

// newInviteCode returns a code such as K7QM-2XRT-PB9W-HN4C (80 bits), easy to read out or type.
func newInviteCode() (string, error) {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	s := inviteAlphabet.EncodeToString(b)
	return s[0:4] + "-" + s[4:8] + "-" + s[8:12] + "-" + s[12:16], nil
}

// inviteKey maps what a person typed to the stored hash: case, spaces and dashes don't matter.
func inviteKey(code string) string {
	c := strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(strings.TrimSpace(code)))
	return digest("invite:" + c)
}

// inviteID is the short public label of an invite, safe to show in listings.
func inviteID(key string) string { return key[:8] }

// redeem checks an invite and counts one use. The caller saves the data.
func (d *Data) redeem(code string, now time.Time) (string, bool) {
	key := inviteKey(code)
	inv, ok := d.Invites[key]
	if !ok || now.After(inv.Expires) || inv.Used >= inv.Uses {
		return "", false
	}
	inv.Used++
	return inviteID(key), true
}

func (d *Data) pendingCount() int {
	n := 0
	for _, u := range d.Users {
		if u.Status == statusPending {
			n++
		}
	}
	return n
}

// addSession stores a new session and drops the user's oldest ones beyond the limit.
func (d *Data) addSession(user, token string, now time.Time) {
	d.Sessions[digest(token)] = &Session{User: user, Created: now, Expires: now.Add(sessionLifetime)}
	keepNewest(d.Sessions, user, maxSessionsPerUser)
}

// addDevice remembers a browser the user has signed in from, keeping the newest few.
func (d *Data) addDevice(user, token string, now time.Time) {
	d.Devices[digest(token)] = &Device{User: user, Created: now, Expires: now.Add(deviceLifetime)}
	keepNewest(d.Devices, user, maxDevicesPerUser)
}

// deviceTrusted reports whether token belongs to a browser user has signed in from before.
func (d *Data) deviceTrusted(token, user string, now time.Time) bool {
	if token == "" || len(token) > 100 || user == "" {
		return false
	}
	dv, ok := d.Devices[digest(token)]
	return ok && dv.User == user && !now.After(dv.Expires)
}

// endDevices forgets every browser of a user, for when an admin resets, disables or deletes it.
func (d *Data) endDevices(user string) {
	for k, dv := range d.Devices {
		if dv.User == user {
			delete(d.Devices, k)
		}
	}
}

// keepNewest drops a user's oldest entries beyond limit.
func keepNewest(m map[string]*Session, user string, limit int) {
	type kv struct {
		k string
		t time.Time
	}
	var mine []kv
	for k, s := range m {
		if s.User == user {
			mine = append(mine, kv{k, s.Created})
		}
	}
	for len(mine) > limit {
		oldest := 0
		for i := range mine {
			if mine[i].t.Before(mine[oldest].t) {
				oldest = i
			}
		}
		delete(m, mine[oldest].k)
		mine = append(mine[:oldest], mine[oldest+1:]...)
	}
}

func (d *Data) endSessions(user, except string) {
	for k, s := range d.Sessions {
		if s.User == user && k != except {
			delete(d.Sessions, k)
		}
	}
}

// sessionUser returns the active user behind a session token.
func (d *Data) sessionUser(token string, now time.Time) (string, string, bool) {
	if token == "" || len(token) > 100 {
		return "", "", false
	}
	key := digest(token)
	s, ok := d.Sessions[key]
	if !ok || now.After(s.Expires) {
		return "", "", false
	}
	u, ok := d.Users[s.User]
	if !ok || u.Status != statusActive {
		return "", "", false
	}
	return s.User, key, true
}
