import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from app.api.security import _client_ip
from app.config import Settings, get_settings
from app.hevy.crypto import ENC_PREFIX, decrypt_token, encrypt_token
from app.main import create_app


def test_database_url_normalization():
    pg = Settings(database_url="postgresql://user:pass@ep-cool.us-west-2.aws.neon.tech/neondb")
    assert pg.resolved_database_url.startswith("postgresql+psycopg://")

    pg_short = Settings(database_url="postgres://user:pass@host/db")
    assert pg_short.resolved_database_url == "postgresql+psycopg://user:pass@host/db"

    unpooled = Settings(
        database_url="postgresql://pooled/db",
        database_url_unpooled="postgresql://direct/db",
    )
    assert unpooled.resolved_migration_database_url == "postgresql+psycopg://direct/db"


def test_cf_connecting_ip_takes_precedence():
    req = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/api/me",
            "headers": [
                (b"cf-connecting-ip", b"198.51.100.42"),
                (b"x-forwarded-for", b"10.0.0.1, 172.16.0.1"),
            ],
            "client": None,
        }
    )

    assert _client_ip(req) == "198.51.100.42"


def test_origin_verify_header_enforced_when_configured(monkeypatch):
    monkeypatch.setenv("ORIGIN_VERIFY_SECRET", "cf-secret-token")
    get_settings.cache_clear()
    try:
        app = create_app()
        with TestClient(app) as client:
            # Health check stays open for Cloud Run probes.
            assert client.get("/api/health").status_code == 200
            # Missing or wrong header is blocked.
            assert client.get("/api/me").status_code == 403
            assert client.get("/api/me", headers={"X-Origin-Verify": "wrong"}).status_code == 403
            # Matching header succeeds.
            assert (
                client.get("/api/me", headers={"X-Origin-Verify": "cf-secret-token"}).status_code
                == 200
            )
    finally:
        get_settings.cache_clear()


def test_token_encryption_roundtrip_and_plaintext_fallback():
    cfg = Settings(
        session_secret="super-secret-key-for-tests", token_encryption_key="separate-enc-key"
    )
    enc = encrypt_token("hevy_live_token_abc", cfg)
    assert enc.startswith(ENC_PREFIX)
    assert "hevy_live_token_abc" not in enc
    assert decrypt_token(enc, cfg) == "hevy_live_token_abc"

    # Legacy plaintext tokens still decrypt transparently.
    assert decrypt_token("legacy_plain_token", cfg) == "legacy_plain_token"

    # Tampered ciphertext raises ValueError.
    with pytest.raises(ValueError):
        decrypt_token(enc[:-4] + "XXXX", cfg)


def test_security_headers_origin_guard_and_rate_limit():
    app = create_app()
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.headers["x-frame-options"] == "DENY"
        assert health.headers["x-content-type-options"] == "nosniff"

        # Cross-origin POST is blocked by CSRF Origin guard.
        evil = client.post(
            "/api/demo/enter",
            headers={"Origin": "https://evil.example.com"},
        )
        assert evil.status_code == 403

        # Isolated demo sessions create distinct user IDs.
        r1 = client.post("/api/demo/enter", headers={"X-Forwarded-For": "203.0.113.10"})
        r2 = client.post("/api/demo/enter", headers={"X-Forwarded-For": "203.0.113.11"})
        assert r1.status_code == 200 and r2.status_code == 200
        assert r1.json()["user_id"] != r2.json()["user_id"]

        # Rate limiter trips at >20 calls on /api/demo/enter for the same IP.
        statuses = [
            client.post("/api/demo/enter", headers={"X-Forwarded-For": "203.0.113.99"}).status_code
            for _ in range(22)
        ]
        assert 429 in statuses
