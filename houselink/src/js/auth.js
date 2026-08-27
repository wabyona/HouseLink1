// ============================================================================
// HouseLink — Auth (login + register)
// ============================================================================

import { supabase } from "./supabaseClient.js";

function showError(el, message) {
  el.textContent = message;
  el.style.display = "block";
}

function hideError(el) {
  el.style.display = "none";
}

/** Where to send someone right after login/signup, based on role. */
function pathForRole(role) {
  switch (role) {
    case "landlord": return "landlord-dashboard.html";
    case "tenant": return "tenant-dashboard.html";
    case "admin": return "admin.html";
    default: return "../index.html";
  }
}

// ---------------------------------------------------------------------------
// Login page
// ---------------------------------------------------------------------------
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("formError");
    hideError(errorEl);

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const submitBtn = loginForm.querySelector("button[type=submit]");
    submitBtn.disabled = true;
    submitBtn.textContent = "Logging in…";

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      showError(errorEl, error.message);
      submitBtn.disabled = false;
      submitBtn.textContent = "Log in";
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .single();

    if (profileError) {
      showError(errorEl, "Logged in, but couldn't load your profile. Please try again.");
      submitBtn.disabled = false;
      submitBtn.textContent = "Log in";
      return;
    }

    window.location.href = pathForRole(profile.role);
  });
}

// ---------------------------------------------------------------------------
// Register page
// ---------------------------------------------------------------------------
const registerForm = document.getElementById("registerForm");
if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("formError");
    hideError(errorEl);

    const fullName = document.getElementById("fullName").value.trim();
    const email = document.getElementById("email").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const password = document.getElementById("password").value;
    const role = registerForm.querySelector('input[name="role"]:checked').value;

    const submitBtn = registerForm.querySelector("button[type=submit]");
    submitBtn.disabled = true;
    submitBtn.textContent = "Creating account…";

    // full_name and role are read by the handle_new_user() trigger
    // (0001_init_schema.sql) to populate the profiles row automatically.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role, phone } },
    });

    if (error) {
      showError(errorEl, error.message);
      submitBtn.disabled = false;
      submitBtn.textContent = "Create account";
      return;
    }

    // If email confirmation is required (default Supabase setting), there's
    // no session yet — tell the person to check their inbox instead of
    // redirecting into a page that needs a logged-in session.
    if (!data.session) {
      errorEl.style.color = "var(--moss)";
      showError(errorEl, "Account created — check your email to confirm before logging in.");
      submitBtn.textContent = "Check your email";
      return;
    }

    window.location.href = pathForRole(role);
  });
}

/** Call from any page with a "Log out" button/link with id="logoutBtn". */
export function wireLogoutButton(redirectPath = "index.html") {
  const btn = document.getElementById("logoutBtn");
  if (!btn) return;
  btn.addEventListener("click", async (e) => {
    e.preventDefault();
    await supabase.auth.signOut();
    window.location.href = redirectPath;
  });
}
