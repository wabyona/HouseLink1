// ============================================================================
// HouseLink — Bookings
// ============================================================================
// Approving/rejecting/cancelling only ever changes bookings.status — the
// listing status flip and the auto-rejection of competing requests happen
// automatically via the trigger in 0003_booking_workflow.sql, not here.
// ============================================================================

import { supabase, getCurrentProfile } from "./supabaseClient.js";

/**
 * Wires the "Request to book" button on listing-detail.html.
 * Requires the tenant to be logged in; sends them to login.html otherwise.
 */
export function wireBookButton() {
  const bookBtn = document.getElementById("bookBtn");
  if (!bookBtn) return;

  bookBtn.addEventListener("click", async () => {
    const profile = await getCurrentProfile();
    if (!profile) {
      window.location.href = "login.html";
      return;
    }
    if (profile.role !== "tenant") {
      alert("Only tenant accounts can request bookings.");
      return;
    }

    const listingId = bookBtn.dataset.listingId;
    const moveInInput = document.getElementById("moveInDate");
    const messageInput = document.getElementById("bookingMessage");

    bookBtn.disabled = true;
    bookBtn.textContent = "Sending request…";

    const { error } = await supabase.from("bookings").insert({
      listing_id: listingId,
      tenant_id: profile.id,
      move_in_date: moveInInput ? moveInInput.value || null : null,
      message: messageInput ? messageInput.value || null : null,
    });

    if (error) {
      alert(`Couldn't send your request: ${error.message}`);
      bookBtn.disabled = false;
      bookBtn.textContent = "Request to book";
      return;
    }

    bookBtn.textContent = "Request sent ✓";
  });
}

/** Tenant dashboard: loads the logged-in tenant's own bookings. */
export async function loadTenantBookings(tenantId) {
  const { data, error } = await supabase
    .from("bookings")
    .select("id, status, move_in_date, created_at, listings(title, city, price, period)")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error.message);
    return [];
  }
  return data;
}

/** Tenant dashboard: cancel one of your own pending requests. */
export async function cancelBooking(bookingId) {
  const { error } = await supabase
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("id", bookingId)
    .eq("status", "pending"); // RLS also enforces this, this is a friendly guard
  return { error };
}

/** Landlord dashboard: loads pending + recent bookings across all of the landlord's listings. */
export async function loadLandlordBookings() {
  const { data, error } = await supabase
    .from("bookings")
    .select("id, status, move_in_date, message, created_at, tenant_id, listing_id, profiles(full_name, phone), listings(title)")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error.message);
    return [];
  }
  return data;
}

/** Landlord dashboard: approve or reject a request on one of your own listings. */
export async function decideBooking(bookingId, decision) {
  // decision: "approved" | "rejected"
  const { error } = await supabase
    .from("bookings")
    .update({ status: decision })
    .eq("id", bookingId);
  return { error };
}
