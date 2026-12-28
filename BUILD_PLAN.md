# PM Tool – Build Plan

Online project management tool for running projects through meetings, minutes, actions, decisions and risks.
From 04/01/2027 it is extended for use in an electrical installation company: team meetings, project/site meetings and client meetings (plan agreed 2026-12-15, see §1, §2 Q8–Q17, §3.8–3.10).

- **Owner:** Ward Mertens
- **Started:** 2026-10-06
- **Status (2026-12-28):** Phases 0–7 live and tested by Ward. Phase 8 (visual design, Dutch UI, user names) built and tested locally; waiting for migration `011` live, merge to `main` and Ward's live test.

---

## 1. Decisions taken

| Date | Topic | Decision |
|------|-------|----------|
| 2026-10-06 | Hosting | Static web app on **GitHub Pages**, deployed by GitHub Actions |
| 2026-10-06 | Database | **Supabase** (Postgres, EU region), relational tables with Row Level Security (RLS) |
| 2026-10-06 | Users | **Small team editing**: every user logs in, access is granted per project |
| 2026-10-06 | Risks | **Both**: a risk register maintained directly, plus a `Risk` minute type that creates a linked register entry |
| 2026-10-06 | UI language | **English** |
| 2026-10-06 | Frontend | Vite + React + TypeScript + `supabase-js` (proposed default, see open questions) |
| 2026-10-06 | Repo | New separate repo `pm-tool`, **public** on GitHub |
| 2026-10-06 | Supabase tier | **Free tier** to start, mitigated with keep-alive job (Phase 10); revisit Pro later if needed |
| 2026-10-06 | Data scope | Not a PSA/client tool — this is a **private tool for Delaport ventures**; no third-party employer data-policy constraint |
| 2026-12-15 | Company use | Extend pm-tool (not PSA-MoM) for the electrical installation company Ward leads from 04/01/2027. PSA-MoM is a functional reference only; no PSA-MoM code is copied |
| 2026-12-15 | Meeting kinds | Project-based access stays. `projects.kind` = `job` (site/project), `team` (internal) or `client` (account); client page + "Mijn acties" read across projects |
| 2026-12-15 | UI language | **Dutch only** (reverses 2026-10-06 "English"); code and DB stay English |
| 2026-12-15 | Logins | Own staff only (±10–30). Externals have no login: contacts/members without profile, can own actions, receive minutes by PDF/e-mail |
| 2026-12-15 | Company roles | `admin` (CEO/office: users, clients, meeting types; sees all projects) and `staff` (address book, clients, own projects) |
| 2026-12-15 | Sign-in | Microsoft 365 (Entra ID via Supabase) for staff from go-live; magic links during development |
| 2026-12-15 | Visibility | Members per project; client and management meetings only for their members; admins see everything |
| 2026-12-15 | On site | Online only (mobile data/hotspot); tablet layout; no offline mode |
| 2026-12-15 | Distribution | PDF + e-mail text first (sent from Outlook); sending from the tool later |
| 2026-12-15 | Master data | Projects and clients entered by hand first; CSV import from ERP/planning software later |
| 2026-12-15 | Hosting | Free tier during development; **Supabase Pro from go-live**, company account, EU |
| 2026-12-15 | Risks | Risk register and Risk item type **optional per project** (`projects.risks_enabled`) |
| 2026-12-15 | Meeting types | 7 company-wide types with stable, numbered agenda topics (§3.10) |
| 2026-12-15 | Ownership | **Open (Q15)**: decided before go-live; development stays in this personal repo until then |

---

## 2. Open questions

| # | Question | Why it matters | Answer |
|---|----------|----------------|--------|
| Q1 | Separate GitHub repo for the tool (e.g. `pm-tool`)? | The current VSStudio repo only tracks `Projects/PSA`. GitHub Pages works best with one repo per app. | **Yes**, new repo `pm-tool` |
| Q2 | Public or private repo? | GitHub Pages on a **private** repo needs a paid GitHub plan (Pro/Team). A public repo is safe because there are no secrets in the code: data is protected by login + RLS. | **Public** |
| Q3 | Is storing project data on Supabase allowed by company policy? | Data sits on a third-party cloud (EU region). | **N/A** — this is not a PSA/client or employer project, it's a private tool for Delaport ventures. No employer data-policy constraint applies. |
| Q4 | Supabase free tier or Pro (~25 USD/month)? | Free projects **pause after 7 days without activity** and have no automatic backups. Mitigated by a keep-alive and nightly backup job (Phase 10), Pro removes the issue. | **Free**, start with keep-alive job; revisit Pro later |
| Q5 | In a follow-up meeting, show open actions of **that meeting series only**, or **all open project actions**? | Default proposal: series only, with a toggle "show all project actions". | Proposed default accepted |
| Q6 | Can action owners be people outside the team (e.g. contractor contacts without login)? | Proposal: yes, team members do not need a login. Only members with a login can edit. | Proposed default accepted |
| Q7 | Minutes output: printable/PDF view needed? Distribution by email? | Proposal: print-friendly view (browser → PDF) in Phase 9. Email distribution later. | Proposed default accepted |
| Q8 | Users and logins at the company? | RLS roles, plan, external view | Own staff only (±10–30); externals no login |
| Q9 | Microsoft 365? | Sign-in method | Yes: Entra ID sign-in from go-live |
| Q10 | Projects/clients from ERP? | Import vs manual | Manual first; CSV import later (Phase 11) |
| Q11 | Offline on site? | Offline sync is a large extra | Online only |
| Q12 | How do clients receive minutes? | Mail sending needs a server function | PDF + e-mail text first; sending later (Phase 11) |
| Q13 | Who sees what? | RLS design | Members per project; admins see all |
| Q14 | UI language? | Text in every screen | Dutch only |
| Q15 | Who owns the tool (Ward personally, licensed to the company, or the company)? | Repo/accounts/contracts; check with lawyer/accountant | **Open** – decide before go-live (Phase 10) |
| Q16 | Hosting budget? | Pausing, backups | Supabase Pro from go-live |
| Q17 | Risk register at the company? | Scope of Phase 7 | Optional per project |

---

## 3. Functional scope

### 3.1 Start screen
- Login (email magic link via Supabase Auth, sign-up disabled, users are invited).
- Project selector: shows only projects the user is a member of.
- Admin can create a new project.

### 3.2 Project environment
Left navigation inside a project:
1. **Dashboard**
2. **Meetings**
3. **Actions**
4. **Decisions**
5. **Risks**
6. **Team**
7. **Settings** (project admin only)

### 3.3 Team
- Team member: name, email, role (free text, e.g. "Project Manager", "Electrical Lead"), company, active yes/no.
- Optional link to a login account. Access level for linked users: `admin` or `editor`.

### 3.4 Meetings
- **Meeting series** = subject, e.g. "Weekly progress meeting", with a short code (e.g. `WPM`) and default attendees.
- **Meeting** = one occurrence in a series, with **follow-up number** (1, 2, 3 …), date, time, location/link, status `Draft` → `Issued`.
- **Attendees** per meeting with attendance: `Present`, `Excused`, `Absent`, `Distribution only`.
- **Minute items**, each with a type:
  - `Info` – minute only, no follow-up
  - `Action` – creates an action (owner, due date, priority)
  - `Decision` – recorded in the decision log
  - `Risk` – creates a linked entry in the risk register
- Item reference: `<series code>-<meeting no>-<item no>`, e.g. `WPM-03-02`. Stays fixed for life.

### 3.5 Follow-up logic (core feature)
When a new meeting is created in a series:
1. Follow-up number = previous number + 1. Attendees are copied from the previous meeting.
2. Section **"Review of open actions"** lists every action that is not `Done` or `Cancelled`.
3. Per action the user records an **update in this meeting**: comment, new status, new due date (optional).
   Each update is stored in `action_updates` with the `meeting_id`, so it is always clear **in which meeting and on which date** the action was updated or closed.
4. A decision about an earlier action is entered as a `Decision` minute item that references the action (`related_action_id`).
5. When an action is closed, `closed_in_meeting_id` and `closed_on` are stored.
6. Every action has a **timeline**: raised in WPM-03, updated in WPM-04, re-planned in WPM-05, closed in WPM-06.
7. Issued minutes are frozen as they were: the minutes of meeting N show the status of each action **as recorded in meeting N** (taken from `action_updates`), not today's status.

Actions can also be updated outside a meeting (e.g. owner marks done). Those updates have `meeting_id = null` and show as "updated outside meeting" in the next review.

### 3.6 Risks
- Register fields: reference (`R-001`), title, description, cause, consequence, probability (1–5), impact (1–5), score (P×I), owner, mitigation, due date, status (`Open`, `Mitigating`, `Closed`, `Occurred`).
- Created directly in the register, or from a `Risk` minute item (linked both ways).
- Risk updates follow the same pattern as actions (`risk_updates`, with optional `meeting_id`).

### 3.7 Dashboard
- **Actions:** open / overdue / due in next 7 days / closed last 30 days; overdue list per owner; filter by owner, series, priority.
- **Risks:** 5×5 heat map, top 5 by score, count per status.
- **Meetings:** last and next meeting per series, number of open actions per series, draft minutes not yet issued.
- **Decisions:** latest 10 decisions.

### 3.8 Company use: three meeting kinds
| Project kind | Example | Members | Typical series |
|---|---|---|---|
| `job` | "2027-014 Renovatie school X" | own staff, client, architect, subcontractors | Werfvergadering, Projectoverleg intern, Start-, Opleveringsvergadering |
| `team` | "Interne werking", "Directie" | own staff (Directie: management only) | Teammeeting, Directieoverleg |
| `client` | "Klant: Bouwbedrijf Y" | account manager, CEO, client contacts | Klantoverleg |

- **Clients** (company-wide): a client page shows its client project and all its `job` projects.
- **Contacts** (company-wide address book): a person is entered once and linked to project memberships (`project_members.contact_id`).
- **Company roles** on `profiles`: `admin` and `staff` (see §1). Externals never log in.
- **"Mijn acties"** and the **CEO dashboard** read across all projects the user can see.

### 3.9 Agenda topics and action rules (from PSA-MoM practice)
- Each series has **numbered agenda topics** copied from its meeting type; numbers are stable (rename never breaks data, removing = deactivating). Every minute item has a `topic_no`.
- Minutes editor per topic with **"Vorige keer"** (items of the previous meeting in the series for that topic), a **preparation page**, keyboard shortcuts and paste-and-split from OneNote.
- **Enforced in the DB:** closing an action (`done`/`cancelled`) requires a comment (closing action or decision); changing an existing due date requires a comment (reason).
- **Issue** requires at least one attendee present and every action with an owner and a due date.
- **Output:** print/PDF, e-mail text; tablet layout for site meetings; photos/attachments per minute item (Supabase Storage, project RLS).

### 3.10 Meeting types (confirmed 2026-12-15)
| Type | Code | Kind | Topics |
|---|---|---|---|
| Werfvergadering | WV | job | 1. Veiligheid & werforganisatie · 2. Planning · 3. Leveringen & materiaal · 4. Uitvoering & technische punten · 5. Meerwerken & wijzigingen · 6. Keuring & oplevering (AREI) · 7. Varia |
| Projectoverleg intern | PI | job | 1. Veiligheid · 2. Planning & bezetting · 3. Aankoop & materiaal · 4. Technische punten · 5. Budget & marge · 6. Meerwerken & facturatie · 7. Risico's · 8. Varia |
| Startvergadering | SV | job | 1. Scope & contract · 2. Planning & mijlpalen · 3. Veiligheid & werforganisatie · 4. Contactpersonen & communicatie · 5. Documenten & plannen · 6. Varia |
| Opleveringsvergadering | OV | job | 1. Rondgang & opmerkingen · 2. Keuringsverslag (AREI) · 3. Documenten (as-built, schema's, handleidingen) · 4. Openstaande punten & termijnen · 5. Varia |
| Teammeeting | TM | team | 1. Veiligheid · 2. Mededelingen · 3. Planning & werkverdeling · 4. Personeel (verlof, afwezigheden, aanwervingen) · 5. Voertuigen & gereedschap · 6. Opleiding & attesten (BA4/BA5, VCA) · 7. Varia |
| Directieoverleg | DO | team | 1. Veiligheid & incidenten · 2. Cijfers (omzet, marge, orderboek) · 3. Projecten & offertes · 4. Personeel · 5. Investeringen · 6. Varia |
| Klantoverleg | KO | client | 1. Lopende projecten · 2. Planning komende maanden · 3. Nieuwe aanvragen & offertes · 4. Onderhoudscontracten & periodieke keuringen · 5. Facturatie & betalingen · 6. Service & klachten · 7. Varia |

Directieoverleg lives in its own `team` project ("Directie") with management-only members. The topic "Risico's" always exists; the risk register and Risk item type only appear where `risks_enabled`.

---

## 4. Data model (Supabase / Postgres)

```
projects            id, code, name, description, status, created_at
profiles            id (= auth.users.id), full_name, email
project_members     id, project_id, profile_id (nullable), name, email, role, company,
                    access_level (admin|editor|null), is_active
meeting_series      id, project_id, code, subject, default_location, is_active
series_default_attendees   series_id, member_id
meetings            id, project_id, series_id, number, meeting_date, start_time, end_time,
                    location, status (draft|issued), issued_at, issued_by
meeting_attendees   meeting_id, member_id, attendance (present|excused|absent|distribution)
minute_items        id, project_id, meeting_id, item_no, ref, type (info|action|decision|risk),
                    title, body, related_action_id (nullable), created_by, created_at
actions             id, project_id, origin_item_id → minute_items, ref, title, owner_member_id,
                    due_date, priority (high|medium|low), status (open|in_progress|done|cancelled),
                    closed_in_meeting_id (nullable), closed_on (nullable)
action_updates      id, action_id, meeting_id (nullable), comment, status_before, status_after,
                    due_before, due_after, created_by, created_at
risks               id, project_id, ref, title, description, cause, consequence,
                    probability, impact, score (generated), owner_member_id, mitigation,
                    due_date, status, origin_item_id (nullable)
risk_updates        id, risk_id, meeting_id (nullable), comment, status_before, status_after,
                    probability_after, impact_after, created_by, created_at
```

**Added for company use (migrations 006–007):**
```
profiles            + company_role (admin|staff|null)
clients             id, name, vat_number, address, is_active, created_at
contacts            id, full_name, company, client_id (nullable), function, email, phone, is_active
projects            + kind (job|team|client), client_id (nullable), risks_enabled (bool)
project_members     + contact_id (nullable) → contacts
meeting_types       id, code, name, project_kind, is_active
meeting_type_topics meeting_type_id, topic_no, name, sort, is_active
meeting_series      + meeting_type_id (nullable)
series_topics       series_id, topic_no, name, sort, is_active
minute_items        + topic_no
```

Decisions are `minute_items` with `type = 'decision'`, so there is no separate table. The decision log is a view.

**Views:** `v_open_actions`, `v_action_timeline`, `v_decision_log`, `v_dashboard_counts`.

**Security (RLS):** a user can only read/write rows where `project_id` belongs to a project in which they are a member with an `access_level`. Only `admin` can manage team, series and settings. Issued meetings are read-only, except for admins who can re-open them (logged).

All schema changes are SQL migration files in the repo (`supabase/migrations/`), so the database can be rebuilt from scratch.

---

## 5. Repository structure

```
pm-tool/
├── .github/workflows/
│   ├── deploy.yml          build + deploy to GitHub Pages (on push to main)
│   ├── keepalive.yml       daily database query so the free-tier project doesn't pause
│   └── backup.yml          nightly pg_dump (schedule paused, see Phase 10)
├── supabase/
│   ├── migrations/         001–008, numbered SQL files (the only way to change the schema)
│   ├── seed.sql            demo project for testing
│   └── tests/              run.sh = throwaway Postgres + all migrations + test_*.sql (§9)
├── tests/ui/               optional Chromium UI tests against a local Postgres (§9)
├── src/
│   ├── lib/                supabase client, Auth/Company/Project contexts, labels, meetings, pasteSplit
│   ├── components/         AdminNav, ComingSoon
│   └── pages/              Login, ProjectSelect, ProjectShell, Team, ProjectSettings,
│                           Clients, Contacts, Users, MeetingTypes, Meetings, MeetingPage
├── BUILD_PLAN.md
└── README.md
```

## 6. Build phases

Status values: `To Do`, `In Progress`, `Done`.

### Phase 0 – Planning
- [x] Requirements captured
- [x] Stack decided (GitHub Pages + Supabase)
- [x] Open questions Q1–Q7 answered

### Phase 1 – Setup
- [x] Create GitHub repo (Q1/Q2) — `github.com/MEW007/pm-tool`, public, local commits pushed
- [x] Create Supabase project, EU region — `lnnitcjuhzxcjdqfxhpy.supabase.co`, anon key confirmed working (`/auth/v1/settings` → 200)
- [ ] Configure Auth: magic link, sign-up disabled, redirect URL = GitHub Pages URL — deferred to Phase 3 (needs the login page to exist first); sign-up left enabled until then
- [x] Scaffold Vite + React + TypeScript
- [x] GitHub Actions workflows written (`deploy.yml`, `keepalive.yml`, `backup.yml`) — `keepalive.yml` fixed to hit `/auth/v1/settings` (the `/rest/v1/` root now requires the service_role key on current Supabase gateways, confirmed by testing)
- [x] "Hello world" live online and able to read from Supabase — confirmed green, page shows "✅ connected"

### Phase 2 – Database
Written as 4 migration files instead of the original 3 (triggers need the tables
to exist and RLS's helper functions are easiest to read next to the policies
that use them, so they got their own file rather than being folded into 001/003):
- [x] `001_tables.sql` — tables + constraints
- [x] `002_functions_triggers.sql` — refs (`WPM-03-02`, `R-001`), follow-up numbering, auto-create action/risk from minute item, close fields, `auth.users` → `profiles` sync
- [x] `003_rls.sql` — RLS policies + helper functions (`is_project_member/editor/admin`)
- [x] `004_views.sql` — `v_open_actions`, `v_action_timeline`, `v_decision_log`, `v_dashboard_counts`. All 4 declared `with (security_invoker = true)` — see `005` below for why this is load-bearing, not cosmetic.
- [x] `005_views_security_invoker.sql` — patches the 4 views already live on the project (see progress log: this fixes a confirmed live data leak)
- [x] `seed.sql` — demo project, 3 members, a series, 2 meetings, 3 minute items (exercises the triggers)
- [x] Verified against a real local Postgres 16 (installed via `brew install postgresql@16`, left installed for future migration testing — not part of the app, just a dev tool). Stubbed `auth.users`/`auth.uid()` and the `anon`/`authenticated` roles to approximate what Supabase provides, then ran all migrations + seed and checked the results by hand (see progress log for what was tested and the bugs this caught).
- [x] Applied `001`–`005` + seed to the live Supabase project (Ward, via SQL Editor)
- [x] Confirmed live via curl with the anon key: all 4 views now correctly return nothing to an unauthenticated request. **Phase 2 complete.**
- [ ] Test RLS with two users in two projects on the **live** project — the local test covered the policy logic and the view-security fix, but worth a real sanity check with real magic-link logins once Phase 3's login page exists

### Phase 3 – Login and project selection
- [x] Login page (magic link) — `src/pages/Login.tsx`
- [x] Project selector — `src/pages/ProjectSelect.tsx`, lists projects via plain `select * from projects` (RLS does the member-filtering, no explicit WHERE needed)
- [x] Project shell with navigation — `src/pages/ProjectShell.tsx`, left nav per §3.2 (Settings link hidden unless `is_project_admin`); Meetings/Actions/Decisions/Risks/Team/Settings are `ComingSoon` placeholders until their own phase
- [x] Create project (admin) — in `ProjectSelect.tsx`: inserts the project, then bootstraps the creator as its first `admin` member (relies on the `project_has_no_members` RLS fix from Phase 2)
- [x] Switched router from the planned default to `HashRouter`, and Supabase client to `flowType: 'pkce'` — see progress log, this is load-bearing for GitHub Pages + magic-link auth working together, not a style choice
- [x] Magic-link login tested live and working, after setting the Supabase Site URL/Redirect URLs (was still the `localhost:3000` default) — see progress log
- [x] Fixed "create project" (`new row violates row-level security policy for table "projects"`) — see progress log for the full root-cause story. Fix: `ProjectSelect.tsx` now generates the project's `id` client-side (`crypto.randomUUID()`) and inserts without `.select()`, instead of reading the id back via `RETURNING`.
- [x] Confirmed live by Ward: login, create project, and the project shell all work end-to-end. **Phase 3 complete.**
- [ ] Still open, not blocking further phases: drop the leftover `rls_test` diagnostic table (`drop table if exists rls_test;`); the two-user/two-project RLS sanity check; the sign-up-disable decision for `project_members` rows with no linked login yet (§3.3) — see §8

### Phase 4 – Team
- [x] Team list, add/edit/deactivate member — `src/pages/Team.tsx`. Admin-only (gated both in the UI via `isAdmin` and independently by RLS). "Deactivate" is the existing `is_active` toggle in the edit form, no separate delete button (matches the schema's soft-disable design).
- [x] Invite member as user (link login + access level) — no Admin API/service-role key available client-side, so this is self-serve: the person signs in once via the normal Login page (creating their `profiles` row automatically), then an admin uses "Link login" on their team row, matching by email against `profiles`, and sets `access_level`.
- [x] Tested live by Ward (2026-12-16): add/edit/deactivate members, magic-link logins with two accounts, "Link login"; picking a member from the address book confirmed in the 4b live check

### Phase 4b – Company basis (§3.8)
- [x] Migration `006_company_basis.sql`: `profiles.company_role`, `clients`, `contacts`, `projects.kind/client_id/risks_enabled`, `project_members.contact_id`, `is_company_admin()/is_company_staff()`, `is_project_member()` widened so company admins can **read** every project (editing stays project-bound), guard trigger so nobody can raise their own role, project creation limited to staff. Existing dev users: project admins → company admin, others → staff; existing projects keep `risks_enabled = true`
- [x] Local test harness `supabase/tests/run.sh` (throwaway Postgres 16/17 + auth stub, all migrations + seed + `test_*.sql`) and `test_006_company.sql`: anon, logged-in without role, staff, company admin; existing project RLS and views unchanged. Verified the suite fails when the role guard is broken on purpose
- [x] Admin screens (Dutch): **Klanten** (`/clients`, admin edits, staff reads), **Contacten** (`/contacts`, address book with search; staff add, admin or creator edits), **Gebruikers** (`/users`, admin assigns Medewerker/Beheerder; own role locked against self-lockout), **Instellingen** per project (code, name, kind, client, risk register switch; Risks menu item only when switched on), project list grouped by kind with kind/client on "Nieuw project", Team "Kies uit adresboek" (stores `contact_id`). `CompanyContext` loads the user's company role; `dutchError()` turns RLS/check errors into Dutch messages
- [x] UI tested in Chromium against the real migrations: local Postgres 16 + a small PostgREST stand-in (supabase-js calls → SQL as role `authenticated` with the user's id, so RLS applies) + `vite` dev server, as a user without role, a company admin and staff — 27 checks, no console errors. Not yet tested against the live Supabase project
- [x] Applied live by Ward (2026-12-16): `select email, company_role from profiles` → main account `admin`, other accounts `staff`, as designed
- [x] Merged to `main` and deployed (`c4000cf`)
- [x] Live check of the new screens by Ward (2026-12-16): all working
- [x] Contacten: Firma and Klant merged into one **Firma** field (Ward's request). Typing or picking a client name links the contact to that client (`client_id`, "klant" label); any other name stays free text. No DB change

### Phase 4c – Meeting types and topics (§3.9, §3.10)
- [x] Migration `007_meeting_types_topics.sql`: `meeting_types`, `meeting_type_topics`, `series_topics`, `meeting_series.meeting_type_id`, `minute_items.topic_no`, seed of the 7 confirmed types (§3.10). Triggers: next free topic number when none given, topic numbers can never change, a series created from a type copies the type's **active** topics (later template changes don't touch existing series), a minute item's `topic_no` must exist in its meeting's series. RLS: templates read by staff, maintained by company admins; series topics read by project members, maintained by project admins; no delete policies (deactivate instead)
- [x] `test_007_meeting_types.sql` (seed counts, stable numbers, copy on series creation, topic check on minute items, visibility per role); verified it fails when the copy rule is broken on purpose
- [x] **Vergadertypes** screen (`/meeting-types`, Dutch): staff read, admins rename types and topics, deactivate/reactivate, add topics (next number) and add new types with an initial topic list. UI test extended (41 checks, no console errors)
- [x] `007` applied live by Ward (2026-12-16); verified: 7 types, 46 topics, `minute_items.topic_no`, 6 triggers, 9 policies (a second run correctly stopped at "relation already exists")
- [x] Merged to `main` and deployed
- [x] Live check of Vergadertypes by Ward (2026-12-16): "test was perfect"

### Phase 5 – Meetings and minutes
- [x] Migration `008_minutes_editor_rules.sql`: item title edits sync to the linked action/risk; changing an item's type creates/removes its action/risk (refused once there is follow-up); risk items only where `risks_enabled`; editors may delete items of draft meetings (risks now cascade like actions; items with follow-up can't be deleted); issuing requires ≥1 attendee present and owner + due date on every action of the meeting, `issued_at`/`issued_by` stamped by the DB (cleared on reopen). Tested in `test_008_minutes_editor.sql` (verified to fail when a guard is removed)
- [x] Meeting series management (`Vergaderingen` page): series per project with their meetings and status; project admins create a series from a meeting type (filtered on the project kind; code and subject prefilled, unique code suggested), with a fixed location and default attendees
- [x] Create meeting (date, time, location prefilled from the series); number and attendees filled in by the existing triggers (attendees copied from the previous meeting and reset to Aanwezig, or the series defaults for the first meeting)
- [x] Attendance editor (Aanwezig / Verontschuldigd / Afwezig / Enkel verdeling; add from team, remove)
- [x] **Preparation page**: project and client, attendees, open actions (this series, toggle: whole project; overdue in red), previous meeting's minutes per topic
- [x] Minutes editor **per agenda topic** with "Vorige keer"; item types Info / Actie / Beslissing / Risico (Risico only if `risks_enabled`); Actie shows owner, deadline, priority; optional explanation per item; keyboard: Enter = next/new item, Ctrl+1 Actie, Ctrl+2 Beslissing, Ctrl+3 Info, Ctrl+4 Risico; paste-and-split from OneNote (`src/lib/pasteSplit.ts`, preview with topic choice per block); series without topics (older WPM) show one "Notulen" list
- [x] Issue minutes (lock) with the DB validation shown in Dutch; project admins can put issued minutes back to Concept
- [x] UI test (local Postgres + PostgREST stand-in, Chromium): 37 checks for phase 5, stable over 3 fresh runs; earlier 41 checks still pass. Found and fixed: "← Vergaderingen" went to the dashboard (relative link), status message shown before the page reloaded
- Note: an item number freed by deleting an item in a **draft** meeting is reused by the next item (numbering continues from the highest existing item). Issued minutes can't change, so published references never change.
- [x] `008` applied live by Ward (2026-12-16, "Success. No rows returned"); merged to `main` (`b7850f0`), first deploy through the test gate: tests → build → deploy all green
- [x] Live test by Ward with a practice meeting (2026-12-17): done, no issues reported

### Phase 6 – Action follow-up
The core rule of §3.5, built on the meeting page of Phase 5 and the existing `action_updates` table + `action_updates_apply()` trigger.
- [x] Migration `009`: DB rules on `action_updates` — `status_before`/`due_before` filled from the action by a trigger (not trusted from the client); closing (`done`/`cancelled`) requires a comment (closing action or decision); a changed existing due date requires a comment (reason); updates on a closed action only to reopen it (also with a comment). Also: status and close fields of an action change only through an update; the due date of an action from issued minutes only through an update; a decision only refers to an action of the same project; **the owner of an action may record follow-up on it outside a meeting, also without editor rights** (for Mijn acties). Tests in `test_009_action_followup.sql`
- [x] Meeting page: section **"Opvolging open acties"** — the open actions of this series (toggle: whole project), plus the actions already updated in this meeting. Per action: comment, new status, new deadline (reason required), close (closing comment required). Each update is stored with this `meeting_id`; overdue in red
- [x] **Decision on an existing action**: a Beslissing item can reference an action (`related_action_id`); optionally close the action with that decision as closing comment
- [x] Issued minutes show each action's status **as recorded in that meeting** (from `action_updates` / `v_action_timeline`), never today's status (today's status is shown next to it as "(nu: …)" when it differs)
- [x] Project page **Acties**: list with filters (owner, status incl. *Te laat*, series; a period filter was left out for now) and search; per action its **timeline** (raised in WV-03, updated in WV-04, closed in WV-06); updates outside a meeting (`meeting_id` null) shown as "buiten vergadering"
- [x] **Mijn acties** across all projects (actions whose owner is a `project_members` row linked to the logged-in profile), linked from the top navigation; earliest deadline first, so overdue actions come first; grouped per project
- [x] UI tests extended (`tests/ui/test-actions.cjs`, 35 checks)
- [x] Apply `009` live (Ward), merge to `main`, live test (Ward)

### Phase 7 – Risks and decisions
- [x] Migration `010_risks_decisions.sql`: editors add risks directly in the register (ref `R-001` by the database, refused where the register is off); risk follow-up with the same rules as actions (closing/reopening need a comment, meeting must be draft and of the same project, owner may report outside a meeting); a risk's status only changes through follow-up; view `v_risk_timeline`; `v_decision_log` gains `meeting_id`, `meeting_status`, `series_subject`. Tests in `test_010_risks.sql` (verified to fail when a rule is removed)
- [x] Risk register only for projects with `risks_enabled` (page says so when off; menu item hidden)
- [x] Risk register page **Risico's**: add, assess (kans × impact, owner, cause, consequence, measure, deadline), score badge (1–4 laag, 5–9 midden, 10–14 hoog, 15–25 zeer hoog), sorted by score, filters (status, owner, search), details, follow-up outside a meeting, timeline. Probability/impact/owner stay directly editable (assessment); status only via follow-up; the title of a risk from the minutes is changed in the minutes
- [x] Risk from minute item, linked both ways: a Risico item shows its register entry (ref, score, status) with a link to the register; the register shows the meeting it came from ("Register" when added there)
- [x] Risk updates linked to meetings: section **"Opvolging risico's"** on the meeting page (open risks, highest score first; read-only once issued)
- [x] Decision log page **Beslissingen**: newest first, filter per series, search, link to the meeting, "notulen in concept" marker, linked action with its status
- [x] UI test `tests/ui/test-risks.cjs` (31 checks)
- [x] Apply `010` live (Ward), merge to `main` (`5230fd1`), deployed
- [x] Live-test finding (Ward, 2026-12-27): **Maatregel** in its own column of the register instead of a line under the title — fixed
- [x] Live test re-check (Ward, 2026-12-28) — **Phase 7 complete**

### Phase 8 – Visual design
One design pass across all pages, after the functionality of Phases 4–7 was settled.
- [x] Design system in `src/index.css` (no UI library): colour, spacing, radius and type tokens as CSS variables (`--primary` restyles the app in a house colour); base styles for buttons (the `type="submit"` button of a form is the primary one), fields, tables, details; building blocks `.card`, `.panel`, `.toolbar`, `.badge`, `.error` / `.notice` / `.warning`, `.table-wrap`, `.row-actions`; the Vite starter stylesheet (centred text, huge `h1`) is gone
- [x] Shared layout: `AppLayout` header on every page after login (menu Projecten · Mijn acties · Klanten · Contacten · Vergadertypes · Gebruikers, the user's name → Mijn profiel, Afmelden) replaces the per-page `AdminNav` and the floating "Sign out"; project sidebar with the active item highlighted; a project now opens on **Vergaderingen** (Dashboard is still a placeholder)
- [x] Consistent typography (system font stack, 15 px base, defined heading scale)
- [x] **Dutch UI** everywhere: login, project menu, Team page (columns, rechten Lezer / Bewerker / Projectbeheerder, forms), placeholders, loading texts; `index.html` `lang="nl"`, title "PM Tool"
- [x] **Responsive / tablet**: up to 900 px the project menu becomes tabs and the header menu moves to its own scrolling row; wide tables scroll inside their frame; row buttons wrap; fields in a row shrink; bigger touch targets on a phone; print hides the menus. Checked on 1280 px, a tablet (820 px) and a phone (390 px): no page scrolls sideways
- [x] **User names** (Ward, 2026-12-27): migration `011_profile_names.sql` adds `set_profile_name()` (own name, or any name for a company admin; optionally copied to that person's project team rows). **Mijn profiel** page; a reminder under the header while the name is empty; the header shows the name; **Gebruikers**: admin fills in or corrects names; **Team → Login koppelen** now picks a colleague by name (the login with the same e-mail is suggested) instead of typing an e-mail; "Jouw naam" on a new project is prefilled. Tests in `test_011_profile_names.sql`
- [x] UI test `tests/ui/test-design.cjs` (27 checks: names, Dutch labels, tablet and phone widths); the test shim now supports `rpc` calls
- [ ] Apply `011` live (Ward), merge to `main`, live test (Ward)
- [ ] **Phase 8b – Photos / attachments** per minute item (Supabase Storage with project RLS), for site meetings on a tablet — split off from this pass because it needs its own storage bucket, policies and tests

### Phase 9 – Dashboard and output
- [ ] **CEO dashboard** across projects: open/overdue per person, project and client; meetings without issued minutes
- [ ] **Client page**: client project + all its job projects
- [ ] "Copy as e-mail text" for issued minutes
- [ ] Dashboard: actions, risks (heat map), meetings, decisions
- [ ] Print-friendly minutes view (PDF via browser)
- [ ] Export actions/risks to CSV/Excel

### Phase 10 – Hardening
- [x] Keep-alive job (free tier): daily database query since 2026-12-15 (`76d4e0f`), after the project had paused once
- [ ] Nightly backup job — `backup.yml` exists but its schedule is **paused** (commented out) because it was failing every night with no `SUPABASE_DB_URL` secret configured, emailing Ward. To finish: add that secret (Supabase Settings → Database → Connection string → the URI one, as a GitHub repo **secret**, not variable), then uncomment the `schedule:` block in `.github/workflows/backup.yml`.
- [ ] Audit: created_by / updated_by on all tables
- [ ] Test with real project data (after Q3)
- [ ] Short user guide in README (Dutch)

### Phase 10b – Company go-live (after 04/01/2027)
- [ ] Ownership settled (Q15)
- [ ] Private repo (own organisation or company), created from `main` without the `claude/psa-mom` branch
- [ ] Hosting from a private repo (Cloudflare Pages or Netlify; GitHub Pages needs a paid plan for private repos)
- [ ] Supabase **Pro** project under a company account, EU; migrations applied; backups verified
- [ ] Microsoft 365 (Entra ID) sign-in for staff; sign-up disabled
- [ ] GDPR basics: Supabase DPA, privacy notice, retention period
- [ ] Domain (e.g. `notulen.<bedrijf>.be`), staff invited

### Phase 11 – Later
- [ ] Send issued minutes by e-mail from the tool (Edge Function + mail service)
- [ ] Word template in the company house style
- [ ] CSV import of projects and clients from the ERP/planning software
- [ ] Outlook calendar link
- [ ] **Risk score before and after the measure** (Ward, 2026-12-27, consider at the end): the register shows the gross risk (probability × impact before the measure) next to the residual risk (after the measure). Needs `residual_probability` / `residual_impact` on `risks` (and on `risk_updates` for follow-up), both scores in the register and the heat map of Phase 9

---

## 7. Progress log

| Date | Phase | Update |
|------|-------|--------|
| 2026-10-06 | 0 | Requirements and stack decided, build plan created, `.instructions.md` rewritten for the tool |
| 2026-10-06 | 0 | Open questions Q1–Q7 answered: new public repo `pm-tool`, Supabase free tier, Vite+React+TS confirmed, Q3 N/A (private Delaport tool, not a client/employer project) |
| 2026-10-06 | 1 | Local scaffold done in this folder: `git init` (own repo, separate from VSStudio), Vite+React+TS, `@supabase/supabase-js` client (`src/lib/supabase.ts`, reads `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`), minimal Hello World page with a Supabase connection check, `.github/workflows/deploy.yml` + `keepalive.yml` + `backup.yml`. `npm run build` passes. First commit made locally. No `gh`/`supabase` CLI available in this environment — GitHub repo creation and Supabase project creation need to be done by Ward. |
| 2026-10-07 | 1 | Ward created `github.com/MEW007/pm-tool` (public) and a Supabase project (`lnnitcjuhzxcjdqfxhpy.supabase.co`, EU). Pushed local commits to the new remote. Added `.env.local` for local dev (gitignored). Verified the anon key against the live project via curl (`/auth/v1/settings` → 200). Found `/rest/v1/` root now needs the service_role key on current Supabase gateways, not anon — fixed `keepalive.yml` to ping `/auth/v1/settings` instead. |
| 2026-10-07 | 1 | Ward enabled GitHub Pages and added the repo variables. Deploy workflow went green, Hello World confirmed "✅ connected". **Phase 1 complete.** |
| 2026-10-07 | 2 | Wrote `001_tables.sql`, `002_functions_triggers.sql`, `003_rls.sql`, `004_views.sql`, `seed.sql`. Installed Postgres 16 locally (`brew install postgresql@16`) to test before touching the live project: stubbed `auth.users`/`auth.uid()`/`anon`/`authenticated` to approximate Supabase, ran all 4 migrations + seed, then checked results by hand. Caught and fixed 2 real bugs this way: (1) `meeting_attendees`'s combined `for all` RLS policy only had the "issued meeting" gate in `USING`, which Postgres doesn't consult for INSERT — fixed by repeating the gate in `WITH CHECK` too. (2) the `project_members` bootstrap-insert policy ("first member of a new project can self-admin") used a raw `NOT EXISTS` subquery against `project_members`, which is itself RLS-protected — a non-member would see zero rows regardless of whether the project already had members, so **anyone could have added themselves as admin to any existing project**. Fixed with a dedicated `SECURITY DEFINER` helper (`project_has_no_members`) that bypasses RLS for that specific check. Re-tested after each fix: confirmed an outsider is denied joining the existing demo project but can bootstrap a brand new one; confirmed editors are blocked from editing an issued meeting while admins can override; confirmed admin-only series-management and delete policies hold; confirmed the `auth.users` → `profiles` sync trigger, meeting auto-numbering, attendee copy-forward, ref generation (`WPM-01-02`, `R-001`), and the action/risk auto-creation from minute items all produce correct data. |
| 2026-10-08 | 2 | Ward applied `001`–`004` + `seed.sql` to the live project via the SQL Editor (a confusing first pass where 001 needed re-running, then 004 briefly errored "already exists" because an earlier attempt had already succeeded — resolved by a diagnostic query confirming 16 tables/views, 11 functions, 33 policies, all matching expectations exactly). As a live sanity check, queried the project with the anon key via curl and found a real, **live, unauthenticated data leak**: `v_dashboard_counts`, `v_open_actions` and `v_action_timeline` returned real seed data to a request with no login at all (`v_decision_log` only looked safe because it had no rows yet — same bug). Root cause: a Postgres view runs with its **owner's** privileges by default, not the querying user's, so a view created by a privileged migration role silently bypasses RLS on its underlying tables unless declared `security_invoker`. Fixed `004_views.sql` for future from-scratch rebuilds and wrote `005_views_security_invoker.sql` to patch the views that already exist live. Re-ran the full local test (fresh cluster, stub, 001→004, grants, seed) to confirm: anon now gets 0 rows from all 4 views, while a real member (`set app.uid` to a linked profile) still sees their project's data correctly through them. |
| 2026-10-08 | 2 | Ward applied `005` to the live project. Re-verified live via curl with the anon key: all 4 views now correctly return `[]` to an unauthenticated request. **Phase 2 complete.** |
| 2026-10-09 | 3 | Built `Login.tsx` (magic link via `signInWithOtp`), `AuthContext.tsx` (session tracking), `ProjectSelect.tsx` (list + create project), `ProjectContext.tsx` + `ProjectShell.tsx` (per-project nav, admin-gated Settings link), and `ComingSoon.tsx` placeholders for the nav items that belong to later phases. Wired up in `App.tsx` with `react-router-dom`. `npm run build` passes. Caught two real issues through reasoning about the deployment target rather than just compiling: (1) the plan's default `BrowserRouter` would 404 on refresh/deep-link on GitHub Pages, which has no server-side rewrite to `index.html` — switched to `HashRouter`. (2) `HashRouter` and Supabase's default implicit-flow magic link both use the URL **hash fragment**, which would collide (React Router would try to route to the literal token string) — switched the Supabase client to `flowType: 'pkce'`, which delivers the token as a `?code=` query param instead, sidestepping the conflict entirely. No real browser-automation tool was available in this environment (`WebFetch` explicitly doesn't support `localhost`), so verification was: `tsc -b` + `vite build` clean, dev server serves all routes/assets with no console errors in the log, and the redirect/routing logic was checked by reading the code rather than clicking through it. **The actual magic-link email round trip has not been tested against the live deploy.** |
| 2026-10-10/11 | 3 | Ward's magic link redirected to `localhost:3000` — the Supabase project's Site URL/Redirect URLs were still the default placeholder, never updated to the Pages URL, so Supabase ignored the app's `emailRedirectTo` and fell back to the default. Ward fixed it in Supabase Auth → URL Configuration. Login then worked. |
| 2026-10-11/13 | 3 | **Long debugging session**: "create project" failed with `new row violates row-level security policy for table "projects"`. Ruled out, in order, with live evidence each time: the RLS policy itself (confirmed via `pg_policies`: correct, permissive, `with_check=true`, role `authenticated`); table-level grants (confirmed `authenticated` has INSERT via `information_schema.table_privileges`); the client not really being authenticated (confirmed via the Network tab: a real `Bearer` JWT was sent, and Supabase's own `sb-jwt-*` response headers confirmed the gateway validated it with `role: authenticated`); the `authenticator`→`authenticated` role-switch permission (confirmed via `pg_auth_members`); and reproduced the exact failure directly in the SQL Editor via `set role authenticated; insert ...` (ruling out the API/network layer entirely) — even on a **brand-new, minimal test table** (`rls_test`) with nothing but a trivial `with check (true)` policy, on a completely fresh local Postgres 17.11 instance with zero Supabase involved. Isolated the actual trigger empirically: the failure only happens when the INSERT uses `RETURNING` (i.e. `.insert().select()` in supabase-js) — a plain `INSERT` with no `RETURNING` succeeds every time. **Root cause**: Postgres requires a row to also satisfy a `SELECT` RLS policy before it can be handed back via `RETURNING`, not just the `INSERT` policy's `WITH CHECK`. `projects_select` requires project membership (`is_project_member`), and a brand-new project has no `project_members` row yet — that gets inserted in a *second*, later call. So the create-project flow was asking Postgres to return a row the user wasn't yet "visible" enough to see, even though they were unconditionally allowed to insert it. This is genuine, correct (if easy to miss) Postgres RLS behavior, not a bug in Postgres, Supabase, or our RLS policies. **Fix**: `ProjectSelect.tsx` now generates the project's `id` client-side with `crypto.randomUUID()` and inserts without `.select()`, so there's no `RETURNING` to trip over; the id is already known so no read-back is needed. `project_members`'s insert was already written without `.select()`, so it was never affected. Left behind on the live project from this debugging: a throwaway `rls_test` table (no data, no policy worth keeping) — still needs dropping. |
| 2026-10-13 | 3 | Ward confirmed live: sign-in, create project, and the project shell all work end-to-end. **Phase 3 complete.** |
| 2026-10-13 | - | Ward noticed every page is extremely plain (no styling at all) and asked if that gets fixed. It was deliberate (functionality first, no dedicated styling step was in the plan) — added a new **Phase 8 – Visual design** between the old Phase 7 and 8, renumbering old 8→9 and 9→10, so there's one deliberate styling pass across everything built so far rather than restyling each phase's pages piecemeal. |
| 2026-10-13 | - | Ward was getting a nightly failure email from the `backup.yml` GitHub Action — it was scheduled from Phase 1 but needs a `SUPABASE_DB_URL` secret that was never set up (intentionally deferred to Phase 10). Paused the cron schedule (commented out, `workflow_dispatch` still works) rather than finishing the setup now, since backups aren't needed yet with only demo data in place. |
| 2026-10-14 | 4 | Built `Team.tsx`: member list, admin-gated add/edit (including the `is_active` toggle as the "deactivate", no separate delete), and "Link login" (search `profiles` by email, since there's no Admin API/service-role key available client-side to invite someone directly — the person has to sign in once themselves first). Wired into `App.tsx`, replacing the `ComingSoon` placeholder. Learned from the Phase 3 RETURNING incident, so every insert/update in this file deliberately skips `.select()` — verified by reading each call, not just assumed. `npm run build` clean, dev server serves the new page with no console errors. **Not yet tested live.** |

| 2026-12-15 | - | Ward leaves PSA on 04/01/2027 and becomes CEO of an electrical installation company. Assessed reuse: PSA-MoM (built for PSA, file/OneDrive-based, no tablet support) is used only as a functional reference; pm-tool is extended. Plan agreed: three project kinds (job/team/client), company-wide clients/contacts/roles, 7 meeting types with numbered topics, stricter action rules in the DB, Dutch UI, Microsoft 365 sign-in and Supabase Pro at go-live. Q8–Q17 answered (Q15 ownership open). New phases 4b, 4c, 10b, 11. |
| 2026-12-15 | 4b | Migration `006_company_basis.sql` + local DB test harness (`supabase/tests/run.sh`, verified to fail on a deliberately broken rule). Admin screens built (Klanten, Contacten, Gebruikers, project Instellingen, address-book picker in Team) and click-tested in Chromium against local Postgres via a PostgREST stand-in (27 checks as no-role user, company admin and staff). The existing pages keep the Vite starter styling (centred text) until Phase 8. **Needs Ward:** apply `006` live before this branch is merged to `main`, because the new screens read the new columns. |
| 2026-12-15 | 10 | Login failed with "Failed to fetch": the free-tier Supabase project had been **paused since late October** (hostname no longer resolved; the weekly keep-alive failed every week from 2026-10-26 with curl exit 6). Ward restored the project in the dashboard; a manual keep-alive run confirmed it reachable again. Keep-alive fixed and merged to `main` (`76d4e0f`): **daily**, and a real database query (`/rest/v1/projects?select=id&limit=1` with the anon key) instead of only the auth settings endpoint; verified with a manual run. Then hit Supabase's built-in **e-mail rate limit** (a few login mails per hour) — live tests postponed until it resets. At go-live Microsoft 365 sign-in removes the mail dependency; until then a custom SMTP server (Authentication → SMTP Settings) would raise the limit. |
| 2026-12-16 | 4b | Logins (magic link, two accounts) confirmed working by Ward. Magic links only work in the browser window where they were requested (PKCE) and expire after 1 hour. Migration `006` applied live (roles as designed). `claude/company-plan` merged to `main` and deployed. |
| 2026-12-16 | 4c | Migration `007` (meeting types, numbered agenda topics, series copies, topic check on minute items) + tests + Vergadertypes admin screen. Built and tested locally; waiting for Ward to apply `007` live before merging to `main`. |
| 2026-12-16 | 5 | Phase 5 built: migration `008` (minutes editor rules) + tests, Vergaderingen page (series from meeting types, meetings), meeting page with preparation, attendance, minutes per agenda topic ("Vorige keer", keyboard flow, paste-and-split), issue/reopen. UI-tested in Chromium against local Postgres (37 checks). Waiting for Ward to apply `008` live. |
| 2026-12-16 | - | Plan updated: status, Phase 4/4c live checks ticked, Phase 6 detailed (migration `009` rules, follow-up section on the meeting page, decisions on actions, status-as-of-meeting, Acties page with timeline, Mijn acties), Phase 8 findings, repository structure, new §8 and §9 (testing). UI tests moved from a temporary folder into `tests/ui/` with `run.sh` and README. |
| 2026-12-16 | 10 | GitHub Actions: `tests.yml` (database + Chromium UI tests on every branch push / PR); `deploy.yml` now deploys only after the tests pass (takes effect on `main` with the next merge). First run green in ~1 minute. |
| 2026-12-17 | 5 | Ward's live test of Phase 5 with a practice meeting: done, no issues reported. **Phase 5 complete.** |
| 2026-12-17 | 6 | Migration `009` (follow-up rules + owners may report on their own actions) with `test_009`. Meeting page: "Opvolging open acties" (series / whole project, follow-up per action stored with the meeting, timeline), decisions linked to an action and "Actie afsluiten met deze beslissing", status at issue in issued minutes. New pages **Acties** (filters, search, timeline, follow-up outside a meeting) and **Mijn acties**. UI test `test-actions.cjs` (35 checks); all database and UI tests pass. |
| 2026-12-27 | 6 | Migration `009` applied live, merged to `main`, deploy green; Ward's live test done, no issues reported. **Phase 6 complete.** |
| 2026-12-28 | 7 | Ward's re-check of the register: OK. **Phase 7 complete.** |
| 2026-12-28 | 8 | Design pass: `index.css` design system, `AppLayout` header, project sidebar/tabs, Dutch UI everywhere, responsive checks (laptop, tablet, phone), user names (migration `011`, Mijn profiel, Gebruikers, login picker). New UI test `test-design.cjs`; all database and UI tests pass. Photos/attachments split off as Phase 8b. |
| 2026-12-27 | 7 | Live: `010` applied by Ward, merged to `main`, deployed. Live test finding fixed: Maatregel in its own column. Improvement for later (Phase 11): risk score before and after the measure. |
| 2026-12-27 | 7 | Migration `010` (risk register rules, risk follow-up, `v_risk_timeline`, extended `v_decision_log`) with `test_010`. Pages **Risico's** and **Beslissingen**; meeting page: "Opvolging risico's" and the register entry under each Risico item. Menu items Beslissingen / Risico's in Dutch. UI test `test-risks.cjs` (30 checks); all database and UI tests pass. To-do added to Phase 8: user names instead of e-mail (Ward). |
---

## 8. Resume here (next session)

**Where things stand (2026-12-28):** everything up to Phase 7 is live on `main` (deploys run the tests first); Phase 8 is on `claude/company-plan`.

**Next steps, in order:**
1. **Phase 8 live**: Ward runs `supabase/migrations/011_profile_names.sql` once in the Supabase SQL editor (raw file contents), then merge `claude/company-plan` into `main`, then Ward's live test (fill in your name, check a colleague's name on Gebruikers, look at the app on a tablet/phone).
2. Then Phase 8b (photos per minute item) or Phase 9 (dashboard and output), Ward's choice.

**Still open, not blocking:**
- Supabase: `drop table if exists rls_test;` (Phase 3 leftover), unless already done.
- Supabase Auth: disable sign-up once all colleagues have an account (or at go-live with Microsoft 365, Phase 10b).
- Login-mail rate limit on the free tier: request one link at a time; password login or custom SMTP if it keeps bothering (not planned; Microsoft 365 sign-in at go-live removes it).
- Q15 (who owns the tool) before go-live.

**Working rules learned so far (keep doing this):**
- Every schema change = a numbered migration + a `supabase/tests/test_*.sql`; check the test fails when the rule is broken on purpose.
- Ward applies migrations in the SQL editor by pasting the **file contents** (raw GitHub link), once; then merge to `main`. Never merge screens that need a migration before it is live.
- No `.insert().select()` / `.update().select()` on rows the user can't see yet (RETURNING needs a SELECT policy): generate ids client-side.
- Check the **Tests** run on GitHub is green before merging (it runs both test sets); locally `tests/ui/run.sh` gives the same result. The UI tests caught two real bugs in Phase 5.
- Links inside nested routes: use `relative="path"` for "up one level".

## 9. Testing

- **Database:** `supabase/tests/run.sh` starts a throwaway Postgres (16/17), applies the auth stub, all migrations, the seed and a pre-006 fixture, then runs every `supabase/tests/test_*.sql` (assertions as anon, a user without role, staff, company admin, project admin/editor). Nothing touches Supabase.
- **UI (optional):** `tests/ui/run.sh` runs the app (vite) in Chromium against a local Postgres through a PostgREST stand-in, so RLS applies exactly as live. One-time setup in `tests/ui/README.md`. Current coverage: `test-company.cjs` (41 checks), `test-meetings.cjs` (37 checks).
- **Automatic (GitHub Actions, `.github/workflows/tests.yml`):** both test sets run on every push to a branch and on pull requests (≈1 minute, local Postgres in the runner, never the live project); screenshots are uploaded when the UI tests fail. `deploy.yml` calls the same tests first, so `main` is only deployed when they pass. First run 2026-12-16: all green.
- **Live:** Ward tests each phase on the deployed app after the migration is applied and the branch is merged.
