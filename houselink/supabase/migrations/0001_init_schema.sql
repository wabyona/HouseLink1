-- ============================================================================
-- HouseLink — Initial Schema (v1)
-- ============================================================================
-- Creates: profiles, listings, listing_photos, bookings, booking_status_log,
-- and reserved (Phase 2/3) tables: subscriptions, payments.
-- Run via: supabase db push  (or paste into the Supabase SQL editor)
-- ============================================================================

-- Required for gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- profiles
-- Extends auth.users with app-specific fields. One row per authenticated user.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
    id          uuid primary key references auth.users(id) on delete cascade,
    full_name   text not null default '',
    phone       text,
    role        text not null default 'tenant' check (role in ('tenant', 'landlord', 'admin')),
    avatar_path text,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'App-level profile for each auth.users row, including role.';

-- ----------------------------------------------------------------------------
-- listings
-- A house/room posted by a landlord.
-- ----------------------------------------------------------------------------
create table if not exists public.listings (
    id            uuid primary key default gen_random_uuid(),
    landlord_id   uuid not null references public.profiles(id) on delete cascade,
    title         text not null,
    description   text not null default '',
    city          text not null,
    address       text not null,
    price         numeric(12,2) not null check (price >= 0),
    period        text not null default 'month' check (period in ('night', 'week', 'month')),
    property_type text not null check (property_type in ('room', 'house', 'apartment')),
    bedrooms      int not null default 1 check (bedrooms >= 0),
    amenities     text[] not null default '{}',
    status        text not null default 'available' check (status in ('available', 'booked', 'removed')),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

create index if not exists idx_listings_landlord on public.listings(landlord_id);
create index if not exists idx_listings_status_city on public.listings(status, city);

-- ----------------------------------------------------------------------------
-- listing_photos
-- Points at files stored in a Supabase Storage bucket (e.g. "listing-photos").
-- ----------------------------------------------------------------------------
create table if not exists public.listing_photos (
    id           uuid primary key default gen_random_uuid(),
    listing_id   uuid not null references public.listings(id) on delete cascade,
    storage_path text not null,
    sort_order   int not null default 0,
    created_at   timestamptz not null default now()
);

create index if not exists idx_listing_photos_listing on public.listing_photos(listing_id);

-- ----------------------------------------------------------------------------
-- bookings
-- A tenant's request to book a listing.
-- ----------------------------------------------------------------------------
create table if not exists public.bookings (
    id            uuid primary key default gen_random_uuid(),
    listing_id    uuid not null references public.listings(id) on delete cascade,
    tenant_id     uuid not null references public.profiles(id) on delete cascade,
    move_in_date  date,
    message       text,
    status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

create index if not exists idx_bookings_listing on public.bookings(listing_id);
create index if not exists idx_bookings_tenant on public.bookings(tenant_id);
create index if not exists idx_bookings_status on public.bookings(status);

-- ----------------------------------------------------------------------------
-- booking_status_log
-- Audit trail of status changes on a booking.
-- ----------------------------------------------------------------------------
create table if not exists public.booking_status_log (
    id          uuid primary key default gen_random_uuid(),
    booking_id  uuid not null references public.bookings(id) on delete cascade,
    old_status  text,
    new_status  text not null,
    changed_at  timestamptz not null default now()
);

create index if not exists idx_status_log_booking on public.booking_status_log(booking_id);

-- ----------------------------------------------------------------------------
-- subscriptions (RESERVED — Phase 2, not enforced by app logic in v1)
-- Tracks a tenant's subscription to the platform.
-- ----------------------------------------------------------------------------
create table if not exists public.subscriptions (
    id                  uuid primary key default gen_random_uuid(),
    tenant_id           uuid not null references public.profiles(id) on delete cascade,
    status              text not null default 'inactive' check (status in ('inactive', 'active', 'past_due', 'cancelled')),
    current_period_end  timestamptz,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    unique (tenant_id)
);

-- ----------------------------------------------------------------------------
-- payments (RESERVED — Phase 3, not enforced by app logic in v1)
-- Tracks a tenant's payment to a landlord for a confirmed booking.
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
    id          uuid primary key default gen_random_uuid(),
    booking_id  uuid not null references public.bookings(id) on delete cascade,
    amount      numeric(12,2) not null check (amount >= 0),
    status      text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
    paid_at     timestamptz,
    created_at  timestamptz not null default now()
);

create index if not exists idx_payments_booking on public.payments(booking_id);

-- ----------------------------------------------------------------------------
-- updated_at auto-touch trigger (shared)
-- ----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_listings_touch on public.listings;
create trigger trg_listings_touch before update on public.listings
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_bookings_touch on public.bookings;
create trigger trg_bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_subscriptions_touch on public.subscriptions;
create trigger trg_subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- Auto-create a profile row whenever a new auth.users row is created.
-- Role defaults to 'tenant'; the signup form updates it right after signup
-- (see 0003_seed_and_notes.sql for the recommended app-side flow).
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'role', 'tenant')
  );
  return new;
end;
$$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
