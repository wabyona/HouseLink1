// ============================================================================
// HouseLink — Supabase client
// ============================================================================
// Single shared client, imported by every page that needs Supabase.
// Uses the jsDelivr ESM build so pages can load it with a plain
// <script type="module"> — no bundler/build step required.
// ============================================================================

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/**
 * Returns the logged-in user's profile row (id, full_name, role, phone),
 * or null if nobody is logged in.
 */
export async function getCurrentProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, phone")
    .eq("id", user.id)
    .single();

  if (error) {
    console.error("Failed to load profile:", error.message);
    return null;
  }
  return data;
}

/**
 * Redirects to login.html if nobody is logged in, or to index.html if the
 * logged-in user's role doesn't match what the current page requires.
 * Call this at the top of any page that should be gated (dashboards, admin).
 *
 * @param {"tenant"|"landlord"|"admin"} requiredRole
 * @param {string} loginPath - relative path back to login.html from this page
 * @param {string} homePath - relative path back to index.html from this page
 */
export async function requireRole(requiredRole, loginPath = "login.html", homePath = "../index.html") {
  const profile = await getCurrentProfile();
  if (!profile) {
    window.location.href = loginPath;
    return null;
  }
  if (profile.role !== requiredRole) {
    window.location.href = homePath;
    return null;
  }
  return profile;
}
