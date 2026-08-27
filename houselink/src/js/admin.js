// ============================================================================
// HouseLink — Admin
// ============================================================================
// Reads (listing users/listings) work directly against Supabase because the
// is_admin() RLS policies already grant the admin role full SELECT access.
// Privileged writes (suspending a login, force-removing a listing as a
// moderation action) go through the Worker API instead, because suspending
// an auth user requires the Supabase service_role key — which must never
// reach the browser. See workers/api/index.js.
// ============================================================================

import { supabase } from "./supabaseClient.js";
import { WORKER_API_URL } from "./config.js";

export async function loadAllUsers() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, phone, created_at")
    .order("created_at", { ascending: false });
  if (error) { console.error(error.message); return []; }
  return data;
}

export async function loadAllListings() {
  const { data, error } = await supabase
    .from("listings")
    .select("id, title, city, status, landlord_id, profiles(full_name)")
    .order("created_at", { ascending: false });
  if (error) { console.error(error.message); return []; }
  return data;
}

export async function loadPlatformStats() {
  const [{ count: userCount }, { count: listingCount }, { count: bookingCount }] = await Promise.all([
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("listings").select("*", { count: "exact", head: true }),
    supabase.from("bookings").select("*", { count: "exact", head: true }),
  ]);
  return { userCount: userCount ?? 0, listingCount: listingCount ?? 0, bookingCount: bookingCount ?? 0 };
}

/** Calls the Worker's admin endpoint (needs the caller's session token, checked server-side). */
async function callAdminApi(path, body) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${WORKER_API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    return { error: text || `Request failed (${res.status})` };
  }
  return { error: null };
}

export async function suspendUser(userId) {
  return callAdminApi("/admin/suspend-user", { userId });
}

export async function forceRemoveListing(listingId) {
  return callAdminApi("/admin/remove-listing", { listingId });
}
