// ============================================================================
// HouseLink — Listings (public browse + detail)
// ============================================================================

import { supabase } from "./supabaseClient.js";
import { initDetailMap } from "./maps.js";

const TYPE_ICONS = {
  house: `<path d="M3 11L12 4L21 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 10V19H10V14H14V19H19V10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  room: `<rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2"/><path d="M9 4V20" stroke="currentColor" stroke-width="2"/>`,
  apartment: `<rect x="5" y="3" width="14" height="18" rx="1.5" stroke="currentColor" stroke-width="2"/><path d="M9 8H10M14 8H15M9 12H10M14 12H15M9 16H10M14 16H15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
};

const GRADIENTS = [
  "linear-gradient(135deg,#CBB491,#9B845F)",
  "linear-gradient(135deg,#B7C4B1,#7C917A)",
  "linear-gradient(135deg,#C9B7C6,#8F7A93)",
  "linear-gradient(135deg,#D3C2A0,#A88B5E)",
  "linear-gradient(135deg,#BFCBD6,#84939F)",
  "linear-gradient(135deg,#D6C3B6,#A9855F)",
];

function formatPrice(price, period) {
  const n = Number(price).toLocaleString("en-UG");
  const unit = period === "night" ? "night" : period === "week" ? "wk" : "mo";
  return `${n} <span>UGX / ${unit}</span>`;
}

function listingCardHTML(listing, index, detailPathPrefix = "pages/") {
  const gradient = GRADIENTS[index % GRADIENTS.length];
  const icon = TYPE_ICONS[listing.property_type] || TYPE_ICONS.house;
  const statusClass = listing.status === "booked" ? "booked" : "available";
  const statusLabel = listing.status === "booked" ? "Booked" : "Available";

  return `
    <div class="col-12 col-sm-6 col-lg-4">
      <div class="listing-card">
        <div class="listing-photo" style="background:${gradient};">
          <div class="keyfob" title="${listing.property_type}">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${icon}</svg>
          </div>
          <span class="status-stamp ${statusClass}">${statusLabel}</span>
        </div>
        <div class="listing-body">
          <h3>${listing.title}</h3>
          <div class="listing-meta">${listing.city} <span class="dot"></span> ${capitalize(listing.property_type)} <span class="dot"></span> ${listing.bedrooms} bd</div>
          <div class="listing-footer">
            <div class="listing-price">${formatPrice(listing.price, listing.period)}</div>
            <a href="${detailPathPrefix}listing-detail.html?id=${listing.id}" class="listing-link">View →</a>
          </div>
        </div>
      </div>
    </div>`;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Fetches available listings, optionally filtered — shared by the grid and the map view. */
export async function fetchAvailableListings({ city, propertyType, maxPrice } = {}) {
  let query = supabase
    .from("listings")
    .select("id, title, city, price, period, property_type, bedrooms, status, latitude, longitude")
    .eq("status", "available")
    .order("created_at", { ascending: false });

  if (city) query = query.eq("city", city);
  if (propertyType) query = query.eq("property_type", propertyType);
  if (maxPrice) query = query.lte("price", maxPrice);

  const { data, error } = await query;
  if (error) {
    console.warn("Could not load live listings (showing demo data instead):", error.message);
    return null;
  }
  return data;
}

/**
 * Loads available listings into #listingsGrid on index.html.
 * Leaves the static demo cards in place if the query fails (e.g. Supabase
 * keys not configured yet) so the page never looks broken during setup.
 */
export async function loadListingsGrid(filters = {}) {
  const grid = document.getElementById("listingsGrid");
  if (!grid) return;

  const data = await fetchAvailableListings(filters);
  if (data === null) return; // query failed — demo cards stay as-is

  const countEl = document.querySelector(".section-head .count");
  const headingEl = document.querySelector(".section-head h2");

  if (data.length === 0) {
    grid.innerHTML = `<p class="text-muted">No listings match yet — check back soon.</p>`;
    if (headingEl) headingEl.textContent = "No places available right now";
    if (countEl) countEl.textContent = "";
    return;
  }

  grid.innerHTML = data.map((l, i) => listingCardHTML(l, i, "pages/")).join("");
  if (headingEl) headingEl.textContent = `${data.length} places waiting for a tenant`;
  if (countEl) countEl.textContent = "Sorted by newest first";
}

/** Wires the search bar on index.html to loadListingsGrid(). */
export function wireSearchForm() {
  const form = document.querySelector(".hl-searchbar");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const [citySelect, typeSelect] = form.querySelectorAll("select");
    const city = citySelect.value === "Any city" ? undefined : citySelect.value;
    const propertyType = typeSelect.value === "Any type" ? undefined : typeSelect.value.toLowerCase();
    loadListingsGrid({ city, propertyType });
  });
}

// ---------------------------------------------------------------------------
// Landlord-facing CRUD (used by landlord-dashboard.html)
// ---------------------------------------------------------------------------

/** Loads every listing owned by the given landlord, regardless of status. */
export async function loadLandlordListings(landlordId) {
  const { data, error } = await supabase
    .from("listings")
    .select("id, title, city, price, period, property_type, bedrooms, status, created_at")
    .eq("landlord_id", landlordId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error.message);
    return [];
  }
  return data;
}

/** Creates a new listing owned by the given landlord. */
export async function createListing(landlordId, fields) {
  const { data, error } = await supabase
    .from("listings")
    .insert({ landlord_id: landlordId, status: "available", ...fields })
    .select()
    .single();
  return { data, error };
}

/** Updates fields on a listing the caller owns (RLS enforces ownership). */
export async function updateListing(listingId, fields) {
  const { error } = await supabase.from("listings").update(fields).eq("id", listingId);
  return { error };
}

/** Soft-removes a listing per FR-2.3 — sets status rather than deleting the row. */
export async function removeListing(listingId) {
  const { error } = await supabase.from("listings").update({ status: "removed" }).eq("id", listingId);
  return { error };
}

/**
 * Loads a single listing (by ?id= query param) into the listing-detail page.
 * Expects elements with ids: detailTitle, detailMeta, detailDescription,
 * detailPrice, detailStatus, detailPhotos, bookBtn.
 */
export async function loadListingDetail() {
  const container = document.getElementById("listingDetail");
  if (!container) return;

  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) {
    container.innerHTML = `<p class="text-muted">No listing specified.</p>`;
    return;
  }

  const { data: listing, error } = await supabase
    .from("listings")
    .select("*, listing_photos(storage_path, sort_order)")
    .eq("id", id)
    .single();

  if (error || !listing) {
    container.innerHTML = `<p class="text-muted">This listing couldn't be found — it may have been removed.</p>`;
    return;
  }

  document.getElementById("detailTitle").textContent = listing.title;
  document.getElementById("detailMeta").textContent = `${listing.city} · ${capitalize(listing.property_type)} · ${listing.bedrooms} bd`;
  document.getElementById("detailDescription").textContent = listing.description || "No description provided yet.";
  document.getElementById("detailPrice").innerHTML = formatPrice(listing.price, listing.period);

  const statusEl = document.getElementById("detailStatus");
  statusEl.textContent = listing.status === "booked" ? "Booked" : "Available";
  statusEl.className = `status-stamp ${listing.status === "booked" ? "booked" : "available"}`;

  const bookBtn = document.getElementById("bookBtn");
  if (bookBtn) {
    bookBtn.dataset.listingId = listing.id;
    if (listing.status !== "available") {
      bookBtn.disabled = true;
      bookBtn.textContent = "No longer available";
    }
  }

  initDetailMap("detailMap", listing.latitude, listing.longitude, listing.title);
}
