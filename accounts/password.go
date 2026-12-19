package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// PBKDF2-HMAC-SHA256 at the OWASP 2023 work factor. It is in the Go standard library,
// so the service has no third-party dependencies. Stored as
// pbkdf2-sha256$<iterations>$<salt>$<key>, so the work factor can rise later:
// older hashes still verify and are upgraded at the next sign-in.
const (
	hashScheme     = "pbkdf2-sha256"
	hashIterations = 600_000
	saltBytes      = 16
	keyBytes       = 32
	minPassword    = 12
	maxPassword    = 256
)

var b64 = base64.RawStdEncoding

// hashSlots caps concurrent password hashing so a burst of sign-ins cannot pin every CPU.
var hashSlots = make(chan struct{}, 2)

// hashWait is how long a request waits for a free hashing slot. After that it gets a quick
// "busy" answer instead of queueing, so a flood of sign-ins can't make real people wait
// until their requests time out.
var hashWait = 3 * time.Second

var errBusy = errors.New("password hashing is busy")

func derive(password string, salt []byte, iterations int) ([]byte, error) {
	t := time.NewTimer(hashWait)
	defer t.Stop()
	select {
	case hashSlots <- struct{}{}:
	case <-t.C:
		return nil, errBusy
	}
	defer func() { <-hashSlots }()
	return pbkdf2.Key(sha256.New, password, salt, iterations, keyBytes)
}

func hashPassword(password string) (string, error) {
	salt := make([]byte, saltBytes)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := derive(password, salt, hashIterations)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s$%d$%s$%s", hashScheme, hashIterations, b64.EncodeToString(salt), b64.EncodeToString(key)), nil
}

// verifyPassword reports whether password matches the stored hash, and whether the hash
// should be replaced because it uses fewer iterations than the current setting. Weak hashes
// still verify, so their owners can sign in, and are upgraded at that moment. The error is
// errBusy when no hashing slot came free in time; the answer is then unknown, not "wrong".
func verifyPassword(stored, password string) (ok, rehash bool, err error) {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != hashScheme {
		return false, false, nil
	}
	iter, err := strconv.Atoi(parts[1])
	if err != nil || iter < 1 || iter > 10_000_000 {
		return false, false, nil
	}
	salt, err1 := b64.DecodeString(parts[2])
	want, err2 := b64.DecodeString(parts[3])
	if err1 != nil || err2 != nil || len(want) != keyBytes {
		return false, false, nil
	}
	got, err := derive(password, salt, iter)
	if errors.Is(err, errBusy) {
		return false, false, err
	}
	if err != nil {
		return false, false, nil
	}
	ok = subtle.ConstantTimeCompare(got, want) == 1
	return ok, ok && iter < hashIterations, nil
}

// dummyHash is checked when a username does not exist, so a wrong username takes as long as a wrong password.
var dummyHash = func() string {
	h, err := hashPassword("piri-dummy-password-for-timing")
	if err != nil {
		panic(err)
	}
	return h
}()

func checkPasswordRules(username, password string) error {
	n := utf8.RuneCountInString(password)
	switch {
	case !utf8.ValidString(password):
		return errors.New("Use a password with valid characters.")
	case n < minPassword:
		return fmt.Errorf("Use at least %d characters for the password.", minPassword)
	case n > maxPassword:
		return fmt.Errorf("Use at most %d characters for the password.", maxPassword)
	case strings.EqualFold(password, username):
		return errors.New("The password can't be the same as the username.")
	}
	return nil
}
