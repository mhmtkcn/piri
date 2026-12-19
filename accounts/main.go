// piri-accounts: sign-in for piri.akcin.net. Invite or approval only.
//
//	piri-accounts serve [-listen 127.0.0.1:8790] [-origin https://piri.akcin.net]
//	piri-accounts invite [-uses 1] [-days 14] [-note text]
//	piri-accounts invites | users | pending
//	piri-accounts approve|disable|enable|delete USER
//	piri-accounts revoke-invite ID
//	piri-accounts set-password USER        (reads the new password from standard input)
//
// Every command takes -store PATH (default $PIRI_ACCOUNTS_STORE or /var/lib/piri-accounts/accounts.json).
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sort"
	"strings"
	"syscall"
	"text/tabwriter"
	"time"
)

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	cmd, args := os.Args[1], os.Args[2:]
	fs := flag.NewFlagSet(cmd, flag.ExitOnError)
	def := os.Getenv("PIRI_ACCOUNTS_STORE")
	if def == "" {
		def = "/var/lib/piri-accounts/accounts.json"
	}
	storePath := fs.String("store", def, "account file")
	listen := fs.String("listen", "127.0.0.1:8790", "address to listen on (keep it on loopback, behind Caddy)")
	origin := fs.String("origin", "https://piri.akcin.net", "site origin allowed to send requests")
	uses := fs.Int("uses", 1, "how many accounts the invite can create")
	days := fs.Int("days", 14, "days until the invite expires")
	note := fs.String("note", "", "who the invite is for (shown in listings)")
	fs.Parse(args)
	st := &Store{path: *storePath}
	out := tabwriter.NewWriter(os.Stdout, 0, 4, 2, ' ', 0)
	defer out.Flush()
	var err error
	switch cmd {
	case "serve":
		err = serve(st, *listen, *origin)
	case "invite":
		err = invite(st, out, *uses, *days, *note)
	case "invites":
		err = listInvites(st, out)
	case "users", "pending":
		err = listUsers(st, out, cmd == "pending")
	case "approve", "disable", "enable", "delete":
		err = setStatus(st, cmd, one(fs))
	case "revoke-invite":
		err = revokeInvite(st, one(fs))
	case "set-password":
		err = setPassword(st, one(fs))
	default:
		usage()
	}
	if err != nil {
		out.Flush()
		fmt.Fprintln(os.Stderr, "piri-accounts:", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: piri-accounts serve|invite|invites|users|pending|approve|disable|enable|delete|revoke-invite|set-password [flags] [USER|ID]")
	os.Exit(2)
}

func one(fs *flag.FlagSet) string {
	if fs.NArg() != 1 {
		usage()
	}
	return fs.Arg(0)
}

func serve(st *Store, listen, origin string) error {
	host, _, err := net.SplitHostPort(listen)
	if err != nil {
		return err
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		return fmt.Errorf("listen on a loopback address behind the reverse proxy, not %s", listen)
	}
	if !strings.HasPrefix(origin, "https://") {
		return errors.New("origin must be an https:// URL")
	}
	if err := st.View(func(*Data) error { return nil }); err != nil {
		return err
	}
	srv := &http.Server{Addr: listen, Handler: NewServer(st, origin).Handler(),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second,
		IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		srv.Shutdown(c)
	}()
	log.Printf("piri-accounts listening on %s for %s", listen, origin)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func invite(st *Store, out *tabwriter.Writer, uses, days int, note string) error {
	if uses < 1 || uses > 100 || days < 1 || days > 365 {
		return errors.New("use -uses 1..100 and -days 1..365")
	}
	code, err := newInviteCode()
	if err != nil {
		return err
	}
	now := time.Now()
	key := inviteKey(code)
	err = st.Update(func(d *Data) error {
		d.Invites[key] = &Invite{Created: now, Expires: now.AddDate(0, 0, days), Uses: uses, Note: note}
		return nil
	})
	if err != nil {
		return err
	}
	fmt.Fprintf(out, "Invite code:\t%s\nID:\t%s\nValid for:\t%d account(s), until %s\n", code, inviteID(key), uses, now.AddDate(0, 0, days).Format("2006-01-02"))
	fmt.Fprintln(out, "The code is shown only once; it is stored as a hash.")
	return nil
}

func listInvites(st *Store, out *tabwriter.Writer) error {
	return st.View(func(d *Data) error {
		fmt.Fprintln(out, "ID\tUSED\tEXPIRES\tNOTE")
		keys := make([]string, 0, len(d.Invites))
		for k := range d.Invites {
			keys = append(keys, k)
		}
		sort.Slice(keys, func(i, j int) bool { return d.Invites[keys[i]].Created.Before(d.Invites[keys[j]].Created) })
		for _, k := range keys {
			v := d.Invites[k]
			state := v.Expires.Format("2006-01-02")
			if time.Now().After(v.Expires) {
				state += " (expired)"
			}
			fmt.Fprintf(out, "%s\t%d/%d\t%s\t%s\n", inviteID(k), v.Used, v.Uses, state, v.Note)
		}
		return nil
	})
}

func listUsers(st *Store, out *tabwriter.Writer, pendingOnly bool) error {
	return st.View(func(d *Data) error {
		fmt.Fprintln(out, "USER\tSTATUS\tCREATED\tLAST SIGN-IN\tINVITE")
		names := make([]string, 0, len(d.Users))
		for n, u := range d.Users {
			if !pendingOnly || u.Status == statusPending {
				names = append(names, n)
			}
		}
		sort.Strings(names)
		for _, n := range names {
			u := d.Users[n]
			last := "-"
			if !u.LastLogin.IsZero() {
				last = u.LastLogin.Format("2006-01-02 15:04")
			}
			fmt.Fprintf(out, "%s\t%s\t%s\t%s\t%s\n", n, u.Status, u.Created.Format("2006-01-02"), last, u.Invite)
		}
		return nil
	})
}

func setStatus(st *Store, cmd, name string) error {
	user, err := normalizeUsername(name)
	if err != nil {
		return err
	}
	err = st.Update(func(d *Data) error {
		u, ok := d.Users[user]
		if !ok {
			return fmt.Errorf("no user %q", user)
		}
		switch cmd {
		case "approve", "enable":
			// approve is for requests, enable for disabled accounts: enable must not skip approval.
			if want := map[string]string{"approve": statusPending, "enable": statusDisabled}[cmd]; u.Status != want {
				return fmt.Errorf("%s is %s, not %s; use %s", user, u.Status, want, map[string]string{statusPending: "approve", statusDisabled: "enable", statusActive: "nothing, it is already active"}[u.Status])
			}
			u.Status = statusActive
			if u.Approved.IsZero() {
				u.Approved = time.Now()
			}
		case "disable":
			u.Status = statusDisabled
			d.endSessions(user, "")
			d.endDevices(user)
		case "delete":
			delete(d.Users, user)
			d.endSessions(user, "")
			d.endDevices(user)
		}
		return nil
	})
	if err == nil {
		fmt.Printf("%s: %s done\n", user, cmd)
	}
	return err
}

func revokeInvite(st *Store, id string) error {
	return st.Update(func(d *Data) error {
		for k := range d.Invites {
			if inviteID(k) == strings.ToLower(id) {
				delete(d.Invites, k)
				fmt.Printf("invite %s revoked\n", id)
				return nil
			}
		}
		return fmt.Errorf("no invite with ID %q", id)
	})
}

func setPassword(st *Store, name string) error {
	user, err := normalizeUsername(name)
	if err != nil {
		return err
	}
	line, err := bufio.NewReader(os.Stdin).ReadString('\n')
	if err != nil && line == "" {
		return errors.New("type the new password on standard input")
	}
	pw := strings.TrimRight(line, "\r\n")
	if err := checkPasswordRules(user, pw); err != nil {
		return err
	}
	hash, err := hashPassword(pw)
	if err != nil {
		return err
	}
	err = st.Update(func(d *Data) error {
		u, ok := d.Users[user]
		if !ok {
			return fmt.Errorf("no user %q", user)
		}
		u.Hash = hash
		d.endSessions(user, "")
		d.endDevices(user)
		return nil
	})
	if err == nil {
		fmt.Printf("%s: password set; existing sessions signed out\n", user)
	}
	return err
}
