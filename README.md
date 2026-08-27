# HouseLink — Full Project Package

Everything for local testing is in this one folder. Preserve this exact structure —
several files reference each other with relative paths (`../css/...`, `../js/...`).

## Where your Supabase keys go
1. `src/js/config.js` — set `SUPABASE_URL` and `SUPABASE_ANON_KEY`
2. `workers/api/wrangler.toml` — set `SUPABASE_URL` and `SUPABASE_ANON_KEY` under `[vars]`
   (the `service_role` key and Resend key are never put in a file — see `workers/api/README.md`)

## Run it locally
Open `src/index.html` directly, or better, serve the `src/` folder so ES module
imports work reliably in every browser:
```bash
cd src
python3 -m http.server 8000
```
Then visit `http://localhost:8000`.

## Database
Run the three files in `supabase/migrations/` **in order** against your Supabase
project — see `supabase/README.md` for the exact steps (SQL editor or CLI).

## Docs in this package
- `HouseLink-Documentation.md` — original requirements & architecture doc
- `HouseLink-Project-Reference.md` — full Discovery → Design → Acquire → Deliver history and current status/checklists
- `supabase/README.md` — migration + admin account setup
- `workers/api/README.md` — Worker deployment steps

## Folder structure
```
houselink/
├── HouseLink-Documentation.md
├── HouseLink-Project-Reference.md
├── src/                    # frontend — open src/index.html to test
│   ├── index.html
│   ├── css/
│   ├── js/                 # config.js is where your keys go
│   └── pages/
├── supabase/
│   └── migrations/         # run these 3 files in order, in the SQL editor
└── workers/api/            # deploy later, once local testing works
```
