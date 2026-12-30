# BusyGym Roadmap & Session Handoff

Independent companion app for Hevy built for **Hevy Labs (First Edition, 2026)** targeting the **Utility** category (plus automatic eligibility for **Staff Favorite** and **Community Choice**).

---

## Current Status (Cloud-Native GCP + Neon — Live)

- **Production URL:** `https://busygym.harrys-lab.com` (Privacy: `https://busygym.harrys-lab.com/privacy`)
- **Repository:** `https://github.com/Harry2687/busygym`
- **Container Image:** `us-west1-docker.pkg.dev/busygym-prod/busygym/busygym` (built on GitHub Actions and deployed on `v*` tags or manual dispatch via `.github/workflows/deploy.yml` using keyless GCP Workload Identity Federation; Artifact Registry cleanup policy retains the 3 most recent versions).
- **Compute & Networking:** Google Cloud Run (`busygym-prod`, `us-west1`, scale-to-zero, `--max-instances=1`, `--no-default-url`, `--ingress=all`, Startup CPU Boost, custom domain mapping for `busygym.harrys-lab.com` behind Cloudflare Proxied Full Strict), kept warm via a free Cloud Scheduler job (`busygym-keep-warm`, `*/9 * * * *` -> `/api/health`). Self-hosted `homeserver` container and GHCR workflow are decommissioned.
- **Database:** Neon Serverless Postgres (AWS `us-west-2`, project `soft-credit-05906535`, org `org-small-pine-22204823`), managed with `psycopg[binary]` and Alembic migrations (`backend/alembic/`).
- **Webhooks:** `POST /api/webhooks/hevy` verifies `Hevy-Signature`, returns HTTP `200 OK`, and enqueues jobs onto Google Cloud Tasks (`us-west1/hevy-webhooks`), which invokes `POST /api/webhooks/internal/process` with an OIDC token minted by `busygym-tasks-invoker@busygym-prod.iam.gserviceaccount.com`. Local dev falls back to FastAPI `BackgroundTasks`.
- **Secrets & Cost Guardrails:** `HEVY_CLIENT_SECRET`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and Neon `DATABASE_URL` stored in GCP Secret Manager; 5 AUD/month GCP Billing Budget alert configured on `busygym-prod` (50%/90%/100% actual + 100% forecasted).
- **Hevy OAuth App:** Live Redirect URI (`https://busygym.harrys-lab.com/auth/callback`), Webhook URL (`https://busygym.harrys-lab.com/api/webhooks/hevy`), and Public Logo URL (`https://busygym.harrys-lab.com/icon-512.png`) configured at `https://developers.hevy.com/apps`. Submitted for **Integration Review** on Dec 26 (currently under review).

### Implemented Features
- **OAuth & Sync (`backend/app/hevy/`):** Hevy OAuth 2.0 with locked single-use rotating refresh tokens, Fernet token encryption at rest (`enc:v1:`), `429` backoff, `weight_unit` sync preservation, and incremental `/v1/workouts/events` sync.
- **Calibration Engine (`backend/app/engine/`):** Movement-pattern taxonomy (infers `cable` from titles since Hevy's API labels cable lifts as `machine`, demotes resistance bands/obscure gear, boosts gym staples), Polars 3-tier e1RM calibration calibrated to Hevy's combined-total bilateral dumbbell convention (`~64 kg (32/ea)`), real gym increment rounding, and weighted-bodyweight + rep-outlier handling.
- **Swap Notes & Quick Swap Lookup:** Time-invariant bounded blocks (`--- BusyGym Swaps ---` / `--- /BusyGym ---`), line-by-line before/after diff preview modal, 1-click strip/cleanup, and Quick Swap Lookup (works with 0 saved routines).
- **Adapt Routine:** Supports **Temporary In-Place Swap + 1-Tap Restore** (0 extra routine slots via `PUT /v1/routines/{id}`, Free-tier 4-routine cap safe, automatic webhook restore after logging the workout), **Save New Copy** (`BusyGym Backups` folder), and per-exercise Swap/Keep + alternative cycling.
- **Hardening & Demo Mode:** Cloudflare-aware per-IP sliding-window rate limits (`CF-Connecting-IP`), optional `X-Origin-Verify` header enforcement, same-origin CSRF guard, OIDC-verified internal webhook worker, security headers, direct `/privacy` route + `HEAD` support for static assets, and isolated per-session Demo Mode (24h TTL / 40-session cap).
- **UI & PWA (`frontend/`):** Hevy-aligned Light/Dark theme (`#F7F8FA` / `#000000` / `#1D82F5` / `#0A84FF`), iOS PWA safe-area insets + light-mode status-bar backdrop, custom swap-bell brand icons + OG card + manifest, and "How Calibration Works" methodology modal.

---

## Next Steps Checklist

### 1. Live End-to-End Smoke Tests (Real Gym Sessions)
- [x] **Pinned Notes Sync in Hevy App:** Synced exercises from `https://busygym.harrys-lab.com`, verified `v0.2.3` time-invariant note resync + line diff modal, checked readability in native Hevy, and verified **Remove BusyGym Blocks** restores notes cleanly.
- [x] **Temporary In-Place Swap & Auto-Restore:** Applied a temporary swap in Adapt Routine, ran and finished the workout in Hevy, and verified automatic restoration back to the original routine.
- [x] **Live Webhook Delivery:** Verified `workout.created` verifies `Hevy-Signature`, returns HTTP `200 OK`, caches the workout, auto-restores temporary swaps, and refreshes pinned notes.
- [x] **iOS PWA Safe-Area Check:** Verified header and status bar layout in iOS Home Screen web app (`v0.2.2`).

### 2. Cloud Migration & Product Polish
- [x] **Custom App Icon, Favicon, OG Social Card & PWA Manifest:** Original BusyGym vector mark (`favicon.svg`, `icon-192.png`, `icon-512.png`, `og-card.png`, `manifest.json`) added and configured as the Public Logo URL on the OAuth app.
- [x] **Empty-State / New-Account & Single-Station UX:** Added Quick Swap Lookup, per-exercise Swap/Keep + alternative cycling in Adapt Routine, Methodology ("How Calibration Works") modal, and fixed demo bilateral DB weights + `weight_unit` sync preservation.
- [x] **Cloud-Native GCP + Neon Migration:** Migrated SQLite data to Neon Postgres, deployed Cloud Run (`us-west1`) with Cloud Tasks OIDC webhook worker and Secret Manager, cut over Cloudflare DNS (Proxied Full Strict), configured 5 AUD/mo budget alert, replaced GHCR with GitHub Actions WIF auto-deploy to Cloud Run, and decommissioned the homeserver container.
- [x] **Optional `X-Origin-Verify` Transform Rule:** Added Cloudflare Request Header Transform Rule injecting `X-Origin-Verify` and bound `ORIGIN_VERIFY_SECRET` in GCP Secret Manager (verified `HTTP 200` via Cloudflare and `HTTP 403` on direct `ghs.googlehosted.com` bypass).
- [x] **Commit `~/home-server` cleanup:** Removed BusyGym compose/Caddy/env entries and old SQLite `appdata/busygym` directory on `homeserver`, and committed the cleanup in `~/home-server`.

### 3. Hevy OAuth Integration Review (For >10 Users / Community Choice)
- [x] Submitted **Integration Review** at `https://developers.hevy.com/apps` (Dec 26) with direct `/privacy` URL (`https://busygym.harrys-lab.com/privacy`) and live demo link.
- [ ] Monitor approval status (note: judges' accounts do not count toward the 10-account sandbox cap, so up to 9 tester slots can be used immediately while waiting for approval).

### 4. Hevy Labs Submission Package
- **Submission Deadline:** **January 16, 2027 at 23:59 PST** (Freeze rule: projects are judged as submitted — do not submit until final polish is shipped).
- **Community Choice Cutoff:** **January 19, 2027 at 23:59 PST** (ranked by total connected Hevy accounts).
- **Winners Announced:** **January 20, 2027**.
- **Submission Form:** `https://form.typeform.com/to/CEbSAyiA`
- [ ] Capture **3 crisp screenshots**:
  1. Mobile **Swap Notes** view showing calibrated backup weights, bilateral DB `(per hand)` breakdown, and confidence labels.
  2. Native Hevy app Pinned Note showing personal notes untouched above the BusyGym block (and/or Sync line-diff modal).
  3. **Adapt Routine** (Temporary In-Place Swap) with per-exercise controls and 1-Tap Restore banner.
- [ ] Draft clear judge testing instructions (highlight **Try Demo**, safe non-destructive note syncing, **1-Tap / Auto-Restore**, and **Remove BusyGym Blocks**).
- [ ] Submit under main category **Utility**.

### 5. Optional Promotion (After OAuth Review Approval)
- [ ] Record a 10-15 second vertical mobile demo (*packed gym -> 1-tap Adapt Routine -> pre-filled routine in Hevy -> 1-tap Restore*).
- [ ] Share in **Hevy Labs Discord** (`https://discord.gg/AresedXFSe`), `r/Hevy` (Weekly Hevy Labs Showcase), and `r/SideProject`.

---

## Development, Deployment & Live Observability

### Local Dev & Verification
```bash
# Backend tests & lint (use a temp DB path to avoid touching local dev busygym.db)
DATABASE_URL=sqlite:////tmp/busygym_pytest.db uv run --directory backend pytest -v
uv run --directory backend ruff check app tests alembic

# Frontend typecheck & build
bun run --cwd frontend build

# Run local dev servers
uv run --directory backend uvicorn app.main:app --reload --port 8000
bun run --cwd frontend dev
```

### Deploying to Cloud Run
- **CI on `main`:** Every push and PR to `main` runs backend `pytest`, `ruff`, and `bun run build` in `.github/workflows/deploy.yml`.
- **Production release (`v*` tag or manual dispatch):** Tag a release (`git tag -a v0.2.4 -m "Release v0.2.4" && git push origin main v0.2.4`) or trigger **Run workflow** in GitHub Actions. The workflow builds a `linux/amd64` image on GitHub Actions, pushes it to GCP Artifact Registry, deploys the new Cloud Run revision, and smoke-tests `/api/health`.
- **Database schema changes:** Generate a migration locally, review it, and apply against Neon's unpooled URL before pushing code that expects new columns:
  ```bash
  DATABASE_URL=sqlite:////tmp/alembic_tmp.db uv run --directory backend alembic revision --autogenerate -m "describe change"
  rm -f /tmp/alembic_tmp.db
  DATABASE_URL_UNPOOLED="$(neon connection-string --pooled=false)" uv run --directory backend alembic upgrade head
  ```

### Live Observability
```bash
# Live-tail Cloud Run logs
gcloud beta run services logs tail busygym --region=us-west1 --project=busygym-prod

# Inspect Cloud Tasks webhook queue
gcloud tasks list --queue=hevy-webhooks --location=us-west1 --project=busygym-prod

# Check Neon project & branches
neon projects get soft-credit-05906535
neon branches list
```

---

## Key Hevy Terms & Constraints to Preserve
- No cross-user aggregation, benchmarking, or public leaderboards.
- No AI model training on Hevy user data.
- Never overwrite user-written pinned notes; always keep changes inside bounded BusyGym delimiters.
- Present BusyGym clearly as an independent companion app (no Hevy logo or implied endorsement).
- Keep Cloud Run hardened (`--no-default-url`, least-privilege service accounts, OIDC-verified webhook worker, secrets in GCP Secret Manager).
