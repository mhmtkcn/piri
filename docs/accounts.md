# Accounts

piri has optional sign-in, run by a small service in `accounts/` (Go, standard library only). Sign-up is by invite code or by request and approval: nobody gets a working account without one of the two.

Nothing on the map needs an account yet. Scripts that want to put a feature behind sign-in read `window.PiriAccount.user` (the username, or `null`) and listen for the `piri-account` event, which fires on every sign-in and sign-out. `window.PiriAccount.ready` resolves once the first check is done, and `window.PiriAccount.available` says whether the service answered at all. This only hides things in the browser. Data that must stay private has to be served through a check on the server, never shipped in a public file.

When the service isn't running, `/api/account/me` returns the site's normal 404 page, so the account button stays hidden and the site works exactly as before.

## What it stores

One JSON file, `/var/lib/piri-accounts/accounts.json`, mode 0600, holding for each account the username, a PBKDF2-SHA256 password hash (600,000 iterations, random salt), its status (active, pending or disabled), and when it was created, approved and last signed in. There are no email addresses and no names. Session tokens, device tokens and invite codes are stored only as SHA-256 hashes, so a copy of the file can't be used to sign in or to redeem an invite. Client IP addresses are held in memory for rate limiting and never written to disk. The service logs, to the systemd journal, the username when an account is created or access is requested.

Password hashing uses PBKDF2 because it is in Go's standard library; Argon2id would need a third-party module. Hashes record their iteration count, so the work factor can be raised later: older hashes are upgraded at the next sign-in.

## Security

- Cookie `__Host-piri_session`: HttpOnly, Secure, SameSite=Strict, path `/`, 30 days. Each account keeps at most 10 sessions.
- Cookie `__Host-piri_device`: same attributes, one year. It marks a browser the account has signed in from before. It signs nobody in; it only gives that browser its own sign-in limit (see below). Each account remembers at most 10 browsers. An admin password reset, disable or delete forgets them all.
- State-changing requests must be JSON, from the configured origin, and at most 4 KB, with no unknown fields. Together with SameSite=Strict this blocks cross-site request forgery.
- Wrong username and wrong password get the same answer and take the same time.
- A sign-up with an invalid invite code, or while new requests are paused, gets the same answer whether or not the username exists. A valid sign-up for a taken name still says so, because the person needs to pick another one.
- Rate limits: 8 failed sign-ins per username and 20 per address per 15 minutes, where signing in to an account that is still waiting for approval counts as failed; 40 sign-in attempts of any kind per address per 15 minutes; 5 sign-up attempts per address per hour; 5 wrong current passwords per account per 15 minutes. At most 100 requests can wait for approval at once. IPv6 addresses count by their /64 network.
- A browser the account has signed in from before has its own limit of 8 failures per 15 minutes instead of the username's. So failed attempts from elsewhere, whether someone guessing or someone trying to lock the owner out, never stop the owner signing in from a browser they have used. A new browser still waits out the username limit.
- At most 2 passwords are hashed at once. A request that can't get a slot within 3 seconds gets a quick "busy" answer (HTTP 503, `Retry-After: 5`) instead of queueing, and it doesn't count as a failed attempt.
- Changing a password signs out the account's other sessions. Disabling or deleting an account signs it out everywhere.
- The service refuses to listen on anything but a loopback address, and only trusts `X-Forwarded-For` (last entry) from loopback.
- Passwords must be 12 to 256 characters and differ from the username. There are no composition rules.

## Install on the server

Build as an unprivileged user from a reviewed checkout with a currently supported Go release (the security audit checks against the latest stable one; older Go versions carry known standard-library vulnerabilities), then install as root. Rebuild and reinstall when the weekly audit flags a Go update:

```sh
cd accounts && go test ./... && go build -trimpath -o piri-accounts .
sudo install -m 0755 piri-accounts /usr/local/bin/piri-accounts
sudo useradd --system --no-create-home --shell /usr/sbin/nologin piri-accounts
sudo install -m 0644 ../deploy/piri-accounts.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now piri-accounts
```

Add this to the `piri.akcin.net` site block in the Caddyfile, before the static file handling, and reload Caddy. Keep the existing TLS, CSP and header settings as they are. The site CSP already allows `connect-src 'self'`.

```caddy
handle /api/account/* {
	reverse_proxy 127.0.0.1:8790
}
```

Check it: `curl -s https://piri.akcin.net/api/account/me` should return `{"user":null}`.

## Admin commands

Run them as the service user so the file keeps its owner:

```sh
sudo -u piri-accounts piri-accounts invite -note "for Ana"   # prints a code, shown once
sudo -u piri-accounts piri-accounts invite -uses 5 -days 30 # one code, five accounts
sudo -u piri-accounts piri-accounts invites                 # IDs, use counts, expiry
sudo -u piri-accounts piri-accounts revoke-invite 98cfe919
sudo -u piri-accounts piri-accounts pending                 # requests waiting for approval
sudo -u piri-accounts piri-accounts approve ana
sudo -u piri-accounts piri-accounts users
sudo -u piri-accounts piri-accounts disable ana             # or enable / delete
read -rs PW && printf '%s\n' "$PW" | sudo -u piri-accounts piri-accounts set-password ana
journalctl -u piri-accounts                                 # new requests show up here
```

The commands and the running service lock the file for every change, so they are safe to use while it runs.

## Backup

Back up `/var/lib/piri-accounts/accounts.json` with the rest of the server. It holds only hashes, but treat it as private.
