# MORE: an end-to-end encrypted workout log

[![CI](https://github.com/iDevelopp/MORE/actions/workflows/ci.yml/badge.svg)](https://github.com/iDevelopp/MORE/actions/workflows/ci.yml)

MORE (*My Own Rep Evolution*) is a web app for logging gym sessions and following progress, designed for a phone and
installable on its home screen. It is written in plain JavaScript with **no runtime dependency and no build step**.
Data is encrypted on the device; an optional Supabase project synchronises several devices without being able to read
anything. The interface is in French.

![Progress, exercise details and guided session screens, with invented data](docs/screenshots.png)

> **Proprietary software.** The code is public so that it can be read, but no licence to use, copy or modify it is
> granted: see [LICENSE](LICENSE).

## Features

- **Logging** for machines, dumbbells, floor exercises and treadmill, with fields adapted to each type.
- **Progress**: load, volume, estimated one-rep max, repetitions, duration, distance and speed over time.
- **Next load suggestion** based on progressive overload, and detection of personal records.
- **Guided sessions** from saved routines, with pre-filled loads and a rest timer.
- **History**: charts, monthly calendar, session notes, body weight.
- **Up to three accounts per device**, each encrypted with its own password.
- **Optional synchronisation**, and **read-only sharing links** on which a coach can leave comments.

## Security design

```mermaid
flowchart LR
    subgraph Device
        PW[Password] -->|PBKDF2| LK[Local key]
        PH[Secret phrase] -->|PBKDF2| SK[Sync key]
        LOG[Workout log] -->|AES-256-GCM, local key| LS[(localStorage)]
        LOG -->|AES-256-GCM, sync key| BLOB[Encrypted block]
    end
    BLOB -->|HTTPS| DB[(Supabase<br/>row-level security)]
```

- Keys are derived with PBKDF2-SHA-256 (250,000 iterations, random salt). AES-GCM also detects altered data.
- The secret phrase is never sent. The server stores the salt, the initialisation vector and the ciphertext.
- Each sharing link has its own random key, placed after the `#` of the URL, a part that browsers do not send to servers.
- Everything read from storage, a backup or the server goes through a strict validation step (`normalize` in
  [`js/data.js`](js/data.js)), and text is escaped before display. A Content Security Policy blocks external scripts.
- After five wrong passwords, unlocking is blocked for 30 seconds, then for longer each time, up to 15 minutes.

The tests check these points: stored accounts are decrypted with a second implementation (Node's `crypto`), and browser
tests search every request sent for the workout data, the phrase and the link key. The threat model and its limits are
in [SECURITY.md](SECURITY.md) (French).

The Supabase key in `js/config.js` is the *anon* key, which is meant to be public. Access is controlled by the
row-level security rules in [`supabase/`](supabase).

## Run it locally

The browser's encryption functions require `https://` or `localhost`, so opening the file directly does not work.

```bash
git clone https://github.com/iDevelopp/MORE.git
cd MORE
python3 -m http.server 8000     # then open http://localhost:8000
```

As configured, the app connects to the author's Supabase project, where sign-ups are closed. To try it with a local
account, empty `supabaseUrl` and `supabaseKey` in `js/config.js`.

| Key in `js/config.js` | Purpose |
|---|---|
| `demo` | `true` creates a demonstration account; keep `false` for real use |
| `supabaseUrl`, `supabaseKey` | Project used for synchronisation; without them, accounts are local |
| `allowSignup` | `false` hides the sign-up button |

Deployment, Supabase setup and iPhone installation are described in the [French guide](docs/GUIDE.fr.md).

## Project structure

The pages load classic scripts that share one global scope, so their order in `app.html` matters.

```text
index.html, app.html, suivi.html   landing page, application, shared progress page
js/core.js                         utilities and theme
js/data.js                         validation of incoming data, built-in routine
js/crypto.js                       encrypted local accounts
js/domain.js                       exercises, metrics, suggestions, records
js/charts.js                       SVG charts
js/sync.js                         synchronisation and sharing links
js/views.js, form.js, exercise.js, workout.js, settings.js, app.js   screens
js/suivi.js                        shared progress page
supabase/                          database schema and security rules
test/unit, test/e2e                tests
```

Files are referenced with `?v=` followed by the first 10 characters of their SHA-256, so that browsers fetch a new
version when a file changes. A test fails, and gives the expected value, when one is out of date.

## Tests and quality

Node.js 22 or later is needed for development only.

```bash
npm ci
npm run lint
npm run coverage                    # unit tests with coverage thresholds
npx playwright install chromium     # once
npm run test:e2e                    # browser tests
```

- **Unit tests** cover utilities, validation, encryption, workout rules and charts: 99 % of lines and 93 % of branches
  in those five files. CI requires at least 90 % and 85 %.
- **Browser tests** cover account creation, locking, logging, guided sessions, synchronisation between two devices and
  sharing. They replace Supabase with an in-memory server and never contact the real project.
- The screens and `sync.js` are only covered by the browser tests, and are not included in the coverage figures.

[GitHub Actions](.github/workflows/ci.yml) runs all of this on each pull request and on each push to `main`.

## Known limitations

- A lost password or secret phrase cannot be recovered: this follows from the encryption.
- 250,000 PBKDF2 iterations is below OWASP's current recommendation of 600,000 for SHA-256.
- Synchronisation keeps the most recent version of the whole log. Changes made on two offline devices are not merged.
- There is no service worker, so the app needs a connection to open.
- The SQL security rules are not covered by the automated tests.
- Browser tests run in Chromium only, although the app mainly targets Safari on iPhone.

## Possible improvements

1. Raise the PBKDF2 iteration count, re-encrypting existing accounts at the next unlock.
2. Merge entries by identifier when two devices have both changed.
3. Add a service worker for offline opening.
4. Convert the scripts to ES modules, to remove the shared global scope.
