import hashlib
import hmac
import json

from fastapi.testclient import TestClient

from app.api.webhooks import verify_hevy_signature
from app.config import get_settings
from app.main import create_app


def test_webhook_hmac_verification():
    secret = "test_secret_123"
    body = json.dumps({"type": "workout.created", "workoutId": "w1", "userId": "u1"}).encode()
    valid_sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()

    assert verify_hevy_signature(body, valid_sig, secret) is True
    assert verify_hevy_signature(body + b" ", valid_sig, secret) is False
    assert verify_hevy_signature(body, "sha256=deadbeef", secret) is False
    assert verify_hevy_signature(body, None, secret) is False


def test_demo_end_to_end_flow_and_webhook_endpoint():
    app = create_app()
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200

        anon_boot = client.get("/api/bootstrap").json()
        assert anon_boot["authenticated"] is False
        assert anon_boot["dashboard"] is None

        # Enter Demo Mode
        resp = client.post("/api/demo/enter")
        assert resp.status_code == 200

        boot = client.get("/api/bootstrap").json()
        assert boot["authenticated"] is True
        assert boot["user"]["is_demo"] is True
        assert len(boot["dashboard"]["routines"]) >= 3

        me = client.get("/api/me").json()
        assert me["authenticated"] is True
        assert me["user"]["is_demo"] is True

        dash = client.get("/api/dashboard").json()
        assert len(dash["routines"]) >= 3
        assert dash["pending_note_changes"] > 0

        # Verify Demo Mode bilateral dumbbell calibration uses Hevy combined totals (~64 kg / 32 ea)
        push_routine = next(r for r in dash["routines"] if r["routine_id"] == "demo_routine_push")
        bench_ex = next(
            e for e in push_routine["exercises"] if e["exercise_template_id"] == "tpl_bench_bb"
        )
        db_bench_swap = next(
            s for s in bench_ex["swaps"] if s["backup_template_id"] == "tpl_bench_db"
        )
        assert db_bench_swap["display_weight"] == 64.0
        assert db_bench_swap["per_hand"] is True

        # Quick Swap Catalog & Lookup work independently of saved routines
        catalog_res = client.get("/api/swaps/catalog").json()
        assert len(catalog_res["items"]) >= 40
        assert catalog_res["items"][0]["logged"] is True

        lookup_res = client.get(
            "/api/swaps/lookup", params={"template_id": "tpl_bench_bb", "reps": 8}
        ).json()
        assert lookup_res["exercise"]["template_id"] == "tpl_bench_bb"
        assert len(lookup_res["swaps"]) >= 2
        assert "--- BusyGym Swaps ---" in lookup_res["pinned_note_block"]

        # Per-exercise manual swap and backup selection in Forker preview
        manual_fork = client.post(
            "/api/fork/preview",
            json={
                "routine_id": "demo_routine_push",
                "unavailable_equipment": [],
                "swapped_template_ids": ["tpl_bench_bb"],
                "backup_selections": {"tpl_bench_bb": "tpl_chest_press_mach"},
            },
        ).json()
        assert manual_fork["replaced_count"] == 1
        assert manual_fork["items"][0]["final_template_id"] == "tpl_chest_press_mach"
        assert len(manual_fork["items"][0]["alternatives"]) >= 1

        # Verify Bench Press personal note is preserved in diff
        bench_diff = next(
            d for d in dash["note_diffs"] if d["exercise_template_id"] == "tpl_bench_bb"
        )
        assert "Retract scapula" in bench_diff["before"]
        assert "Retract scapula" in bench_diff["after"]
        assert "--- BusyGym Swaps ---" in bench_diff["after"]
        assert bench_diff["user_note_preserved"] is True

        # Sync notes in Demo Mode
        sync_res = client.post("/api/notes/sync", json={"template_ids": ["tpl_bench_bb"]}).json()
        assert sync_res["updated"] == 1
        assert sync_res["errors"] == []

        # Clean notes restores personal note verbatim
        clean_res = client.post("/api/notes/clean").json()
        assert clean_res["updated"] == 1
        dash_after_clean = client.get("/api/dashboard").json()
        bench_after = next(
            d for d in dash_after_clean["note_diffs"] if d["exercise_template_id"] == "tpl_bench_bb"
        )
        assert bench_after["before"] == "Retract scapula, 1s pause on chest. Pinky on inner ring."

        # Preview & push Equipment-Outage Routine Fork
        fork_prev = client.post(
            "/api/fork/preview",
            json={
                "routine_id": "demo_routine_push",
                "unavailable_equipment": ["barbell", "cable"],
            },
        ).json()
        assert fork_prev["replaced_count"] >= 3

        fork_push = client.post(
            "/api/fork/push",
            json={
                "routine_id": "demo_routine_push",
                "unavailable_equipment": ["barbell"],
            },
        ).json()
        assert fork_push["folder_title"] == "BusyGym Backups"

        # Temporary in-place swap (0 extra routine slots) + double-swap safety + 1-tap restore
        before_count = len(client.get("/api/dashboard").json()["routines"])
        temp1 = client.post(
            "/api/fork/apply-temp",
            json={
                "routine_id": "demo_routine_legs",
                "unavailable_equipment": ["barbell"],
            },
        ).json()
        assert temp1["original_title"] == "Lower Body A (Squat Focus)"
        assert temp1["replaced_count"] >= 2

        dash_temp = client.get("/api/dashboard").json()
        assert len(dash_temp["routines"]) == before_count
        assert len(dash_temp["active_snapshots"]) == 1
        assert len(dash_temp["active_snapshots"][0]["original_exercises_summary"]) >= 3
        assert dash_temp["webhook_status"]["enabled"] is True
        assert dash_temp["webhook_status"]["processed_count"] >= 1
        assert dash_temp["webhook_status"]["last_event"] is not None

        # Gym equipment profile persists via PATCH /api/settings and applies DB max cap
        patch_res = client.patch(
            "/api/settings",
            json={
                "gym_profile": {
                    "max_dumbbell_kg": 24.0,
                    "dumbbell_step": 2.0,
                    "barbell_step": 1.25,
                    "machine_step": 2.5,
                    "step_unit": "kg",
                }
            },
        )
        assert patch_res.status_code == 200
        me_after_profile = client.get("/api/me").json()
        assert me_after_profile["user"]["gym_profile"]["max_dumbbell_kg"] == 24.0
        assert me_after_profile["user"]["gym_profile"]["barbell_step"] == 1.25

        dash_capped = client.get("/api/dashboard").json()
        push_capped = next(
            r for r in dash_capped["routines"] if r["routine_id"] == "demo_routine_push"
        )
        bench_capped = next(
            e for e in push_capped["exercises"] if e["exercise_template_id"] == "tpl_bench_bb"
        )
        all_bench_opts = bench_capped["swaps"] + bench_capped["alternatives"]
        db_opt = next(s for s in all_bench_opts if s["backup_template_id"] == "tpl_bench_db")
        assert db_opt["capped_at_max"] is True
        assert db_opt["display_weight"] == 48.0

        # Applying a second temp swap preserves the true original title/snapshot
        temp2 = client.post(
            "/api/fork/apply-temp",
            json={
                "routine_id": "demo_routine_legs",
                "unavailable_equipment": ["machine"],
            },
        ).json()
        assert temp2["original_title"] == "Lower Body A (Squat Focus)"

        restored = client.post(
            "/api/fork/restore",
            json={"routine_id": "demo_routine_legs"},
        ).json()
        assert restored["restored_title"] == "Lower Body A (Squat Focus)"

        dash_restored = client.get("/api/dashboard").json()
        assert len(dash_restored["active_snapshots"]) == 0
        legs_after = next(
            r for r in dash_restored["routines"] if r["routine_id"] == "demo_routine_legs"
        )
        assert legs_after["title"] == "Lower Body A (Squat Focus)"
        assert any(e["exercise_template_id"] == "tpl_squat_bb" for e in legs_after["exercises"])

        # Webhook rejects invalid signature with 401
        bad_wh = client.post(
            "/api/webhooks/hevy",
            content=b'{"type":"workout.created","userId":"u1","workoutId":"w1"}',
            headers={"Hevy-Signature": "sha256=invalid"},
        )
        assert bad_wh.status_code == 401

        # Valid signature returns exact HTTP 200 if client secret is configured
        settings = get_settings()
        if settings.hevy_client_secret:
            raw = b'{"type":"workout.created","userId":"unknown_test","workoutId":"w_test"}'
            sig = (
                "sha256="
                + hmac.new(settings.hevy_client_secret.encode(), raw, hashlib.sha256).hexdigest()
            )
            ok_wh = client.post(
                "/api/webhooks/hevy",
                content=raw,
                headers={"Hevy-Signature": sig},
            )
            assert ok_wh.status_code == 200


def test_cloud_tasks_enqueue_and_oidc_internal_worker(monkeypatch):
    monkeypatch.setenv("HEVY_CLIENT_SECRET", "wh_secret_123")
    monkeypatch.setenv("GCP_PROJECT_ID", "busygym-prod")
    monkeypatch.setenv("CLOUD_TASKS_LOCATION", "us-west1")
    monkeypatch.setenv("CLOUD_TASKS_QUEUE", "hevy-webhooks")
    monkeypatch.setenv(
        "CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL",
        "webhook-worker@busygym-prod.iam.gserviceaccount.com",
    )
    monkeypatch.setenv("BACKEND_URL", "https://busygym.harrys-lab.com")
    get_settings.cache_clear()

    enqueued: list[tuple[int, str, str]] = []

    async def _fake_enqueue(log_id: int, user_id: str, workout_id: str, settings):
        enqueued.append((log_id, user_id, workout_id))
        return "projects/busygym-prod/locations/us-west1/queues/hevy-webhooks/tasks/t1"

    def _fake_verify_oidc(token: str, settings):
        if token != "valid-google-oidc-jwt":
            raise ValueError("Invalid token")
        return {
            "iss": "https://accounts.google.com",
            "email": settings.cloud_tasks_service_account_email,
            "email_verified": True,
        }

    monkeypatch.setattr("app.api.webhooks.enqueue_webhook_task", _fake_enqueue)
    monkeypatch.setattr("app.api.webhooks.verify_cloud_tasks_oidc_token", _fake_verify_oidc)

    try:
        app = create_app()
        with TestClient(app) as client:
            raw = b'{"type":"workout.created","userId":"u_cloud","workoutId":"w_cloud"}'
            sig = "sha256=" + hmac.new(b"wh_secret_123", raw, hashlib.sha256).hexdigest()

            resp = client.post(
                "/api/webhooks/hevy",
                content=raw,
                headers={"Hevy-Signature": sig},
            )
            assert resp.status_code == 200
            assert len(enqueued) == 1
            log_id, user_id, workout_id = enqueued[0]
            assert (user_id, workout_id) == ("u_cloud", "w_cloud")

            # Missing or invalid OIDC token is rejected.
            payload = {"log_id": log_id, "user_id": user_id, "workout_id": workout_id}
            assert client.post("/api/webhooks/internal/process", json=payload).status_code == 401
            assert (
                client.post(
                    "/api/webhooks/internal/process",
                    json=payload,
                    headers={"Authorization": "Bearer bad-jwt"},
                ).status_code
                == 401
            )

            # Valid OIDC token processes the webhook event (unknown user -> ignored cleanly).
            ok = client.post(
                "/api/webhooks/internal/process",
                json=payload,
                headers={"Authorization": "Bearer valid-google-oidc-jwt"},
            )
            assert ok.status_code == 200
    finally:
        get_settings.cache_clear()


def test_oauth_callback_redirects_immediately_and_logs_signup_once(monkeypatch, caplog):
    monkeypatch.setenv("HEVY_CLIENT_ID", "cid_123")
    monkeypatch.setenv("HEVY_CLIENT_SECRET", "csec_123")
    get_settings.cache_clear()

    class _FakeResp:
        status_code = 200

        def json(self):
            return {
                "user_id": "hevy_u_new_1",
                "username": "lifter_test",
                "access_token": "acc_1",
                "refresh_token": "ref_1",
                "expires_in": 3600,
            }

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return _FakeResp()

    monkeypatch.setattr("app.hevy.oauth.httpx.AsyncClient", _FakeAsyncClient)

    try:
        app = create_app()
        with TestClient(app) as client:
            client.cookies.set("busygym_oauth_state", "state_abc")
            with caplog.at_level("INFO", logger="app.hevy.oauth"):
                r1 = client.get(
                    "/auth/callback?code=code1&state=state_abc",
                    follow_redirects=False,
                )
            assert r1.status_code == 307
            assert r1.headers["location"].endswith("/dashboard?sync=full")
            assert "busygym_session=" in r1.headers.get("set-cookie", "")
            signup_logs = [m for m in caplog.messages if "NEW_HEVY_USER_SIGNUP" in m]
            assert len(signup_logs) == 1
            assert "username=lifter_test" in signup_logs[0]
            assert "total_users=1" in signup_logs[0]

            # Returning callback before first sync still requests full sync without double-logging.
            caplog.clear()
            client.cookies.set("busygym_oauth_state", "state_def")
            with caplog.at_level("INFO", logger="app.hevy.oauth"):
                r2 = client.get(
                    "/auth/callback?code=code2&state=state_def",
                    follow_redirects=False,
                )
            assert r2.status_code == 307
            assert r2.headers["location"].endswith("/dashboard?sync=full")
            assert not [m for m in caplog.messages if "NEW_HEVY_USER_SIGNUP" in m]
    finally:
        get_settings.cache_clear()


def test_sync_releases_db_during_fetch_and_handles_concurrent_syncs(monkeypatch):
    import asyncio
    from datetime import timedelta

    from sqlmodel import Session

    from app.db.models import OAuthToken, User, utcnow
    from app.db.session import engine
    from app.hevy.client import HevyAPIError
    from app.hevy.crypto import encrypt_token
    from app.hevy.sync import sync_user_account

    monkeypatch.setenv("HEVY_CLIENT_ID", "cid_123")
    monkeypatch.setenv("HEVY_CLIENT_SECRET", "csec_123")
    get_settings.cache_clear()
    settings = get_settings()

    user_id = "hevy_u_sync_lock_test"
    fetch_calls = 0
    user_write_during_fetch_ok = False

    class _FakeHevyClient:
        def __init__(self, session, uid, settings=None):
            self.session = session
            self.user_id = uid

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_exc):
            return None

        async def get_user_info(self):
            nonlocal fetch_calls, user_write_during_fetch_ok
            fetch_calls += 1
            await asyncio.sleep(0.03)
            # Updating the User row on a separate session mid-fetch must not block on locks.
            with Session(engine) as other_session:
                u = other_session.get(User, self.user_id)
                assert u is not None
                u.updated_at = utcnow()
                other_session.add(u)
                other_session.commit()
                user_write_during_fetch_ok = True
            return {"weight_unit": "kg", "is_pro": True}

        async def list_exercise_templates(self):
            return [
                {
                    "id": "tpl_1",
                    "title": "Bench Press (Barbell)",
                    "type": "weight_reps",
                    "primary_muscle_group": "chest",
                    "secondary_muscle_groups": ["triceps"],
                    "equipment": "barbell",
                    "is_custom": False,
                }
            ]

        async def list_routines(self):
            return [{"id": "r_1", "title": "Push", "notes": "", "exercises": []}]

        async def list_pinned_notes(self):
            return []

        async def list_workouts(self, max_pages: int = 25):
            return [
                {
                    "id": "w_1",
                    "title": "Push",
                    "start_time": "2026-12-30T10:00:00Z",
                    "end_time": "2026-12-30T11:00:00Z",
                    "exercises": [],
                }
            ]

        async def list_workout_events(self, since: str):
            return []

    monkeypatch.setattr("app.hevy.sync.HevyClient", _FakeHevyClient)

    try:
        app = create_app()
        with TestClient(app) as client:
            with Session(engine) as session:
                session.add(User(id=user_id, username="sync_tester", is_demo=False))
                session.flush()
                session.add(
                    OAuthToken(
                        user_id=user_id,
                        access_token=encrypt_token("acc", settings),
                        refresh_token=encrypt_token("ref", settings),
                        expires_at=utcnow() + timedelta(hours=1),
                    )
                )
                session.commit()

            async def _run_concurrent():
                return await asyncio.gather(
                    sync_user_account(None, user_id, full=True),
                    sync_user_account(None, user_id, full=True),
                )

            res1, res2 = asyncio.run(_run_concurrent())
            assert res1["routines"] == 1 and res1["workouts"] == 1
            assert res2["routines"] == 1 and res2["workouts"] == 1
            assert fetch_calls == 2
            assert user_write_during_fetch_ok is True

            # Verify /auth/callback now redirects returning synced user with sync=incremental.
            class _FakeTokenResp:
                status_code = 200

                def json(self):
                    return {
                        "user_id": user_id,
                        "username": "sync_tester",
                        "access_token": "acc_2",
                        "refresh_token": "ref_2",
                        "expires_in": 3600,
                    }

            class _FakeAsyncClient:
                def __init__(self, *args, **kwargs):
                    pass

                async def __aenter__(self):
                    return self

                async def __aexit__(self, *args):
                    return False

                async def post(self, *args, **kwargs):
                    return _FakeTokenResp()

            monkeypatch.setattr("app.hevy.oauth.httpx.AsyncClient", _FakeAsyncClient)
            client.cookies.set("busygym_oauth_state", "state_inc")
            r_inc = client.get(
                "/auth/callback?code=code_inc&state=state_inc",
                follow_redirects=False,
            )
            assert r_inc.status_code == 307
            assert r_inc.headers["location"].endswith("/dashboard?sync=incremental")

            # Verify POST /api/sync returns 502 cleanly on upstream HevyAPIError.
            async def _failing_sync(_session, _uid, full=False):
                raise HevyAPIError(503, "Hevy unavailable")

            monkeypatch.setattr("app.api.routes.sync_user_account", _failing_sync)
            # Reuse the session cookie set by r_inc
            client.cookies.update(r_inc.cookies)
            err_resp = client.post("/api/sync?full=true")
            assert err_resp.status_code == 502
            assert "Hevy API error 503" in err_resp.json()["detail"]
    finally:
        get_settings.cache_clear()
