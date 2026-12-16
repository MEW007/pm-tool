# UI tests (optional, for the maintainer)

Click-tests the real app in Chromium against a **local** Postgres with all
migrations. Nothing here touches the live Supabase project.

How it works: `setup-db.sh` builds a fresh database `e2e` (auth stub from
`supabase/tests/00_auth_stub.sql`, migrations, seed, fixture). `shim.cjs` is a
small stand-in for PostgREST: it turns the app's supabase-js calls into SQL,
run as role `authenticated` with the logged-in user's id, so the real RLS
policies apply. The app runs with `vite`, pointed at the shim; the tests log
in by putting a session in the browser's local storage.

## One-time setup

- Postgres 16 or 17 (on a Mac: `brew install postgresql@17`), the binaries on `PATH`
- In the repo: `npm ci`, then `npm i --no-save pg playwright` and `npx playwright install chromium`

## Run

```
tests/ui/run.sh
```

Each `test-*.cjs` gets a fresh database. Screenshots and logs go to
`tests/ui/output/` (not committed). Settings: `PMTOOL_E2E_DIR` (default
`/tmp/pmtool-e2e`), `PMTOOL_E2E_PORT` (default 54330); ports 3999 (shim) and
5199 (app) must be free.

| File | Covers |
|---|---|
| `test-company.cjs` | Phase 4b/4c: company roles, Klanten, Contacten (one Firma field), Gebruikers, project Instellingen, Team from address book, Vergadertypes |
| `test-meetings.cjs` | Phase 5: series from a meeting type, meetings, attendance, minutes per topic, keyboard flow, type changes, paste-and-split, issue/reopen, Vorige keer, preparation |

The shim only supports what the app uses (select with `eq/neq/in/is/lt/lte/gt/gte`,
`order`, `limit`, insert, update, delete; no embedded selects). If a new screen
needs more, extend `shim.cjs`.
