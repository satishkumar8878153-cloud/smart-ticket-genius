# Public demo deployment

Goal: one stable public link to share with passengers and partners
(RailCore asked for a demo link on 2026-12-17).

## Frontend (pick one)

### Option A — Lovable publish (fastest, repo is Lovable-connected)
1. Open the project in Lovable.
2. Click Publish / Update so the latest `main` is live.
3. Copy the public URL and add it to the GitHub repo "About" website field.

### Option B — Cloudflare (build target is already Cloudflare via Nitro)
1. `bun install && bun run build`
2. Deploy the `.output` build with Wrangler / Cloudflare Pages.
3. Set the frontend env vars below in the Cloudflare dashboard.

Frontend env vars:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_FASTAPI_URL` — public URL of the backend below

## Backend (FastAPI, e.g. Render)
- Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT` (from `backend/`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`),
  optional `GEMINI_API_KEY`, `ALLOWED_ORIGINS` set to the frontend URL.
- Never commit real keys; set them in the host dashboard only.

## Smoke test after deploy
1. `GET /health` returns ok with honest live-data status.
2. `GET /stations/resolve?q=Patna` returns station matches.
3. `POST /smart-search` for Patna -> Mumbai returns timetable trains and
   nearby-station options, with live availability labelled unavailable
   until a live provider is connected.
4. Open the frontend, run the same search, confirm results render.

## After it is live
- Put the URL in the GitHub repo About section and README.
- Send it to RailCore (hi@railcore.tech) in the open-source Starter thread.
- Use it in the WhatsApp demo message.
