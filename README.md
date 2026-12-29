# BusyGym

An independent companion app for Hevy that keeps your training moving when the gym is packed.

- **Live App:** [https://busygym.harrys-lab.com](https://busygym.harrys-lab.com) (includes instant **Try Demo** with no sign-in required, or **Connect with Hevy** with no Hevy Pro required)
- **Privacy & Data Handling:** [https://busygym.harrys-lab.com/privacy](https://busygym.harrys-lab.com/privacy)

## What It Does

- **Calibrated Backup Swaps (Swap Notes):** Analyzes your personal Hevy workout history with Polars to recommend biomechanically equivalent swaps using different equipment, calibrated to your actual strength:
  - **Tier 1 (Direct History):** Time-decayed Epley e1RM (90-day half-life, warm-up sets excluded) projected to your routine's exact rep range.
  - **Tier 2 (Biomechanical Transfer):** Pattern-specific equipment transfer ratios with a conservative 6% familiarity buffer for backups you have never logged.
  - **Real Gym Increments:** Rounds weights to loadable increments (barbell, machine/cable stacks, and Hevy's combined-total bilateral dumbbell convention such as `~64 kg (32/ea)`).
- **Non-Destructive Pinned Notes Sync:** Writes compact, time-invariant swap blocks inside clearly bounded `--- BusyGym Swaps ---` / `--- /BusyGym ---` delimiters with a line-by-line diff preview modal before writing, leaving all personal notes intact and supporting one-click cleanup.
- **Quick Swap Lookup:** Search any exercise in the catalog for instant calibrated backups even with zero saved routines.
- **Adapt Routine (Equipment-Outage Planner):** Rework a routine around unavailable equipment (No Cables, No Squat Rack, Dumbbells Only, Hotel Gym, or custom toggles) with per-exercise Swap/Keep controls and alternative cycling:
  - **Temporary In-Place Swap:** Snapshots your routine and updates it in place (0 extra routine slots, safe for Hevy's Free-tier 4-routine cap) with **1-Tap Restore** or automatic restoration once you log the workout.
  - **Save New Copy:** Optionally pushes an adapted fallback into a `BusyGym Backups` folder in Hevy.
- **Webhook Auto-Refresh & Auto-Restore:** Verifies `Hevy-Signature` HMAC-SHA256 payloads on `workout.created` events, responds immediately with HTTP `200 OK`, and enqueues processing onto Google Cloud Tasks (calling an OIDC-verified internal worker endpoint, with FastAPI `BackgroundTasks` fallback in local dev) to cache the workout, restore active temporary swaps, and refresh swap weights.

## Privacy & Security

- **Zero cross-user aggregation & zero AI training:** Deterministic Polars math runs strictly on your own Hevy history.
- **Encrypted OAuth tokens at rest:** Hevy OAuth 2.0 tokens are Fernet-encrypted at rest (`enc:v1:`) with per-user locking for single-use rotating refresh tokens and secrets stored in GCP Secret Manager.
- **Hardened & reversible:** Cloudflare-aware per-IP rate limiting (`CF-Connecting-IP`), optional `X-Origin-Verify` header enforcement, same-origin CSRF guard, OIDC-authenticated webhook worker, isolated per-session Demo Mode, one-click BusyGym block removal, and full account/data deletion from Settings.

## Tech Stack

- **Backend:** Python 3.12, FastAPI, SQLModel, Alembic, psycopg 3, Polars, httpx, cryptography (`uv`)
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
# Backend tests (use a temp DB path to avoid modifying local busygym.db)
DATABASE_URL=sqlite:////tmp/busygym_pytest.db uv run --directory backend pytest -v

# Backend lint & typecheck
uv run --directory backend ruff check app tests alembic
uv run --directory backend ty check

# Frontend lint, format check, typecheck & production build
bun run --cwd frontend check
bun run --cwd frontend build
```

## Database Migrations & Deployment

- Pushes and PRs to `main` run backend tests, `ruff`, `ty`, and frontend Biome + TypeScript build checks via `.github/workflows/deploy.yml`.
- Production deploys to Cloud Run trigger explicitly on semver tags (`git tag -a v0.2.4 -m "Release v0.2.4" && git push origin main v0.2.4`) or manual **Run workflow** (`workflow_dispatch`) in GitHub Actions, building the image on GitHub Actions and pushing to GCP Artifact Registry.
- When changing SQLModel tables in `backend/app/db/models.py`, generate and apply an Alembic migration against Neon's unpooled connection before deploying:
  ```bash
  DATABASE_URL=sqlite:////tmp/alembic_tmp.db uv run --directory backend alembic revision --autogenerate -m "describe change"
  rm -f /tmp/alembic_tmp.db
  DATABASE_URL_UNPOOLED="$(neon connection-string --pooled=false)" uv run --directory backend alembic upgrade head
  ```

## Disclaimer

BusyGym is an independent companion app built with the Hevy API and is not affiliated with, sponsored by, or endorsed by Hevy Studios, S.L.
