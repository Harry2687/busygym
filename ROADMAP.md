# BusyGym Roadmap & Session Handoff

Independent companion app for Hevy built for **Hevy Labs (First Edition, 2026)** targeting the **Utility** category (plus automatic eligibility for **Staff Favorite** and **Community Choice**).

---

## Current Status (v0.1.0 — Live)

- **Production URL:** `https://busygym.harrys-lab.com`
- **Repository:** `https://github.com/Harry2687/busygym`
- **Container Image:** `ghcr.io/harry2687/busygym:0.1.0` (built via `.github/workflows/docker.yml` on `v*` tags)
- **Hosting:** Deployed on `homeserver` (`~/home-server/compose/busygym/docker-compose.yml`) behind Caddy TLS + CrowdSec on an isolated Docker network (`busygym-network`, `10.28.0.0/24`), non-root (`1000:1000`), `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, persistent SQLite mounted at `~/home-server/appdata/busygym:/data`.
- **Hevy OAuth App:** Live Redirect URI (`https://busygym.harrys-lab.com/auth/callback`) and Webhook URL (`https://busygym.harrys-lab.com/api/webhooks/hevy`) configured at `https://developers.hevy.com/apps`. Mobile OAuth login verified working.

### Implemented Features
- **OAuth & Sync (`backend/app/hevy/`):** Hevy OAuth 2.0 with locked single-use rotating refresh tokens, Fernet token encryption at rest (`enc:v1:`), `429` backoff, and incremental `/v1/workouts/events` sync.
- **Calibration Engine (`backend/app/engine/`):** Movement-pattern taxonomy (infers `cable` from titles since Hevy's API labels cable lifts as `machine`, demotes resistance bands/obscure gear, boosts gym staples), Polars 3-tier e1RM calibration calibrated to Hevy's combined-total bilateral dumbbell convention (`~60 kg (30/ea)`), and weighted-bodyweight + rep-outlier handling.
- **Non-Destructive Pinned Notes Sync:** Writes swaps inside `--- BusyGym Swaps ---` / `--- /BusyGym ---` delimiters with live before/after diff previews and 1-click strip/cleanup.
- **Equipment-Outage Routine Forker:** Supports **Temporary In-Place Swap + 1-Tap Restore** (0 extra routine slots via `PUT /v1/routines/{id}`, Free-tier 4-routine cap safe, optional webhook auto-restore) and **Save New Copy** (`BusyGym Backups` folder).
- **Hardening & Demo Mode:** Per-IP sliding-window rate limits, same-origin CSRF guard, security headers, and isolated per-session Demo Mode (24h TTL / 40-session cap).
- **UI (`frontend/`):** Mobile-first Hevy dark-mode palette (`#0A0A0A` / `#161618` / Hevy Blue `#1780EA`) with 3-tab mobile bottom nav and sticky action bars.

---

## Next Steps Checklist

### 1. Live End-to-End Smoke Tests (Real Gym Sessions)
- [ ] **Pinned Notes Sync in Hevy App:** Sync 1-2 exercises from `https://busygym.harrys-lab.com`, inspect readability inside the native Hevy mobile app mid-set, and verify **Remove BusyGym Blocks** restores notes cleanly.
- [ ] **Temporary In-Place Swap & Restore:** Apply a temporary swap on one routine, confirm the swapped routine + weights show up pre-filled in Hevy, then tap **Restore Original** and verify exact restoration.
- [ ] **Live Webhook Delivery:** Log a workout in Hevy and check **Settings -> Recent Webhook Activity** to confirm `workout.created` verifies `Hevy-Signature`, returns HTTP `200 OK`, and triggers auto-restore / weight refresh.

### 2. Product Polish & Judge-Proofing
- [ ] **Real-gym UX refinements:** Capture any friction noticed while using BusyGym between sets and tune swap rankings/weights as needed.
- [x] **Custom App Icon, Favicon, OG Social Card & PWA Manifest:** Original BusyGym vector mark (`favicon.svg`, `icon-192.png`, `icon-512.png`, `og-card.png`, `manifest.json`) added; upload `icon-512.png` as the **Public logo URL** (`https://busygym.harrys-lab.com/icon-512.png`) in the Hevy Developer Portal.
- [x] **Empty-State / New-Account & Single-Station UX:** Added Quick Swap Lookup (works with 0 saved routines), per-exercise Swap/Keep + alternative cycling in Routine Forker, Methodology ("How Calibration Works") modal, and fixed demo bilateral DB weights + `weight_unit` sync preservation.
- [ ] **Push `homeserver` config commit:** Push commit `d9071fd` in `~/home-server` to GitHub if keeping that repo synced remotely.

### 3. Hevy OAuth Integration Review (For >10 Users / Community Choice)
- [ ] Apply for **Integration Review** at `https://developers.hevy.com/apps` early so BusyGym is not capped at the 10-account sandbox limit when sharing publicly.
- [ ] Confirm privacy notice (`/privacy` view) and disconnect/delete flow meet every Hevy Developer Terms requirement.

### 4. Hevy Labs Submission Package
- **Submission Deadline:** **January 16, 2027 at 23:59 CST** (Freeze rule: projects are judged as submitted — do not submit until final polish is shipped).
- **Community Choice Cutoff:** **January 19, 2027 at 23:59 PST** (ranked by total connected Hevy accounts).
- **Winners Announced:** **January 20, 2027**.
- **Submission Form:** `https://form.typeform.com/to/CEbSAyiA`
- [ ] Capture **3 crisp screenshots**:
  1. Mobile Swap Sheet showing calibrated backup weights and confidence pills.
  2. Pinned Note preview diff and/or rendered BusyGym swap block inside Hevy.
  3. Temporary In-Place Outage Forker with 1-tap Restore banner.
- [ ] Draft clear judge testing instructions (highlight **Try Demo**, safe non-destructive note syncing, **1-Tap Restore**, and **Remove BusyGym Blocks**).
- [ ] Submit under main category **Utility**.

### 5. Optional Promotion (After OAuth Review Approval)
- [ ] Record a 10-15 second vertical mobile demo (*packed gym -> 1-tap Temporary Swap -> pre-filled routine in Hevy -> 1-tap Restore*).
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
2. Tag and push a semver release (e.g., `git tag -a v0.2.0 -m "Release v0.2.0" && git push origin main v0.2.0`).
3. Wait for GitHub Actions to publish `ghcr.io/harry2687/busygym:0.2.0`.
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
