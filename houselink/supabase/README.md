# HouseLink — Supabase Setup

## Files
- `migrations/0001_init_schema.sql` — all tables, indexes, and the auto-profile-creation trigger
- `migrations/0002_rls_policies.sql` — Row Level Security policies (the real security boundary)
- `migrations/0003_booking_workflow.sql` — automation: status logging + listing status flips on approval/cancellation

Apply them **in order** — each depends on the one before it.

## Option A — Supabase CLI (recommended)
```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

## Option B — Manual (Supabase SQL Editor)
1. Open your project in the Supabase dashboard → **SQL Editor**.
2. Paste and run `0001_init_schema.sql`.
3. Paste and run `0002_rls_policies.sql`.
4. Paste and run `0003_booking_workflow.sql`.

## After running the migrations
1. **Create a Storage bucket** named `listing-photos` (Storage → New bucket). Set it to public read if you want listing photos viewable without auth, or add a Storage policy mirroring the `listings_select_public_available` rule if you want it private.
2. **Create your first admin**: sign up normally, then in the SQL editor run:
   ```sql
   update public.profiles set role = 'admin' where id = '<the-user-uuid>';
   ```
   (There's no self-serve admin signup by design — see Open Question #4 in the requirements doc.)
3. **Grab your keys** from Project Settings → API:
   - `Project URL` and `anon public` key → go in the frontend (`src/js/supabaseClient.js`)
   - `service_role` key → goes **only** into Cloudflare Worker secrets, never the frontend

## Sanity-check the RLS policies
Before building the frontend, it's worth manually testing as two different users in the SQL editor (`set local role` won't fully simulate `auth.uid()` — easiest is to test via the Supabase client with two real logged-in test accounts):
- A tenant should **not** be able to see another tenant's bookings.
- A landlord should **not** be able to see or edit another landlord's listings.
- A landlord should **not** be able to approve a booking on someone else's listing.
