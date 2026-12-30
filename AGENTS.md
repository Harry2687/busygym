# BusyGym Agent Guidelines

## Stack & Structure

- `backend/`: Python 3.14, FastAPI, SQLModel, Alembic, Polars (`uv`).
- `frontend/`: React 19, TypeScript, Vite, Tailwind CSS v4, Biome (`bun`).
- `scripts/capture_screenshots.py`: Playwright Demo Mode screenshot runner.

## Commands

- Backend tests: `rm -f /tmp/busygym_pytest.db && DATABASE_URL=sqlite:////tmp/busygym_pytest.db DATABASE_URL_UNPOOLED="" uv run --directory backend pytest -v`
- Backend lint & typecheck: `uv run --project backend ruff check . && uv run --project backend ty check`
- Frontend check & build: `bun run --cwd frontend check && bun run --cwd frontend build`

## Boundaries

- **Always:** Run relevant lint, typecheck, and build/test commands before finishing. Use Conventional Commits (`feat(...)`, `fix(...)`, `refactor(...)`, `docs`). Releases deploy via `v*` git tags (automated Cloud Run deploy + `busygym-migrate`), which also set `APP_VERSION`.
- **Never:** Commit automatically without explicit user review, manually bump version strings in `pyproject.toml`/`package.json`/`config.py`, commit secrets or `.env` files, edit `frontend/dist/`, or rewrite `frontend/bun.lock` when falling back to `npm`.
- **Scoped work:** Follow `backend/AGENTS.md` for backend/engine/DB changes and `frontend/AGENTS.md` for UI, layout, and styling changes.
