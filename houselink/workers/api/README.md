# HouseLink — Worker API

Handles the actions that need a secret key: admin user suspension, admin listing
force-removal, and transactional email. Everything else talks to Supabase
directly from the frontend under Row Level Security.

## Deploy

```bash
cd workers/api
npm install -g wrangler   # if not already installed
wrangler login
wrangler secret put SUPABASE_SERVICE_ROLE_KEY   # paste when prompted
wrangler secret put RESEND_API_KEY              # paste when prompted
wrangler deploy
```

After deploying, copy the `*.workers.dev` URL wrangler prints out into
`src/js/config.js` as `WORKER_API_URL`.

## Endpoints
- `POST /admin/suspend-user` — body `{ userId }`, requires `Authorization: Bearer <supabase access token>` of a logged-in admin
- `POST /admin/remove-listing` — body `{ listingId }`, same auth requirement
- `POST /send-email` — body `{ to, subject, html }`, used for booking notifications

## Local development
```bash
wrangler dev
```
This runs the Worker on `localhost:8787`. Point `WORKER_API_URL` at that
during local testing, then switch back to the deployed URL for production.
