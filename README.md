# BusyGym

An independent companion app for Hevy that keeps your training moving when the gym is packed.

- **Live App:** [https://busygym.harrys-lab.com](https://busygym.harrys-lab.com) (includes instant **Try Demo** with no sign-in required, or **Connect with Hevy** with no Hevy Pro required)
- **Privacy & Data Handling:** [https://busygym.harrys-lab.com/privacy](https://busygym.harrys-lab.com/privacy)

## Screenshots

![BusyGym Swap Notes](docs/screenshots/01_swap_notes_desktop.png)

![BusyGym Adapt Routine](docs/screenshots/03_adapt_routine_desktop.png)

## What It Does

- **Backup Swaps & Weight Estimates (Swap Notes):** Analyzes your personal Hevy workout history with Polars to recommend biomechanically equivalent swaps on open equipment, sized to your actual strength:
  - **Tier 1 (Direct History):** Time-decayed Epley e1RM (90-day half-life, warm-up sets excluded) projected to your routine's exact rep range.
  - **Tier 2 (Biomechanical Transfer):** Pattern-specific equipment transfer ratios with a conservative 6% familiarity buffer for backups you have never logged.
  - **Gym Weight Limits & Increments:** Rounds weights to loadable plate/stack steps and Hevy's combined-total bilateral dumbbell convention (`~64 kg (32/ea)`). Configure your gym's heaviest dumbbell per hand and custom increments in Settings; swaps heavier than your max dumbbell automatically cap at the ceiling and scale reps upward.
- **Non-Destructive Pinned Notes Sync:** Writes compact, time-invariant swap blocks inside bounded `--- BusyGym Swaps ---` / `--- /BusyGym ---` delimiters with a line-by-line diff preview modal before writing, leaving personal notes untouched with one-click cleanup.
- **Shareable Cheat Sheet:** Exports a client-side 1080px PNG card or `1080x1920` 9:16 story image (Dark/Light), native share sheet, or plain-text copy of your routine's backup lifts.
- **Quick Swap Lookup:** Search any exercise in the catalog for instant backup weights even with no saved routines.
- **Adapt Routine (Equipment-Outage Planner):** Rework a routine around unavailable equipment (No Barbells, Cable Tower Taken, Machines Packed, Dumbbells Only / Hotel Gym, or individual stations) with per-exercise Swap/Keep controls and alternative cycling:
  - **Save New Copy (Default):** Saves an adapted fallback routine into a `BusyGym Backups` folder while leaving your original routine untouched.
  - **Temporary In-Place Swap:** Saves a backup snapshot and updates your routine in place (no extra routine slots, built for Hevy Free's 4-routine cap) with `Copy Original Backup`, **1-Tap Restore**, or automatic restoration once you log the workout.
- **Webhook Auto-Refresh & Auto-Restore:** Verifies `Hevy-Signature` HMAC-SHA256 payloads on `workout.created` events, responds immediately with HTTP `200 OK`, and enqueues processing onto Google Cloud Tasks (calling an OIDC-verified internal worker endpoint, with FastAPI `BackgroundTasks` fallback in local dev) to cache the workout, restore active temporary swaps, and refresh backup weights.
- **Interactive Demo Mode:** Isolated per-session sandbox (no sign-in required) with a 3-step walkthrough over sample Hevy history.

## Privacy & Security

- **No cross-user aggregation or AI training:** Weight estimates run strictly on your own Hevy history using Polars.
- **Encrypted OAuth tokens at rest:** Hevy OAuth 2.0 tokens are Fernet-encrypted at rest (`enc:v1:`) with per-user locking for single-use rotating refresh tokens and secrets stored in GCP Secret Manager.
- **Hardened & reversible:** Cloudflare-aware per-IP rate limiting (`CF-Connecting-IP`), optional `X-Origin-Verify` header enforcement, same-origin CSRF guard, OIDC-authenticated webhook worker, isolated per-session Demo Mode, one-click BusyGym block removal, and full account/data deletion from Settings.

## Tech Stack

- **Backend:** Python 3.14, FastAPI, SQLModel, Alembic, psycopg 3, Polars, httpx, cryptography (`uv`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4 (`bun`)
- **Database:** Neon Serverless Postgres (AWS `us-west-2`) in production; local SQLite in development
- **Cloud & CI/CD:** Google Cloud Run (`us-west1`, scale-to-zero, `--no-default-url`), Google Cloud Tasks, GCP Secret Manager, Artifact Registry, Cloudflare DNS/Proxy, GitHub Actions (keyless Workload Identity Federation)

## Local Development

1. Copy `.env.example` to `.env` and fill in `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, and `SESSION_SECRET` from `https://developers.hevy.com/apps`.
2. Start the backend (uses local SQLite and `BackgroundTasks` automatically):
   ```bash
   uv sync --project backend
   uv run --directory backend uvicorn app.main:app --reload --port 8000
   ```
3. Start the frontend:
   ```bash
   bun install --cwd frontend
   bun run --cwd frontend dev
   ```
4. Open `http://localhost:5173`. Connect your Hevy account via OAuth or explore immediately with **Try Demo**.

## Testing & Verification

```bash
# Backend tests (override both DB env vars to stay isolated from local busygym.db and Neon)
DATABASE_URL=sqlite:////tmp/busygym_pytest.db DATABASE_URL_UNPOOLED="" uv run --directory backend pytest -v

# Python lint & typecheck (backend + scripts)
uv run --project backend ruff check .
uv run --project backend ty check

# Frontend lint, format check, typecheck & production build
bun run --cwd frontend check
bun run --cwd frontend build

# Refresh Demo Mode screenshots in docs/screenshots/
uv run --project backend scripts/capture_screenshots.py
```

## Database Migrations & Deployment

- Pushes and PRs to `main` run backend `pytest`, `ruff`, `ty`, and frontend Biome + TypeScript + Vite build checks via `.github/workflows/deploy.yml`.
- Production deploys trigger explicitly on semver tags (`git tag -a v0.4.0 -m "Release v0.4.0" && git push origin main v0.4.0`) or manual **Run workflow** (`workflow_dispatch`) in GitHub Actions. `APP_VERSION` is derived from the git tag.
- Each release builds the container image on GitHub Actions, pushes to GCP Artifact Registry, updates and runs the `busygym-migrate` Cloud Run Job (`alembic -c /app/backend/alembic.ini upgrade head`), deploys the new Cloud Run revision, and smoke-tests `/api/health`.
- When changing SQLModel tables in `backend/app/db/models.py`, generate and review a new Alembic migration locally before releasing:
  ```bash
  DATABASE_URL=sqlite:////tmp/alembic_tmp.db DATABASE_URL_UNPOOLED="" uv run --directory backend alembic revision --autogenerate -m "describe change"
  rm -f /tmp/alembic_tmp.db
  ```

## Disclaimer

BusyGym is an independent companion app built with the Hevy API and is not affiliated with, sponsored by, or endorsed by Hevy Studios, S.L.
