# BusyGym Agent Guidelines

## Stack & Structure

- `backend/`: Python 3.14, FastAPI, SQLModel, Alembic, Polars (`uv`).
- `frontend/`: React 19, TypeScript, Vite, Tailwind CSS v4, Biome (`bun`).
- `scripts/capture_screenshots.py`: Playwright Demo Mode screenshot runner.

## Commands

- Backend tests: `DATABASE_URL=sqlite:////tmp/busygym_pytest.db DATABASE_URL_UNPOOLED="" uv run --directory backend pytest -v`
- Backend lint & typecheck: `uv run --project backend ruff check . && uv run --project backend ty check`
- Frontend check & build: `bun run --cwd frontend check && bun run --cwd frontend build`

## Boundaries

- **Always:** Run relevant lint, typecheck, and build/test commands before finishing. Use Conventional Commits (`feat(...)`, `fix(...)`, `refactor(...)`, `docs`). Releases deploy via `v*` git tags (automated Cloud Run deploy + `busygym-migrate`).
- **Never:** Commit automatically without explicit user review, commit secrets or `.env` files, edit `frontend/dist/`, or rewrite `frontend/bun.lock` when falling back to `npm`.
- **Frontend work:** Follow `frontend/AGENTS.md` for all UI, layout, and styling changes.
