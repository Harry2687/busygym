from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", Path(".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    hevy_client_id: str = ""
    hevy_client_secret: str = ""
    hevy_redirect_uri: str = "http://localhost:5173/auth/callback"
    hevy_api_base: str = "https://api.hevyapp.com"
    hevy_auth_base: str = "https://hevy.com"

    session_secret: str = "dev-insecure-session-secret"
    token_encryption_key: str = ""
    app_env: str = "development"
    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:8000"
    database_url: str = f"sqlite:///{REPO_ROOT / 'busygym.db'}"

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def resolved_database_url(self) -> str:
        if self.database_url.startswith("sqlite:///./"):
            rel = self.database_url.removeprefix("sqlite:///./")
            return f"sqlite:///{REPO_ROOT / rel}"
        return self.database_url

    @property
    def oauth_configured(self) -> bool:
        return bool(self.hevy_client_id.strip() and self.hevy_client_secret.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
