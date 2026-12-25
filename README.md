# BusyGym

An independent companion app for Hevy that keeps your training moving when the gym is packed.

## What It Does
- **Calibrated Backup Swaps:** Analyzes your Hevy workout history with Polars to recommend top biomechanically equivalent swaps using different equipment, calibrated to your actual strength (direct history first, transparent ratio transfer estimates second).
- **Non-Destructive Pinned Notes Sync:** Writes compact swap lines directly into Hevy's native exercise Pinned Notes inside clearly bounded markers, preserving all existing personal notes and supporting one-click clean removal.
- **Equipment-Outage Routine Forker:** Generates full fallback routines (e.g., No Cables, No Squat Rack, Dumbbells Only, Hotel Gym) with calibrated target weights and pushes them into a `BusyGym Backups` folder in Hevy.
- **Webhook Auto-Refresh:** Verifies `Hevy-Signature` HMAC payloads on `workout.created` events, responds immediately with HTTP `200 OK`, and refreshes swap weights in the background.

## Local Development

1. Copy `.env.example` to `.env` and fill in `HEVY_CLIENT_ID` and `HEVY_CLIENT_SECRET` from `https://developers.hevy.com/apps`.
2. Start the backend:
   ```bash
   cd backend
   uv sync
   uv run uvicorn app.main:app --reload --port 8000
   ```
3. Start the frontend:
   ```bash
   cd frontend
   bun install
   bun run dev
   ```
4. Open `http://localhost:5173`. You can connect your Hevy account via OAuth or explore immediately using Demo Mode.

## Testing

```bash
cd backend
uv run pytest
```

## Disclaimer
BusyGym is an independent companion app built with the Hevy API and is not affiliated with, sponsored by, or endorsed by Hevy Studios, S.L.
