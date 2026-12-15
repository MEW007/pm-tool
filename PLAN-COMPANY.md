# PM Tool for the new company: extension plan (proposal)

**Status:** proposal; open questions answered on 15/12/2026 (see §7), awaiting final go. Nothing here is built yet.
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
- **`company_roles`** on `profiles`, with two levels (Q8: only own staff log in):
  - `admin`: CEO/office, manages users, clients and meeting types, and sees all projects;
  - `staff`: sees the company-wide address book and clients, plus the projects they are a member of (Q13).

Externals (client, architect, subcontractors) get **no login**: they are contacts and project members without a profile, can own actions, and receive the minutes as PDF or e-mail text (Q12).

RLS on the company-wide tables: readable by `staff`/`admin`, writable by `admin`, except contacts, which `staff` can add. Project data: members per project, admins see everything (Q13).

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
- **UI language: Dutch only** (code and database stay English). This reverses decision 2026-10-06 "UI language English" (Q14).
- **Sign-in with Microsoft 365** (Supabase Azure/Entra ID provider) for staff, replacing magic links at go-live (Q9).
- **Risk register optional per project** (`projects.risks_enabled`): the Risk item type and register only appear where switched on (Q17).
- **Online only** on site (mobile data or hotspot); no offline mode (Q11).

## 3. Infrastructure for the company

| Item | Now (personal) | Proposal (company) |
|---|---|---|
| Repo | `MEW007/pm-tool`, public | **ownership not decided yet (Q15)**: keep developing in the personal repo until 04/01/2027; before go-live either a private repo in your own organisation licensed to the company, or a private repo owned by the company. Either way created from `main` without the `claude/psa-mom` branch |
| Hosting | GitHub Pages | GitHub Pages needs a paid plan for private repos. Use **Cloudflare Pages** or **Netlify** (free tier, private repos OK) instead, or a GitHub Team plan |
| Database | personal Supabase project, free tier | new Supabase project under a **company** account, **Pro** plan from go-live (≈ USD 25/month: no pausing, daily backups), EU region (Q16) |
| Domain | `*.github.io` | e.g. `notulen.<bedrijf>.be` |
| Privacy (GDPR) | demo data | client and contact data: sign Supabase's DPA, add a short privacy notice, decide on a retention period |

The personal Supabase project and repo stay as the development and test environment until the company environment is live.

## 4. Default meeting types (confirmed 15/12/2026)

Seeded in phase 4c as company-wide templates. A series copies the topics of its type; topic numbers are stable afterwards. Admins can rename, deactivate or add topics and types later in Settings.

| Type | Code | Kind | Topics |
|---|---|---|---|
| Werfvergadering | WV | job | 1. Veiligheid & werforganisatie · 2. Planning · 3. Leveringen & materiaal · 4. Uitvoering & technische punten · 5. Meerwerken & wijzigingen · 6. Keuring & oplevering (AREI) · 7. Varia |
| Projectoverleg intern | PI | job | 1. Veiligheid · 2. Planning & bezetting · 3. Aankoop & materiaal · 4. Technische punten · 5. Budget & marge · 6. Meerwerken & facturatie · 7. Risico's · 8. Varia |
| Startvergadering | SV | job | 1. Scope & contract · 2. Planning & mijlpalen · 3. Veiligheid & werforganisatie · 4. Contactpersonen & communicatie · 5. Documenten & plannen · 6. Varia |
| Opleveringsvergadering | OV | job | 1. Rondgang & opmerkingen · 2. Keuringsverslag (AREI) · 3. Documenten (as-built, schema's, handleidingen) · 4. Openstaande punten & termijnen · 5. Varia |
| Teammeeting | TM | team | 1. Veiligheid · 2. Mededelingen · 3. Planning & werkverdeling · 4. Personeel (verlof, afwezigheden, aanwervingen) · 5. Voertuigen & gereedschap · 6. Opleiding & attesten (BA4/BA5, VCA) · 7. Varia |
| Directieoverleg | DO | team | 1. Veiligheid & incidenten · 2. Cijfers (omzet, marge, orderboek) · 3. Projecten & offertes · 4. Personeel · 5. Investeringen · 6. Varia |
| Klantoverleg | KO | client | 1. Lopende projecten · 2. Planning komende maanden · 3. Nieuwe aanvragen & offertes · 4. Onderhoudscontracten & periodieke keuringen · 5. Facturatie & betalingen · 6. Service & klachten · 7. Varia |

Notes:
- **Directieoverleg** lives in its own `team` project (e.g. "Directie") whose members are management only, so its minutes stay restricted (Q13).
- The topic **Risico's** in Projectoverleg intern is always available. The risk *register* and the *Risk* item type only appear on projects with `risks_enabled` (Q17).

## 5. Phases

The existing phases 5–10 stay, extended and reordered. Each phase ends with the build green and a live test by Ward.

| Phase | Content | Depends on |
|---|---|---|
| **4 (finish)** | Live test of Team; the cleanups from BUILD_PLAN §8 (drop `rls_test`, two-user RLS check, disable sign-up) | – |
| **4b – Company basis** | Migration `006`: `projects.kind` + `client_id` + `risks_enabled`, `clients`, `contacts`, `project_members.contact_id`, company roles (`admin`/`staff`) + RLS, tested as a non-member, as `staff` and as `admin`. Admin screens for clients and contacts | – |
| **4c – Meeting types & topics** | Migration `007`: `meeting_types`, `series_topics`, `minute_items.topic_no`, seed of §4 | §4 confirmed |
| **5 – Meetings & minutes** | Series (from a meeting type), create meeting (number + attendees copied), attendance, **preparation page** (open actions, previous minutes, project data), minutes editor **per topic** with "Vorige keer", keyboard shortcuts (Enter = new item, Ctrl+1/2/3/4 = type), paste-and-split from OneNote, issue minutes | 4c |
| **6 – Action follow-up** | Review of open actions inside the meeting, updates per meeting, the DB rules of §2.4, action timeline, minutes N show status as of N, **Mijn acties** across projects | 5 |
| **7 – Risks & decisions** | Decision log; risk register and risk from minute item **only for projects with `risks_enabled`** | 6 |
| **8 – Design & mobile** | Dutch UI, house style, **tablet layout for site meetings**, photos/attachments (Storage + RLS) | 5–7 |
| **9 – Dashboard & output** | **CEO dashboard** (open/overdue per person, project and client; meetings without issued minutes), client page, print/PDF, e-mail text, CSV export | 6 |
| **10 – Company go-live** | Ownership settled (Q15); repo + hosting + Supabase Pro (§3); **Microsoft 365 sign-in**; migrations applied; staff invited; backups verified; short Dutch user guide | 9, Q15 |
| **11 – Later** | Sending minutes by e-mail from the tool (Edge Function), Word template, **CSV import of projects/clients** from the ERP or planning software (Q10), Outlook calendar link | as needed |

## 6. Reused from PSA-MoM (as ideas, rewritten for this stack)

- "Vorige keer" per topic, and the preparation page.
- Agenda topics with stable numbers.
- Closing requires a closing decision; a reason is required to move a deadline; full action history; overdue in red.
- Paste-and-split of OneNote notes into topics and item types.
- Concept/issued validation: at least one attendee present, and every action with an owner and a due date.
- MoM print layout, e-mail text, and a project dossier export.

Not reused, because the database and logins make them unnecessary: file storage, merge-on-save, lock files, OneDrive conflict copies, Power Automate.

## 7. Open questions: answers (15/12/2026)

| # | Question | Answer |
|---|---|---|
| Q8 | Users and logins | **Own staff only** (±10–30: office, project managers, site leaders). Externals have no login; they own actions and receive minutes by PDF/e-mail. |
| Q9 | Microsoft 365? | **Yes**: staff sign in with their Microsoft account (Entra ID) from go-live; Outlook link later. |
| Q10 | Projects/clients from ERP | **Manual entry first**; CSV import from the ERP/planning software later (phase 11). |
| Q11 | Offline on site | **Online is enough**; no offline mode. |
| Q12 | Distribution of minutes | **PDF and e-mail text first**, sent from Outlook; sending from the tool later (phase 11). |
| Q13 | Visibility | **Members per project**; client meetings only for their members; admins see everything. |
| Q14 | UI language | **Dutch only**. |
| Q15 | Ownership of the tool | **Decide later**, before go-live (phase 10); check with the company's lawyer/accountant. Development continues in the personal repo until then. |
| Q16 | Budget | **Supabase Pro from go-live**; free tier during development. |
| Q17 | Risk register | **Optional per project** (`projects.risks_enabled`). |

All questions answered; meeting types and topics confirmed in §4.

## 8. Timing

- Work until 04/01/2027 happens on the personal environment with demo data: phases 4–6 are possible.
- Company accounts (§3) come after the start date, once Q15 is settled.
- Before leaving PSA: hand over the `claude/psa-mom` branch (PSA-MoM) to PSA and remove it from this public repo. That is separate from this plan, but on the same timeline.
