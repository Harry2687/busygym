# BusyGym Roadmap & Session Handoff

Independent companion app for Hevy built for **Hevy Labs (First Edition, 2026)** targeting the **Utility** category (plus automatic eligibility for **Staff Favorite** and **Community Choice**).

---

## Current Status (v0.2.3 — Live)

- **Production URL:** `https://busygym.harrys-lab.com` (Privacy: `https://busygym.harrys-lab.com/privacy`)
- **Repository:** `https://github.com/Harry2687/busygym`
- **Container Image:** `ghcr.io/harry2687/busygym:0.2.3` (built via `.github/workflows/docker.yml` on `v*` tags)
- **Hosting:** Deployed on `homeserver` (`~/home-server/compose/busygym/docker-compose.yml`) behind Caddy TLS + CrowdSec on an isolated Docker network (`busygym-network`, `10.28.0.0/24`), non-root (`1000:1000`), `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, persistent SQLite mounted at `~/home-server/appdata/busygym:/data`.
- **Hevy OAuth App:** Live Redirect URI (`https://busygym.harrys-lab.com/auth/callback`), Webhook URL (`https://busygym.harrys-lab.com/api/webhooks/hevy`), and Public Logo URL (`https://busygym.harrys-lab.com/icon-512.png`) configured at `https://developers.hevy.com/apps`. Submitted for **Integration Review** on Dec 26 (currently under review).

### Implemented Features
- **OAuth & Sync (`backend/app/hevy/`):** Hevy OAuth 2.0 with locked single-use rotating refresh tokens, Fernet token encryption at rest (`enc:v1:`), `429` backoff, `weight_unit` sync preservation, and incremental `/v1/workouts/events` sync.
- **Calibration Engine (`backend/app/engine/`):** Movement-pattern taxonomy (infers `cable` from titles since Hevy's API labels cable lifts as `machine`, demotes resistance bands/obscure gear, boosts gym staples), Polars 3-tier e1RM calibration calibrated to Hevy's combined-total bilateral dumbbell convention (`~64 kg (32/ea)`), real gym increment rounding, and weighted-bodyweight + rep-outlier handling.
- **Swap Notes & Quick Swap Lookup:** Time-invariant bounded blocks (`--- BusyGym Swaps ---` / `--- /BusyGym ---`), line-by-line before/after diff preview modal, 1-click strip/cleanup, and Quick Swap Lookup (works with 0 saved routines).
- **Adapt Routine:** Supports **Temporary In-Place Swap + 1-Tap Restore** (0 extra routine slots via `PUT /v1/routines/{id}`, Free-tier 4-routine cap safe, automatic webhook restore after logging the workout), **Save New Copy** (`BusyGym Backups` folder), and per-exercise Swap/Keep + alternative cycling.
- **Hardening & Demo Mode:** Per-IP sliding-window rate limits, same-origin CSRF guard, security headers, direct `/privacy` route + `HEAD` support for static assets, and isolated per-session Demo Mode (24h TTL / 40-session cap).
- **UI & PWA (`frontend/`):** Hevy-aligned Light/Dark theme (`#F7F8FA` / `#000000` / `#1D82F5` / `#0A84FF`), iOS PWA safe-area insets + light-mode status-bar backdrop, custom swap-bell brand icons + OG card + manifest, and "How Calibration Works" methodology modal.

---

## Next Steps Checklist

### 1. Live End-to-End Smoke Tests (Real Gym Sessions)
- [x] **Pinned Notes Sync in Hevy App:** Synced exercises from `https://busygym.harrys-lab.com`, verified `v0.2.3` time-invariant note resync + line diff modal, checked readability in native Hevy, and verified **Remove BusyGym Blocks** restores notes cleanly.
- [x] **Temporary In-Place Swap & Auto-Restore:** Applied a temporary swap in Adapt Routine, ran and finished the workout in Hevy, and verified automatic restoration back to the original routine.
- [x] **Live Webhook Delivery:** Verified `workout.created` verifies `Hevy-Signature`, returns HTTP `200 OK`, caches the workout, auto-restores temporary swaps, and refreshes pinned notes.
- [x] **iOS PWA Safe-Area Check:** Verified header and status bar layout in iOS Home Screen web app (`v0.2.2`).

### 2. Product Polish & Judge-Proofing
- [x] **Custom App Icon, Favicon, OG Social Card & PWA Manifest:** Original BusyGym vector mark (`favicon.svg`, `icon-192.png`, `icon-512.png`, `og-card.png`, `manifest.json`) added and configured as the Public Logo URL on the OAuth app.
- [x] **Empty-State / New-Account & Single-Station UX:** Added Quick Swap Lookup, per-exercise Swap/Keep + alternative cycling in Adapt Routine, Methodology ("How Calibration Works") modal, and fixed demo bilateral DB weights + `weight_unit` sync preservation.
- [x] **Repo & Documentation Cleanup:** Updated `README.md`, `ROADMAP.md`, and package/app version strings to `0.2.3`.
- [ ] **Push `homeserver` config commit:** Commit and push `~/home-server/compose/busygym/docker-compose.yml` (`0.2.3`) in `~/home-server` if keeping that repo synced remotely.

### 3. Hevy OAuth Integration Review (For >10 Users / Community Choice)
- [x] Submitted **Integration Review** at `https://developers.hevy.com/apps` (Dec 26) with direct `/privacy` URL (`https://busygym.harrys-lab.com/privacy`) and live demo link.
- [ ] Monitor approval status (while under review, keep headroom in the 10-account sandbox so judges can connect their own Hevy accounts).

### 4. Hevy Labs Submission Package
- **Submission Deadline:** **January 16, 2027 at 23:59 CST** (Freeze rule: projects are judged as submitted — do not submit until final polish is shipped).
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

## Development & Release Workflow

### Local Dev & Verification
```bash
# Backend tests & lint (use a temp DB path to avoid touching local dev busygym.db)
DATABASE_URL=sqlite:////tmp/busygym_pytest.db uv run --directory backend pytest -v
uv run --directory backend ruff check app tests

# Frontend typecheck & build
bun run --cwd frontend build

# Run local dev servers
uv run --directory backend uvicorn app.main:app --reload --port 8000
bun run --cwd frontend dev
```

### Releasing a New Version to `homeserver`
1. Commit changes on `main` (never commit `.env` or `*.db`).
2. Tag and push a semver release (e.g., `git tag -a v0.2.4 -m "Release v0.2.4" && git push origin main v0.2.4`).
3. Wait for GitHub Actions to publish `ghcr.io/harry2687/busygym:0.2.4`.
4. Update the explicit image tag in `~/home-server/compose/busygym/docker-compose.yml` on `homeserver`, then run:
   ```bash
   cd ~/home-server && docker compose pull busygym && docker compose up -d busygym
   ```

---

## Key Hevy Terms & Constraints to Preserve
- No cross-user aggregation, benchmarking, or public leaderboards.
- No AI model training on Hevy user data.
- Never overwrite user-written pinned notes; always keep changes inside bounded BusyGym delimiters.
- Present BusyGym clearly as an independent companion app (no Hevy logo or implied endorsement).
- Keep `homeserver` container isolated on `busygym-network` (`10.28.0.0/24`) — never attach it to `proxy-network`.
