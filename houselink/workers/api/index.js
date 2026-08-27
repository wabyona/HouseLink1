// ============================================================================
// HouseLink — Worker API
// ============================================================================
// Handles the handful of things that must NOT run in the browser because
// they need a secret key:
//   POST /admin/suspend-user     — ban a user's login (needs service_role)
//   POST /admin/remove-listing   — force-remove a listing as admin
//   POST /send-email             — transactional email via Resend
//
// Every /admin/* route re-checks the caller's role server-side using their
// access token — it never trusts a client-side "I'm an admin" claim.
// ============================================================================

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*", // tighten to your Pages domain before going live
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === "/admin/suspend-user" && request.method === "POST") {
        return await handleSuspendUser(request, env);
      }
      if (url.pathname === "/admin/remove-listing" && request.method === "POST") {
        return await handleRemoveListing(request, env);
      }
      if (url.pathname === "/send-email" && request.method === "POST") {
        return await handleSendEmail(request, env);
      }
      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: err.message || "Internal error" }, 500);
    }
  },
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

/** Verifies the caller's Supabase session token and confirms they're an admin. */
async function requireAdmin(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.replace("Bearer ", "");
  if (!token) return { ok: false, response: json({ error: "Missing auth token" }, 401) };

  // Look up the calling user via their access token.
  const userRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY },
  });
  if (!userRes.ok) return { ok: false, response: json({ error: "Invalid session" }, 401) };
  const user = await userRes.json();

  // Confirm their profile role is admin, using the service_role key (bypasses RLS).
  const profileRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=role`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } }
  );
  const rows = await profileRes.json();
  if (!rows[0] || rows[0].role !== "admin") {
    return { ok: false, response: json({ error: "Admin role required" }, 403) };
  }
  return { ok: true, userId: user.id };
}

async function handleSuspendUser(request, env) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.response;

  const { userId } = await request.json();
  if (!userId) return json({ error: "userId required" }, 400);

  // Supabase Auth admin API: ban the user (requires service_role).
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ban_duration: "8760h" }), // effectively indefinite (1 year, renewable)
  });

  if (!res.ok) return json({ error: await res.text() }, 500);
  return json({ ok: true });
}

async function handleRemoveListing(request, env) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return auth.response;

  const { listingId } = await request.json();
  if (!listingId) return json({ error: "listingId required" }, 400);

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/listings?id=eq.${listingId}`, {
    method: "PATCH",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({ status: "removed" }),
  });

  if (!res.ok) return json({ error: await res.text() }, 500);
  return json({ ok: true });
}

/**
 * Sends a transactional email via Resend. Intended to be called from a
 * Postgres webhook / Supabase Database Webhook on booking_status_log inserts,
 * or directly from the frontend for now during early testing.
 */
async function handleSendEmail(request, env) {
  const { to, subject, html } = await request.json();
  if (!to || !subject || !html) return json({ error: "to, subject, html are required" }, 400);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM || "HouseLink <notifications@yourdomain.com>",
      to,
      subject,
      html,
    }),
  });

  if (!res.ok) return json({ error: await res.text() }, 500);
  return json({ ok: true });
}
