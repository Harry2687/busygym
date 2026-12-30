# Backend Guidelines

Keep backend code concise, deterministic, and isolated from production databases during local work.

## Domain Invariants

- **Dumbbell weight convention:** Hevy stores bilateral dumbbell weights as combined total (both hands), while `GymEquipmentProfile.max_dumbbell_kg` and `dumbbell_step` are per hand. Apply caps to `2 * max_dumbbell_kg` total and keep `kg`/`lbs` step units consistent.
- **Pinned Notes contract:** Only modify text inside `--- BusyGym Swaps ---` / `--- /BusyGym ---`, never alter personal notes outside markers, and keep synced note text time-invariant (no day-varying labels like `logged 11d ago` inside synced notes).
- **Swap ranking & forker:** Never suggest a backup already present in the same routine, avoid same-station conflicts (such as `Lat Pulldown (Machine)` vs `Lat Pulldown (Cable)`), and preserve unknown/custom exercises and duration sets untouched in the forker.

## Database & Production Contracts

- **Schema migrations:** Any change to `app/db/models.py` requires a new Alembic migration (`DATABASE_URL=sqlite:////tmp/alembic_tmp.db DATABASE_URL_UNPOOLED="" uv run --directory backend alembic revision --autogenerate -m "..."`). Production skips `init_db()` and runs `busygym-migrate` on `v*` tag deploys.
- **Signup alert log:** Keep `NEW_HEVY_USER_SIGNUP user_id=... username=... total_users=...` in `app/hevy/oauth.py` and `_configure_app_logging()` (`app` logger at `INFO`, `propagate=True`) in `app/main.py` intact; a live GCP Monitoring log-based alert parses that exact format.
- **Testing & isolation:** Always clear `/tmp/busygym_pytest.db` and override both `DATABASE_URL` and `DATABASE_URL_UNPOOLED=""` when running pytest or local scripts so `.env` never points at Neon Postgres.
