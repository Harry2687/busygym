import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.config import Settings, get_settings

ENC_PREFIX = "enc:v1:"


def _build_fernet(settings: Settings | None = None) -> Fernet:
    cfg = settings or get_settings()
    material = (cfg.token_encryption_key.strip() or cfg.session_secret).encode("utf-8")
    digest = hashlib.sha256(b"busygym-oauth-token-v1:" + material).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_token(plaintext: str, settings: Settings | None = None) -> str:
    if not plaintext:
        return ""
    if plaintext.startswith(ENC_PREFIX):
        return plaintext
    token = _build_fernet(settings).encrypt(plaintext.encode("utf-8")).decode("utf-8")
    return f"{ENC_PREFIX}{token}"


def decrypt_token(stored: str, settings: Settings | None = None) -> str:
    """Decrypt enc:v1: tokens; transparently return legacy plaintext tokens."""
    if not stored:
        return ""
    if not stored.startswith(ENC_PREFIX):
        return stored
    raw = stored.removeprefix(ENC_PREFIX).encode("utf-8")
    try:
        return _build_fernet(settings).decrypt(raw).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Stored OAuth token could not be decrypted") from exc
