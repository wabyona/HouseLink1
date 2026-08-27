-- ============================================================================
-- HouseLink — Add location coordinates to listings (v1.1)
-- ============================================================================
-- Adds latitude/longitude so listings can be pin-dropped on a map by the
-- landlord and displayed on both the listing detail page and a browse map.
-- Nullable: existing listings without a pin still work everywhere else,
-- they simply won't appear on map views until a landlord sets a location.
-- ============================================================================

alter table public.listings
  add column if not exists latitude  numeric(9,6),
  add column if not exists longitude numeric(9,6);

comment on column public.listings.latitude is 'Landlord-picked pin latitude, set via the map picker in the listing form.';
comment on column public.listings.longitude is 'Landlord-picked pin longitude, set via the map picker in the listing form.';

-- Useful if the browse map ever needs a bounding-box query (e.g. "listings
-- currently visible on screen") rather than loading every listing at once.
create index if not exists idx_listings_lat_lng on public.listings(latitude, longitude);
