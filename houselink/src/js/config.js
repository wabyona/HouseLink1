// ============================================================================
// HouseLink — Supabase config
// ============================================================================
// Fill these in from your Supabase project: Project Settings -> API
// SUPABASE_ANON_KEY is safe to ship to the browser — it's protected by the
// Row Level Security policies in supabase/migrations/0002_rls_policies.sql.
// NEVER put the service_role key here or anywhere in src/ — that one only
// ever lives as a Cloudflare Worker secret (see workers/api/wrangler.toml).
// ============================================================================

export const SUPABASE_URL = "https://tvklyejryxxtvhynliid.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_rn8W_0D0RWU58ju7GxX-RQ_gmde3vSu";

// Base URL of the deployed Cloudflare Worker API (send-email, admin actions).
// Point this at your Worker's URL once it's deployed (Section 11 of the docs).
export const WORKER_API_URL = "https://cold-recipe-25eb.houselinkapp.workers.dev/";

// No Maps API key needed — maps.js uses OpenStreetMap via Leaflet.js, which
// is free with no signup, no API key, and no billing account required.
