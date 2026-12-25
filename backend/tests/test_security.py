import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.hevy.crypto import ENC_PREFIX, decrypt_token, encrypt_token
from app.main import create_app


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
