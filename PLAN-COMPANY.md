# PM Tool for the new company: extension plan (proposal)

**Status:** proposal, awaiting Ward's OK. Nothing here is built yet.
**Date:** 15/12/2026.
**Context:** From 04/01/2027 Ward is CEO of an electrical installation company. The tool must record three kinds of meetings:
- **team meetings**: internal, recurring;
- **project meetings**: site and project meetings with the client, the architect or engineering firm, and subcontractors;
- **client meetings**: account level, across projects.

**Starting point:** this repo (pm-tool), not PSA-MoM. PSA-MoM is used only as a functional reference (what worked in practice); no PSA-MoM code is copied. See §6.

Once approved, this proposal is merged into `BUILD_PLAN.md` (decisions, open questions, phases) and this file is removed.

---

## 1. What stays as it is

pm-tool's foundation fits and stays:
- **Stack:** React + TypeScript + Supabase (Postgres, EU region), with Row Level Security per project.
- **Data model:**
  - recurring meeting series with numbered meetings (`WPM-03`);
  - item types Info / Action / Decision / Risk, with fixed refs (`WPM-03-02`);
  - `action_updates` per meeting (the follow-up rule);
  - issued minutes that stay frozen;
  - team members without a login (client and subcontractor contacts can own actions);
  - the risk register.
- **Done phases:** 1–3 are done and live, phase 4 (Team) is built.
- **Hard-won fixes, kept as rules:** `security_invoker` views, no `RETURNING` on rows the user cannot yet see, and HashRouter + PKCE for magic links.

## 2. What changes

### 2.1 Three meeting kinds in a project-based model

The tool keeps the **project** as the unit of access, because RLS is built and tested on it. A project gets a *kind*:

| Kind | Example | Members | Typical series |
|---|---|---|---|
| `job` (werf/project) | "2027-014 Renovatie school X" | own staff, client, architect, subcontractors | Werfvergadering (WV), Projectoverleg intern (PI) |
| `team` | "Interne werking", "Team service" | own staff | Teammeeting (TM), Directieoverleg (DO) |
| `client` | "Klant: Bouwbedrijf Y" | account manager, CEO, client contacts | Klantoverleg (KO) |

A **client page** shows everything for one client: its client project and all its `job` projects. A **"Mijn acties"** page and a **CEO dashboard** read across all projects the user is a member of.

### 2.2 Company-wide data (new)

- **`clients`**: name, VAT number, address, active.
- **`contacts`**: a company-wide address book with name, company, function, e-mail, phone and active flag. Today `project_members` stores name, e-mail and company per project; it gets an optional `contact_id`, so the same person is entered once and reused across projects.
- **`company_roles`** on `profiles`, with three levels:
  - `admin`: CEO/office, manages users, clients and meeting types;
  - `staff`: sees the company-wide address book and clients;
  - none: an external user with a login, who only sees their own projects.

RLS on the company-wide tables: readable by `staff`/`admin`, writable by `admin`, except contacts, which `staff` can add.

### 2.3 Agenda topics per meeting type (from PSA-MoM)

- **`meeting_types`** (company-wide templates): name, code, project kind, default topics. Examples are in §4.
- **`series_topics`** (series_id, topic_no, name, sort, active): copied from the template when a series is created. Topics keep a **stable number**: renaming never breaks data, and removing one means deactivating it.
- **`minute_items.topic_no`**: every item belongs to a topic. This enables "Vorige keer" (last meeting's items for the same topic), structured minutes and per-topic filters.

### 2.4 Action rules made stricter (from PSA-MoM, enforced in the database)

- **Closing:** an action can only be closed with a closing comment or a reference to a decision (`action_updates.comment` required when `status_after` is `done`/`cancelled`).
- **Deadline changes:** moving an existing due date requires a reason (comment required when `due_after <> due_before`).
- **Reopening** stays possible and is logged like any other update.

These rules go into DB triggers, so the app and later imports cannot bypass them.

### 2.5 Output and on-site use

- **Mobile and tablet:** the meeting screens must work on a tablet on site. This is part of the design phase, not an afterthought.
- **Photos and attachments** per minute item, stored in Supabase Storage with the same RLS as the project.
- **Minutes output:**
  - print/PDF view;
  - "copy as e-mail text" (no server needed);
  - later, sending the minutes to the attendees and distribution list straight from the tool (Supabase Edge Function + a mail service);
  - later, a Word template in the company's house style.
- **UI language: Dutch** (code and database stay English). This reverses decision 2026-10-06 "UI language English"; see Q14.

## 3. Infrastructure for the company

| Item | Now (personal) | Proposal (company) |
|---|---|---|
| Repo | `MEW007/pm-tool`, public | new **private** repo in the company's GitHub organisation, created from `main` (without the `claude/psa-mom` branch) |
| Hosting | GitHub Pages | GitHub Pages needs a paid plan for private repos. Use **Cloudflare Pages** or **Netlify** (free tier, private repos OK) instead, or a GitHub Team plan |
| Database | personal Supabase project, free tier | new Supabase project under a **company** account, **Pro** plan (≈ USD 25/month: no pausing, daily backups), EU region |
| Domain | `*.github.io` | e.g. `notulen.<bedrijf>.be` |
| Privacy (GDPR) | demo data | client and contact data: sign Supabase's DPA, add a short privacy notice, decide on a retention period |

The personal Supabase project and repo stay as the development and test environment until the company environment is live.

## 4. Default meeting types (proposal, to confirm)

| Type | Kind | Topics |
|---|---|---|
| Werfvergadering | job | 1. Veiligheid & werforganisatie · 2. Planning · 3. Uitvoering & technische punten · 4. Meerwerken & wijzigingen · 5. Leveringen & materiaal · 6. Keuring & oplevering (AREI) · 7. Varia |
| Projectoverleg intern | job | 1. Veiligheid · 2. Planning & bezetting · 3. Budget, meerwerken & facturatie · 4. Technische punten · 5. Risico's · 6. Varia |
| Teammeeting | team | 1. Veiligheid · 2. Mededelingen · 3. Planning & werkverdeling · 4. Opleiding & attesten (BA4/BA5, VCA) · 5. Varia |
| Klantoverleg | client | 1. Lopende projecten · 2. Nieuwe aanvragen & offertes · 3. Facturatie & betalingen · 4. Service & klachten · 5. Varia |

## 5. Phases

The existing phases 5–10 stay, extended and reordered. Each phase ends with the build green and a live test by Ward.

| Phase | Content | Depends on |
|---|---|---|
| **4 (finish)** | Live test of Team; the cleanups from BUILD_PLAN §8 (drop `rls_test`, two-user RLS check, disable sign-up) | – |
| **4b – Company basis** | Migration `006`: `projects.kind` + `client_id`, `clients`, `contacts`, `project_members.contact_id`, company roles + RLS, with tests as a non-member, as `staff` and as an external user. Admin screens for clients and contacts | Q8, Q13 |
| **4c – Meeting types & topics** | Migration `007`: `meeting_types`, `series_topics`, `minute_items.topic_no`, seed of §4 | §4 confirmed |
| **5 – Meetings & minutes** | Series (from a meeting type), create meeting (number + attendees copied), attendance, **preparation page** (open actions, previous minutes, project data), minutes editor **per topic** with "Vorige keer", keyboard shortcuts (Enter = new item, Ctrl+1/2/3/4 = type), paste-and-split from OneNote, issue minutes | 4c |
| **6 – Action follow-up** | Review of open actions inside the meeting, updates per meeting, the DB rules of §2.4, action timeline, minutes N show status as of N, **Mijn acties** across projects | 5 |
| **7 – Risks & decisions** | As planned (register, risk from minute item, decision log) | 6 |
| **8 – Design & mobile** | Dutch UI, house style, **tablet layout for site meetings**, photos/attachments (Storage + RLS) | 5–7 |
| **9 – Dashboard & output** | **CEO dashboard** (open/overdue per person, project and client; meetings without issued minutes), client page, print/PDF, e-mail text, CSV export | 6 |
| **10 – Company go-live** | Company repo + hosting + Supabase Pro (§3), migrations applied, users invited, backups verified, short Dutch user guide | 9 |
| **11 – Later** | Sending minutes by e-mail (Edge Function), Word template, import of projects/clients from the ERP or planning software (CSV, as the PSA project list was), Outlook calendar link | as needed |

## 6. Reused from PSA-MoM (as ideas, rewritten for this stack)

- "Vorige keer" per topic, and the preparation page.
- Agenda topics with stable numbers.
- Closing requires a closing decision; a reason is required to move a deadline; full action history; overdue in red.
- Paste-and-split of OneNote notes into topics and item types.
- Concept/issued validation: at least one attendee present, and every action with an owner and a due date.
- MoM print layout, e-mail text, and a project dossier export.

Not reused, because the database and logins make them unnecessary: file storage, merge-on-save, lock files, OneDrive conflict copies, Power Automate.

## 7. Open questions

| # | Question | Why it matters | Proposed default |
|---|---|---|---|
| Q8 | How many users, and in which roles (office, project managers, site leaders, technicians)? Do externals (client, architect) need a login, or do they only receive the minutes? | RLS roles, Supabase plan, how much effort goes into the external view | ±10–30 staff users; externals without a login, minutes by mail |
| Q9 | Does the company use Microsoft 365? | Sign-in with Microsoft (Supabase supports Azure AD) instead of magic links; later an Outlook link | Yes; Microsoft sign-in in phase 10 |
| Q10 | Which software holds projects and clients (ERP, planning, offers)? Can it export CSV? | Project numbers and clients imported instead of typed in | Manual entry first; CSV import in phase 11 |
| Q11 | Site meetings on a tablet: is there always mobile internet, or is offline needed? | Offline support is a big extra (sync/merge again) | Online only; offline is out of scope |
| Q12 | Should clients receive the minutes directly from the tool? | Mail sending needs a server function and a mail service | Copy as e-mail text / PDF first; sending in phase 11 |
| Q13 | Who sees what? Site leaders only their own projects? Client meetings only for management? | RLS design of phase 4b | Project membership decides; client projects only for members |
| Q14 | UI language Dutch? Also French (clients in Wallonia/Brussels)? | Text in the code, and whether multi-language support is needed | Dutch only |
| Q15 | Which company (name, GitHub organisation, domain), and who owns the tool: you personally (licensed to the company) or the company? | Repo ownership, accounts, contracts; check this with the company's lawyer or accountant | To discuss |
| Q16 | Budget for Supabase Pro (≈ USD 25/month) and possibly a domain? | Pausing and backups on the free tier | Pro from go-live |
| Q17 | Is a risk register useful at the company, or should it be hidden at first? | Scope of phase 7 | Keep it, but optional per project |

## 8. Timing

- Work until 04/01/2027 happens on the personal environment with demo data: phases 4–6 are possible.
- Company accounts (§3) come after the start date, once Q15 is settled.
- Before leaving PSA: hand over the `claude/psa-mom` branch (PSA-MoM) to PSA and remove it from this public repo. That is separate from this plan, but on the same timeline.
