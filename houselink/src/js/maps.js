// ============================================================================
// HouseLink — Maps (OpenStreetMap via Leaflet.js — free, no API key needed)
// ============================================================================
// Three modes, all sharing one lazy-loaded Leaflet instance:
//   initPickerMap  — landlord drops/drags a pin when creating a listing
//   initDetailMap  — shows one listing's pin on listing-detail.html
//   initBrowseMap  — shows every available listing's pin on index.html
//
// Uses OpenStreetMap's standard tile server, which is free for reasonable
// usage with no signup, no API key, and no billing account. Attribution to
// OpenStreetMap contributors is required by their license and is included
// on every map below — don't remove it.
// ============================================================================

const DEFAULT_CENTER = [0.3476, 32.5825]; // Kampala — used only when nothing better to center on
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

let loadPromise = null;

/** Loads Leaflet's CSS + JS from cdnjs exactly once, no matter how many maps use it. */
function loadLeaflet() {
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    const cssHref = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
    if (!document.querySelector(`link[href="${cssHref}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = cssHref;
      document.head.appendChild(link);
    }

    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    script.async = true;
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error("Failed to load the map library."));
    document.head.appendChild(script);
  });

  return loadPromise;
}

function newMap(el, center, zoom) {
  const map = window.L.map(el).setView(center, zoom);
  window.L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
  return map;
}

/**
 * Landlord's pin-drop picker for the "new listing" form.
 * Click anywhere on the map to place a pin; drag it to fine-tune.
 * Calls onPick(lat, lng) every time the pin moves.
 */
export async function initPickerMap(containerId, { onPick, initialLat, initialLng } = {}) {
  const el = document.getElementById(containerId);
  if (!el) return null;

  let L;
  try {
    L = await loadLeaflet();
  } catch (err) {
    el.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem; padding:1rem;">${err.message}</p>`;
    return null;
  }

  const hasInitial = initialLat != null && initialLng != null;
  const center = hasInitial ? [Number(initialLat), Number(initialLng)] : DEFAULT_CENTER;
  const map = newMap(el, center, hasInitial ? 15 : 12);

  let marker = hasInitial ? L.marker(center, { draggable: true }).addTo(map) : null;
  if (marker) {
    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      onPick?.(pos.lat, pos.lng);
    });
  }

  map.on("click", (e) => {
    const { lat, lng } = e.latlng;
    if (marker) {
      marker.setLatLng([lat, lng]);
    } else {
      marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onPick?.(pos.lat, pos.lng);
      });
    }
    onPick?.(lat, lng);
  });

  return map;
}

/** Shows a single fixed pin for one listing on listing-detail.html. */
export async function initDetailMap(containerId, lat, lng, title) {
  const el = document.getElementById(containerId);
  if (!el) return;

  if (lat == null || lng == null) {
    el.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem; padding:1rem;">The landlord hasn't pinned an exact location for this listing yet.</p>`;
    return;
  }

  let L;
  try {
    L = await loadLeaflet();
  } catch (err) {
    el.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem; padding:1rem;">${err.message}</p>`;
    return;
  }

  const center = [Number(lat), Number(lng)];
  const map = newMap(el, center, 15);
  L.marker(center).addTo(map).bindPopup(title || "");
}

/**
 * Shows every available listing with a pin on index.html's map view.
 * Clicking a marker's popup link navigates to that listing's detail page.
 */
export async function initBrowseMap(containerId, listings) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const withLocation = listings.filter((l) => l.latitude != null && l.longitude != null);

  if (withLocation.length === 0) {
    el.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem; padding:1rem;">No listings have a pinned location yet.</p>`;
    return;
  }

  let L;
  try {
    L = await loadLeaflet();
  } catch (err) {
    el.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem; padding:1rem;">${err.message}</p>`;
    return;
  }

  const map = newMap(el, DEFAULT_CENTER, 12);
  const bounds = [];

  withLocation.forEach((l) => {
    const pos = [Number(l.latitude), Number(l.longitude)];
    const marker = L.marker(pos).addTo(map);
    marker.bindPopup(`<strong>${l.title}</strong><br><a href="pages/listing-detail.html?id=${l.id}">View listing →</a>`);
    bounds.push(pos);
  });

  if (bounds.length > 1) map.fitBounds(bounds, { padding: [30, 30] });
  else map.setView(bounds[0], 15);
}
