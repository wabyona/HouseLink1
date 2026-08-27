# HouseLink — Landlord–Tenant Room Booking Platform
## Requirements & Technical Documentation (v1.0)

**Status:** Draft for review
**Prepared:** August 2026
**Stack:** HTML5, CSS3, Bootstrap 5, Vanilla/Modern JavaScript, Supabase (Postgres + Auth + Storage), Cloudflare Pages + Cloudflare Workers

---

## 1. Executive Summary

HouseLink is a marketplace web application connecting **landlords**, who list rentable houses/rooms, with **tenants**, who browse and book them. v1 focuses on listing management and booking workflow. Payments (tenant → landlord) and platform subscriptions (tenant → platform) are explicitly **out of scope for v1** but designed for in the data model and architecture so they can be added later without a rebuild.

### 1.1 Note on Original Stack Request
The original stack requested was HTML/CSS/JS/Bootstrap/**PHP**/Supabase hosted on **Cloudflare**. Cloudflare Pages/Workers cannot execute PHP (no PHP runtime is available on Cloudflare's edge). To keep everything on Cloudflare as requested, PHP is replaced with:
- **Cloudflare Workers** (JavaScript/TypeScript) for any server-side logic that must not run in the browser (e.g., admin actions, future payment webhooks, sending emails).
- **Supabase** for the database, authentication, storage (house photos), and most CRUD via its auto-generated REST API — called directly from the frontend under Row Level Security (RLS), which removes the need for a custom backend for most operations.

If a PHP backend is a hard requirement, it must be hosted off Cloudflare (e.g., a VPS or a PHP-friendly host) with Cloudflare acting only as CDN/DNS in front of it. This doc assumes the Workers-based approach.

---

## 2. Goals & Scope

### 2.1 In Scope — v1 (MVP)
- Landlord and Tenant account registration/login (email & password)
- Landlord: add, edit, list, and remove house/room listings, with photos
- Tenant: browse/search/filter available listings
- Tenant: request to book a listing
- Landlord: approve/reject booking requests
- Automatic listing status changes (Available → Booked → Available again if cancelled)
- Landlord dashboard (their listings + incoming bookings)
- Tenant dashboard (their booking history/status)
- Admin panel: manage users, moderate listings, resolve disputes
- Email notifications for booking status changes
- Basic search/filter (location, price range, property type, number of rooms)

### 2.2 Explicitly Out of Scope for v1 (Planned — Phase 2+)
- Tenant → Landlord rent payments (online payment processing)
- Tenant → Platform subscription billing (recurring charge to use the platform)
- In-app messaging between landlord and tenant
- Reviews & ratings
- Landlord payout management
- Mobile app (native)

These are represented in the data model (Section 6) as reserved tables so they can be switched on later.

### 2.3 Success Criteria
- A tenant can find and request a room in under 5 clicks from landing page
- A landlord can list a new house in under 3 minutes
- No tenant can see or modify another landlord's data they aren't entitled to (enforced via RLS, not just UI hiding)

---

## 3. Stakeholders & User Roles

| Role | Description | Key Permissions |
|---|---|---|
| **Tenant** | Person looking to book a room/house | Browse listings, request bookings, view own bookings, cancel own pending requests |
| **Landlord** | Person who owns/manages properties | CRUD own listings, view/approve/reject bookings on own listings |
| **Admin** | Platform operator | Manage all users, suspend/remove any listing, view platform-wide data, resolve disputes |
| **Anonymous visitor** | Not logged in | Browse public listings only (no booking) |

A single Supabase Auth user has exactly one `role` (`tenant`, `landlord`, or `admin`) stored in a `profiles` table, set at signup. Landlords and tenants use the same login page; the role determines which dashboard they land on.

---

## 4. Functional Requirements

### FR-1 Authentication & Profiles
- FR-1.1 Users register with email + password (Supabase Auth) and choose role: Tenant or Landlord.
- FR-1.2 Email verification required before a landlord can publish listings (reduces spam listings).
- FR-1.3 Password reset via Supabase Auth's built-in flow.
- FR-1.4 A `profiles` table extends `auth.users` with name, phone, role, avatar.

### FR-2 Listing Management (Landlord)
- FR-2.1 Landlord can create a listing: title, description, address, city, price/period, property type (room/house/apartment), number of bedrooms, amenities, up to N photos.
- FR-2.2 Landlord can edit any field of their own listing.
- FR-2.3 Landlord can remove a listing (soft delete — `status = 'removed'`, not a hard DB delete, to preserve booking history).
- FR-2.4 Listing has a `status`: `available`, `booked`, `removed`.
- FR-2.5 When a booking is approved, the listing automatically flips to `booked` and disappears from public search.
- FR-2.6 If a booking is later cancelled, the listing automatically flips back to `available`.

### FR-3 Browsing & Search (Tenant / Public)
- FR-3.1 Public listing feed shows only `status = 'available'` listings.
- FR-3.2 Filters: city/location, price range, property type, min bedrooms.
- FR-3.3 Listing detail page shows photos, description, amenities, approximate location, and a "Request to Book" button (button only active for logged-in tenants).

### FR-4 Booking Workflow
- FR-4.1 Tenant submits a booking request (with optional move-in date + message) on an `available` listing.
- FR-4.2 Request status: `pending`, `approved`, `rejected`, `cancelled`.
- FR-4.3 Landlord sees incoming requests on their dashboard and can approve or reject.
- FR-4.4 On approval: listing → `booked`, all other pending requests on that listing auto-set to `rejected`.
- FR-4.5 Tenant can cancel their own `pending` request at any time.
- FR-4.6 Both parties receive an email notification on status change.

### FR-5 Dashboards
- FR-5.1 Landlord dashboard: list of own properties with status, count of pending requests per property.
- FR-5.2 Tenant dashboard: list of own booking requests with current status.

### FR-6 Admin Panel
- FR-6.1 View/search all users; suspend an account.
- FR-6.2 View/search all listings; force-remove a listing (policy violation).
- FR-6.3 View basic platform metrics: total users, total listings, total bookings.

### FR-7 Notifications
- FR-7.1 Transactional emails (booking requested / approved / rejected / cancelled) sent via a Cloudflare Worker calling an email API (e.g., Resend or Postmark) — kept out of the browser because it needs a secret API key.

### FR-8 (Reserved, Phase 2) Payments
- Tenant pays landlord for a confirmed booking. Reserved `payments` table and Worker-based webhook endpoint (e.g., for Stripe) are planned but not built in v1.

### FR-9 (Reserved, Phase 2) Platform Subscription
- Tenants must hold an active subscription to submit booking requests. Reserved `subscriptions` table planned but not enforced in v1 — all tenants are treated as subscribed.

---

## 5. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Performance** | Listing feed loads in <2s on 4G; images served via Supabase Storage CDN or Cloudflare Images |
| **Security** | All data access enforced by Postgres Row Level Security, not just client-side checks; secrets never shipped to the browser |
| **Availability** | Target 99.5% uptime (inherits Cloudflare/Supabase SLAs) |
| **Scalability** | Stateless frontend on Cloudflare's global edge; Supabase Postgres scales vertically, sufficient for v1–v2 traffic |
| **Accessibility** | Bootstrap 5 semantic components; forms keyboard-navigable; alt text required on listing photos |
| **Browser support** | Latest 2 versions of Chrome, Firefox, Safari, Edge |
| **Auditability** | `created_at`/`updated_at` on every table; booking status changes logged in `booking_status_log` |

---

## 6. Data Model

### 6.1 Entity-Relationship Overview

```mermaid
erDiagram
    PROFILES ||--o{ LISTINGS : "owns (landlord)"
    PROFILES ||--o{ BOOKINGS : "requests (tenant)"
    LISTINGS ||--o{ BOOKINGS : "receives"
    LISTINGS ||--o{ LISTING_PHOTOS : "has"
    BOOKINGS ||--o{ BOOKING_STATUS_LOG : "tracks"
    PROFILES ||--o| SUBSCRIPTIONS : "(reserved, phase 2)"
    BOOKINGS ||--o| PAYMENTS : "(reserved, phase 2)"

    PROFILES {
        uuid id PK
        text full_name
        text phone
        text role
        timestamptz created_at
    }
    LISTINGS {
        uuid id PK
        uuid landlord_id FK
        text title
        text description
        text city
        text address
        numeric price
        text period
        text property_type
        int bedrooms
        text status
        timestamptz created_at
    }
    LISTING_PHOTOS {
        uuid id PK
        uuid listing_id FK
        text storage_path
        int sort_order
    }
    BOOKINGS {
        uuid id PK
        uuid listing_id FK
        uuid tenant_id FK
        date move_in_date
        text message
        text status
        timestamptz created_at
    }
    BOOKING_STATUS_LOG {
        uuid id PK
        uuid booking_id FK
        text old_status
        text new_status
        timestamptz changed_at
    }
    SUBSCRIPTIONS {
        uuid id PK
        uuid tenant_id FK
        text status
        timestamptz current_period_end
    }
    PAYMENTS {
        uuid id PK
        uuid booking_id FK
        numeric amount
        text status
        timestamptz paid_at
    }
```

### 6.2 Table Notes
- `profiles.role` ∈ `('tenant', 'landlord', 'admin')`
- `listings.status` ∈ `('available', 'booked', 'removed')`
- `bookings.status` ∈ `('pending', 'approved', 'rejected', 'cancelled')`
- `subscriptions` and `payments` tables are created in v1's schema (for forward compatibility) but **not enforced** by any application logic until Phase 2.

### 6.3 Row Level Security (RLS) — Core Policies
- `listings`: SELECT allowed to everyone where `status = 'available'`; landlord can SELECT/UPDATE/DELETE only rows where `landlord_id = auth.uid()`.
- `bookings`: tenant can SELECT/INSERT/UPDATE only rows where `tenant_id = auth.uid()`; landlord can SELECT/UPDATE rows where the related `listings.landlord_id = auth.uid()`.
- `profiles`: user can SELECT/UPDATE only their own row; admin role bypasses via a `is_admin()` policy function.
- All tables: admin role has full access via a dedicated policy checking `profiles.role = 'admin'`.

---

## 7. System Architecture

```
┌─────────────────────────────┐
│   Browser (Tenant/Landlord) │
│  HTML + Bootstrap 5 + JS     │
└───────────────┬──────────────┘
                 │  HTTPS
                 ▼
┌─────────────────────────────┐        ┌────────────────────────┐
│      Cloudflare Pages        │        │   Cloudflare Workers    │
│  (static frontend hosting)   │◄──────►│  (email, admin actions, │
└───────────────┬──────────────┘        │   future payment hooks)│
                 │                       └───────────┬────────────┘
                 │  Supabase JS client (REST/Realtime)│
                 ▼                                    ▼
        ┌────────────────────────────────────────────────┐
        │                    Supabase                     │
        │  Postgres DB + RLS | Auth | Storage (photos)     │
        └────────────────────────────────────────────────┘
```

- **Frontend** talks to Supabase **directly** for almost everything (auth, listings CRUD, bookings) using the Supabase JS client and RLS for security — no custom backend needed for these.
- **Cloudflare Workers** are used only where a secret key is required or logic must not be client-controlled: sending transactional emails, admin-privileged batch actions, and (Phase 2) payment/subscription webhooks.
- **Cloudflare Pages** serves the static HTML/CSS/JS/Bootstrap bundle globally via Cloudflare's CDN.

---

## 8. Tech Stack Summary

| Layer | Technology |
|---|---|
| Markup/Styling | HTML5, CSS3, Bootstrap 5 |
| Client logic | Vanilla JavaScript (ES modules) or a lightweight framework if the team prefers |
| Auth | Supabase Auth (email/password) |
| Database | Supabase Postgres with Row Level Security |
| File storage | Supabase Storage (listing photos) |
| Server-side logic | Cloudflare Workers (JavaScript) |
| Hosting | Cloudflare Pages (frontend) + Cloudflare Workers (functions) |
| Email | Resend or Postmark, called from a Worker |
| Version control / CI-CD | GitHub + Cloudflare Pages' built-in Git integration |

---

## 9. Project Structure (Suggested)

```
houselink/
├── public/                # static assets (favicon, images)
├── src/
│   ├── index.html
│   ├── pages/
│   │   ├── login.html
│   │   ├── register.html
│   │   ├── listings.html
│   │   ├── listing-detail.html
│   │   ├── landlord-dashboard.html
│   │   ├── tenant-dashboard.html
│   │   └── admin.html
│   ├── css/
│   │   └── custom.css
│   └── js/
│       ├── supabaseClient.js
│       ├── auth.js
│       ├── listings.js
│       ├── bookings.js
│       └── admin.js
├── workers/
│   ├── send-email/
│   │   └── index.js
│   └── admin-actions/
│       └── index.js
├── supabase/
│   ├── migrations/        # SQL migration files
│   └── seed.sql
├── wrangler.toml           # Cloudflare Workers config
└── README.md
```

---

## 10. Environment Setup

### 10.1 Accounts Needed
1. Supabase account + new project (get `Project URL` and `anon public key`)
2. Cloudflare account (Pages + Workers enabled)
3. GitHub repository (for CI/CD via Cloudflare Pages Git integration)
4. Email API account (Resend/Postmark) for transactional email

### 10.2 Environments
| Environment | Supabase Project | Cloudflare | Purpose |
|---|---|---|---|
| Local/Dev | Local Supabase (via Supabase CLI) or a dev cloud project | `wrangler dev` for Workers, local static server for frontend | Development & testing |
| Staging | Separate Supabase project | Cloudflare Pages preview branch | QA before release |
| Production | Production Supabase project | Cloudflare Pages production branch | Live users |

### 10.3 Secrets Management
- Supabase `anon` key is safe to expose in frontend (protected by RLS).
- Supabase `service_role` key, email API keys, and any future payment secret keys are stored **only** as Cloudflare Worker environment secrets (`wrangler secret put`) — never in frontend code.

---

## 11. Deployment Pipeline

1. **Database**: Write schema as SQL migrations under `supabase/migrations/`; apply via Supabase CLI (`supabase db push`) to each environment.
2. **Frontend**: Push to GitHub → Cloudflare Pages auto-builds and deploys on every push to `main` (production) and on pull requests (preview deployments).
3. **Workers**: Deploy via `wrangler deploy` from CI (GitHub Actions) or locally for smaller teams.
4. **Environment variables**: Set Supabase URL/anon key as Cloudflare Pages build variables; set secrets for Workers via `wrangler secret put`.
5. **Rollback**: Cloudflare Pages keeps prior deployments — instant rollback from the dashboard if a release breaks something.

### 11.1 Suggested CI/CD (GitHub Actions, high level)
- On PR: run lint/tests → deploy Pages preview automatically (built-in) → deploy Workers to a staging environment.
- On merge to `main`: Pages deploys to production automatically; a workflow step runs `wrangler deploy --env production` for Workers and `supabase db push` for any pending migrations (with manual approval gate for production migrations).

---

## 12. Security Considerations
- Enforce RLS on **every** table — never rely on frontend checks alone.
- Rate-limit booking request creation (Worker or Supabase Edge Function) to prevent spam.
- Validate and sanitize all user-entered fields (title, description) before display to prevent stored XSS.
- Restrict uploaded photo types/sizes at the Storage bucket policy level.
- Use HTTPS everywhere (default on Cloudflare Pages/Workers and Supabase).
- Admin actions (suspend user, force-remove listing) run through a Worker that re-validates the caller's `admin` role server-side, not just trusting a frontend flag.

---

## 13. Testing Strategy
| Level | Approach |
|---|---|
| Unit | Test JS utility functions (formatting, validation) with a lightweight test runner (e.g., Vitest) |
| Integration | Test Supabase RLS policies directly with test users per role (critical — this is where most real bugs will hide) |
| Manual QA | Full booking workflow walkthrough per role on staging before each release |
| Smoke test | Automated check post-deploy that key pages load and Supabase connection succeeds |

---

## 14. Roadmap

| Phase | Features |
|---|---|
| **v1 (this doc)** | Auth, listings CRUD, browsing/search, booking workflow, dashboards, admin panel, email notifications |
| **Phase 2** | Tenant subscription billing (recurring charge to platform), enforced via `subscriptions` table + Worker webhook |
| **Phase 3** | Tenant → Landlord payments for confirmed bookings, landlord payouts |
| **Phase 4** | In-app messaging, reviews/ratings, saved/favorite listings, map-based search |

---

## 15. Open Questions / Decisions Needed Before Build
1. Should landlords be able to list **multiple rooms within one house** (separate bookable units) or is each listing a single bookable unit?
2. Do tenants need identity/document verification before booking, or is it purely email-based trust for v1?
3. What currency/region should pricing default to?
4. Should the admin role be assignable to more than one person, and how is the first admin account created (manual DB insert vs. an invite flow)?

---

*End of document.*
