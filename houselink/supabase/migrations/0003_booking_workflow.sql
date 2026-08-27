-- ============================================================================
-- HouseLink — Booking Workflow Automation (v1)
-- ============================================================================
-- Implements FR-4.4 / FR-2.5 / FR-2.6 from the requirements doc:
--   - Log every status change on a booking
--   - When a booking is approved: flip the listing to 'booked' and
--     auto-reject every other pending request on that listing
--   - When an approved booking is later cancelled: flip the listing
--     back to 'available'
-- Doing this in a trigger (not app code) means it holds even if a request
-- comes from a Worker, the SQL editor, or a future mobile client.
-- ============================================================================

create or replace function public.handle_booking_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Always log the transition.
  if old.status is distinct from new.status then
    insert into public.booking_status_log (booking_id, old_status, new_status)
    values (new.id, old.status, new.status);
  end if;

  -- Booking just got approved.
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.listings
      set status = 'booked'
      where id = new.listing_id;

    update public.bookings
      set status = 'rejected'
      where listing_id = new.listing_id
        and id <> new.id
        and status = 'pending';
  end if;

  -- A previously approved booking is being cancelled -> free up the listing.
  if new.status = 'cancelled' and old.status = 'approved' then
    update public.listings
      set status = 'available'
      where id = new.listing_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_booking_status_change on public.bookings;
create trigger trg_booking_status_change
  after update of status on public.bookings
  for each row execute function public.handle_booking_status_change();

-- Also log the initial 'pending' state when a booking is first created,
-- so the audit trail has a clear starting point.
create or replace function public.log_booking_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.booking_status_log (booking_id, old_status, new_status)
  values (new.id, null, new.status);
  return new;
end;
$$;

drop trigger if exists trg_booking_created_log on public.bookings;
create trigger trg_booking_created_log
  after insert on public.bookings
  for each row execute function public.log_booking_created();
