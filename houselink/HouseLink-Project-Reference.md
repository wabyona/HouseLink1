# HouseLink — Project Reference Documentation

**A landlord–tenant room/house booking marketplace**
**Stack:** HTML, CSS, Bootstrap 5, JavaScript, Supabase (Postgres + Auth + Storage), Cloudflare Pages + Workers

This document is the single reference for the project's full lifecycle so far — what was decided, why, what was built, and what's still open. It's organized around four phases: **Discovery → Design → Acquire → Deliver**. Each phase records decisions as they were actually made during the project, including the ones that changed direction (e.g., dropping PHP).

---

## Phase 1 — Discovery

*Understanding what HouseLink needs to be before building anything.*

### 1.1 Original Request vs. What We Landed On
The project started as a request for HTML/CSS/JS/Bootstrap/**PHP**/Supabase hosted on Cloudflare. During discovery we identified a hard technical constraint: **Cloudflare has no PHP runtime** — Cloudflare Pages serves static files, and Cloudflare Workers run JavaScript/TypeScript/WASM only.

**Decision:** Drop PHP. Use Supabase directly from the frontend (protected by Row Level Security) for almost everything, and Cloudflare Workers only for the handful of operations that need a secret key. This keeps the entire stack on Cloudflare as originally intended, without a PHP runtime that doesn't exist there.

### 1.2 What the Product Is
- A marketplace connecting **landlords**, who list rentable houses/rooms, with **tenants**, who browse and request to book them.
- Confirmed through discovery questions:
  - **Scale:** Large — 10+ features/modules, multiple roles.
  - **Multi-tenancy:** Yes — interpreted as each landlord's listings being independently owned/managed, with tenants browsing a shared public marketplace across all landlords (not enterprise-style separate company accounts).
  - **Billing:** Not required for v1. Two billing concepts are planned for later: tenant-to-landlord rent payment, and a tenant-to-platform subscription — both explicitly deferred but reserved for in the data model.

### 1.3 Roles Identified
| Role | Core need |
|---|---|
| Tenant | Browse listings, request bookings, track booking status |
| Landlord | List/edit/remove properties, review and decide on booking requests |
| Admin | Moderate users and listings, view platform-wide stats |

### 1.4 Core Workflow Discovered
1. Landlord posts a listing → visible to all tenants once `available`.
2. Tenant requests to book → landlord approves or rejects.
3. On approval, the listing becomes `booked` automatically and every other pending request on it is auto-rejected.
4. If an approved booking is later cancelled, the listing reopens automatically.

This became the automation requirement that later shaped the database trigger design (Phase 2 and 3).

### 1.5 Open Questions Raised (still worth revisiting)
1. Can a landlord list multiple bookable rooms within one house, or is each listing always a single unit?
2. Do tenants need identity/document verification before booking?
3. What currency/region should pricing default to? (Built using UGX as a working example — not a hard requirement.)
4. How is the first admin account created? (Answered in Acquire phase — manual, via SQL, by design — see 3.4.)

---

## Phase 2 — Design

*Turning discovery into an architecture, a data model, and a visual identity.*

### 2.1 System Architecture
```
Browser (Tenant/Landlord) → Cloudflare Pages (static frontend)
        │
        ├── Supabase (Postgres + RLS, Auth, Storage) — used directly for
        │   almost everything: auth, listings CRUD, bookings
        │
        └── Cloudflare Worker — only for secret-key operations:
            admin user suspension, admin force-remove listing,
            transactional email
```

**Design principle:** RLS is the real security boundary, not the frontend. Every table has policies that hold regardless of what a client sends — the UI hiding a button is a convenience, not a security control.

### 2.2 Data Model
Core tables designed: `profiles` (extends `auth.users` with role), `listings`, `listing_photos`, `bookings`, `booking_status_log` (audit trail). Two tables were designed but intentionally left unenforced in v1: `subscriptions` and `payments`, so Phase 2/3 billing work won't require a schema rebuild.

Key design choices:
- **Soft delete for listings** (`status = 'removed'`) instead of hard deletion, to preserve booking history integrity.
- **Postgres triggers**, not application code, automate the booking → listing status relationship (Discovery 1.4), so the rule holds no matter what client touches the data — Worker, SQL editor, or a future mobile app.
- **`is_admin()` as a `SECURITY DEFINER` SQL function**, used inside RLS policies so admin access doesn't require recursive policy checks.

### 2.3 Visual Design System
**Concept:** the marketplace as "a row of doors" — every listing is a door someone could walk through. The recurring signature element is a **brass key-fob tag** on each listing card, styled like a physical room-key tag, paired with a status stamp (Available/Booked).

| Token | Value | Use |
|---|---|---|
| Ink | `#16202B` | Dark surfaces — nav, hero, sidebar |
| Plaster | `#F1ECE1` | Light surfaces — main content |
| Brass | `#C08A3E` | Primary accent, CTAs, the key-fob |
| Moss | `#4F6B52` | "Available" status |
| Rust | `#9C4A3B` | "Booked" / attention status |

**Type:** Space Grotesk (headings), Source Serif 4 (body), IBM Plex Mono (prices, labels, status — giving a "ledger/registry" feel appropriate to a booking system).

This was deliberately chosen to avoid the more generic "cream background + serif + terracotta" or "near-black + neon accent" defaults, in favor of something specific to the doors/keys concept.

### 2.4 Page & Role Map Designed
| Page | Role | Purpose |
|---|---|---|
| `index.html` | Public | Browse/search available listings |
| `pages/login.html`, `pages/register.html` | Public | Auth, with tenant/landlord toggle on signup |
| `pages/listing-detail.html` | Public + Tenant | View a listing, request to book |
| `pages/landlord-dashboard.html` | Landlord | Manage own listings, decide on booking requests |
| `pages/tenant-dashboard.html` | Tenant | Track own booking requests |
| `pages/admin.html` | Admin | Platform stats, user/listing moderation |

---

## Phase 3 — Acquire

*Turning the design into working accounts, infrastructure, and code.*

### 3.1 Accounts Set Up
| Account | Purpose |
|---|---|
| GitHub | Source control; Cloudflare Pages deploys from this repo |
| Supabase | Database, Auth, Storage |
| Cloudflare | Pages (frontend hosting) + Workers (secret-key logic) |
| Resend (or Postmark) | Transactional email, called only from the Worker |

Status at time of writing: **project files placed on your local machine; Supabase connection steps in progress (keys not yet confirmed working end-to-end).**

### 3.2 Database Built
Three migrations, applied in order:
1. `0001_init_schema.sql` — all tables, indexes, and an `auth.users` → `profiles` auto-creation trigger.
2. `0002_rls_policies.sql` — Row Level Security for every table, plus the `is_admin()` helper.
3. `0003_booking_workflow.sql` — the approval/cancellation automation and status audit logging from Discovery 1.4.

### 3.3 Frontend Built
Full file structure:
```
houselink/
├── src/
│   ├── index.html
│   ├── css/design-system.css, dashboard.css
│   ├── js/config.js, supabaseClient.js, auth.js, listings.js, bookings.js, admin.js
│   └── pages/login.html, register.html, listing-detail.html,
│              landlord-dashboard.html, tenant-dashboard.html, admin.html
├── supabase/migrations/ (3 files) + README.md
└── workers/api/index.js, wrangler.toml, README.md
```

All pages share the design system and are internally linked and verified (every `href` resolves to a real file — checked programmatically, not just by inspection). Forms are wired to real Supabase calls, not placeholders:
- Register → `supabase.auth.signUp()` with role metadata → DB trigger creates the `profiles` row.
- Login → `supabase.auth.signInWithPassword()` → redirects by role.
- Listing detail → loads a real listing by `?id=`, booking button inserts a real row.
- Both dashboards and the admin panel run live queries against Supabase.

### 3.4 Worker Built
`workers/api/index.js` handles the three operations that need the `service_role` key: suspending a user's login, force-removing a listing as admin, and sending transactional email. Every admin route re-validates the caller's role server-side using their Supabase session token — it never trusts a client-side claim.

**Resolved open question (Discovery 1.5.4):** there's no self-serve admin signup by design. The first admin is created manually via SQL (`update profiles set role = 'admin' where id = '<uuid>'`) after a normal signup — documented in `supabase/README.md`.

### 3.5 What's Configured vs. Still Placeholder
| Item | Status |
|---|---|
| `src/js/config.js` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) | **Placeholder — needs your real values** |
| `workers/api/wrangler.toml` (`SUPABASE_URL`, `SUPABASE_ANON_KEY` vars) | **Placeholder — needs your real values** |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY` (Worker secrets) | **Not yet set** — set only via `wrangler secret put`, never in a file |
| Supabase Storage bucket `listing-photos` | **Not yet created** |
| Migrations run against a live project | **In progress — being confirmed now** |

---

## Phase 4 — Deliver

*Getting from local files to a live, working application. This is the phase we're currently in.*

### 4.1 Local Verification Checklist
- [ ] `src/js/config.js` filled in with real Supabase URL + anon key
- [ ] All three migrations run against the Supabase project, in order
- [ ] `listing-photos` Storage bucket created
- [ ] `index.html` opened locally (via a local server, not `file://`, to avoid ES module loading issues) and confirmed it queries Supabase without console errors
- [ ] Test signup completed and confirmed a matching row appeared in `profiles` with the right `role`
- [ ] First admin account promoted manually via SQL

### 4.2 Deployment Checklist (once local verification passes)
- [ ] Push the repo to GitHub
- [ ] Connect the repo to Cloudflare Pages (Workers & Pages → Create → Pages → Connect to Git)
- [ ] Add `SUPABASE_URL`/`SUPABASE_ANON_KEY` as Cloudflare Pages environment variables
- [ ] Install Wrangler, `wrangler login`
- [ ] Set Worker secrets: `wrangler secret put SUPABASE_SERVICE_ROLE_KEY`, `wrangler secret put RESEND_API_KEY`
- [ ] `wrangler deploy` the Worker from `workers/api/`
- [ ] Copy the deployed Worker's `*.workers.dev` URL into `config.js` as `WORKER_API_URL`, then redeploy Pages
- [ ] Manually test the full loop in production: sign up as tenant, sign up as landlord, list a property, request a booking, approve it, confirm the listing flips to `booked`

### 4.3 Known Gaps Before "Production-Ready"
- CORS on the Worker is currently wide open (`Access-Control-Allow-Origin: *`) — tighten to the actual Pages domain before real users touch it.
- No automated tests yet (Section 13 of the original requirements doc recommends RLS-focused integration tests as the highest-value addition).
- No rate limiting on booking creation — a spam-prevention gap noted in the original requirements doc's security section.
- Payments and platform subscription remain unbuilt by design (Phase 2/3 of the roadmap, not v1).

---

## Appendix — Where Everything Lives
| Artifact | Location |
|---|---|
| Original requirements doc | `HouseLink-Documentation.md` |
| Database schema & policies | `supabase/migrations/` |
| Frontend | `src/` |
| Worker API | `workers/api/` |
| This reference document | `HouseLink-Project-Reference.md` |

---

*This document should be updated as each Deliver-phase checklist item is completed, so it stays a true reference rather than a snapshot.*
