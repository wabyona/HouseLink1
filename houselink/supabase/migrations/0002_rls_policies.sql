-- ============================================================================
-- HouseLink — Row Level Security Policies (v1)
-- ============================================================================
-- These policies are the real security boundary. The frontend UI hides
-- buttons/pages for convenience, but every rule here is enforced by
-- Postgres regardless of what the client sends.
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.listing_photos enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_status_log enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;

-- ----------------------------------------------------------------------------
-- Helper: is the current user an admin?
-- SECURITY DEFINER + fixed search_path so it can safely read profiles
-- from within other policies without recursive RLS evaluation issues.
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ============================================================================
-- profiles
-- ============================================================================
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (id = auth.uid() or public.is_admin());

-- Row is created by the handle_new_user() trigger (security definer),
-- so no INSERT policy is needed for normal signup flow.

-- ============================================================================
-- listings
-- ============================================================================
drop policy if exists "listings_select_public_available" on public.listings;
create policy "listings_select_public_available"
  on public.listings for select
  using (status = 'available');

drop policy if exists "listings_select_own_landlord" on public.listings;
create policy "listings_select_own_landlord"
  on public.listings for select
  using (landlord_id = auth.uid());

drop policy if exists "listings_select_admin" on public.listings;
create policy "listings_select_admin"
  on public.listings for select
  using (public.is_admin());

drop policy if exists "listings_insert_landlord" on public.listings;
create policy "listings_insert_landlord"
  on public.listings for insert
  with check (
    landlord_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'landlord')
  );

drop policy if exists "listings_update_own_or_admin" on public.listings;
create policy "listings_update_own_or_admin"
  on public.listings for update
  using (landlord_id = auth.uid() or public.is_admin());

drop policy if exists "listings_delete_own_or_admin" on public.listings;
create policy "listings_delete_own_or_admin"
  on public.listings for delete
  using (landlord_id = auth.uid() or public.is_admin());

-- ============================================================================
-- listing_photos (follow the parent listing's visibility)
-- ============================================================================
drop policy if exists "photos_select_visible_listing" on public.listing_photos;
create policy "photos_select_visible_listing"
  on public.listing_photos for select
  using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and (l.status = 'available' or l.landlord_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "photos_write_own_landlord" on public.listing_photos;
create policy "photos_write_own_landlord"
  on public.listing_photos for all
  using (
    exists (select 1 from public.listings l where l.id = listing_id and l.landlord_id = auth.uid())
    or public.is_admin()
  )
  with check (
    exists (select 1 from public.listings l where l.id = listing_id and l.landlord_id = auth.uid())
    or public.is_admin()
  );

-- ============================================================================
-- bookings
-- ============================================================================
drop policy if exists "bookings_select_tenant_own" on public.bookings;
create policy "bookings_select_tenant_own"
  on public.bookings for select
  using (tenant_id = auth.uid());

drop policy if exists "bookings_select_landlord_own_listings" on public.bookings;
create policy "bookings_select_landlord_own_listings"
  on public.bookings for select
  using (
    exists (select 1 from public.listings l where l.id = listing_id and l.landlord_id = auth.uid())
  );

drop policy if exists "bookings_select_admin" on public.bookings;
create policy "bookings_select_admin"
  on public.bookings for select
  using (public.is_admin());

drop policy if exists "bookings_insert_tenant" on public.bookings;
create policy "bookings_insert_tenant"
  on public.bookings for insert
  with check (
    tenant_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'tenant')
    and exists (select 1 from public.listings l where l.id = listing_id and l.status = 'available')
  );

-- Tenant may only cancel (not approve/reject) their own booking, and only while pending.
drop policy if exists "bookings_update_tenant_cancel" on public.bookings;
create policy "bookings_update_tenant_cancel"
  on public.bookings for update
  using (tenant_id = auth.uid() and status = 'pending')
  with check (tenant_id = auth.uid());

-- Landlord may approve/reject requests on their own listings.
drop policy if exists "bookings_update_landlord_decide" on public.bookings;
create policy "bookings_update_landlord_decide"
  on public.bookings for update
  using (
    exists (select 1 from public.listings l where l.id = listing_id and l.landlord_id = auth.uid())
  );

drop policy if exists "bookings_update_admin" on public.bookings;
create policy "bookings_update_admin"
  on public.bookings for update
  using (public.is_admin());

-- ============================================================================
-- booking_status_log — read-only to the parties involved; writes happen
-- via a trigger (security definer), not directly by clients.
-- ============================================================================
drop policy if exists "status_log_select_involved" on public.booking_status_log;
create policy "status_log_select_involved"
  on public.booking_status_log for select
  using (
    exists (
      select 1 from public.bookings b
      join public.listings l on l.id = b.listing_id
      where b.id = booking_id
        and (b.tenant_id = auth.uid() or l.landlord_id = auth.uid())
    )
    or public.is_admin()
  );

-- ============================================================================
-- subscriptions (reserved) — tenant can see their own; writes are Worker-only
-- via service_role, which bypasses RLS entirely.
-- ============================================================================
drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own"
  on public.subscriptions for select
  using (tenant_id = auth.uid() or public.is_admin());

-- ============================================================================
-- payments (reserved) — visible to the tenant and the landlord of the
-- related listing; writes are Worker-only via service_role.
-- ============================================================================
drop policy if exists "payments_select_involved" on public.payments;
create policy "payments_select_involved"
  on public.payments for select
  using (
    exists (
      select 1 from public.bookings b
      join public.listings l on l.id = b.listing_id
      where b.id = booking_id
        and (b.tenant_id = auth.uid() or l.landlord_id = auth.uid())
    )
    or public.is_admin()
  );
