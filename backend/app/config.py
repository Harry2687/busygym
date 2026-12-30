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
    app_version: str = "dev"
    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:8000"
    database_url: str = f"sqlite:///{REPO_ROOT / 'busygym.db'}"
    database_url_unpooled: str = ""

    # Cloud Tasks webhook worker (falls back to BackgroundTasks when unset)
    gcp_project_id: str = ""
    cloud_tasks_location: str = "us-west1"
    cloud_tasks_queue: str = ""
    cloud_tasks_service_account_email: str = ""
    cloud_tasks_oidc_audience: str = ""
    webhook_worker_url: str = ""

    # Optional Cloudflare Transform Rule header for origin verification
    origin_verify_secret: str = ""

    @staticmethod
    def _normalize_db_url(raw_url: str) -> str:
        url = raw_url.strip()
        if url.startswith("sqlite:///./"):
            rel = url.removeprefix("sqlite:///./")
            return f"sqlite:///{REPO_ROOT / rel}"
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url.removeprefix("postgres://")
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url.removeprefix("postgresql://")
        return url

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def resolved_database_url(self) -> str:
        return self._normalize_db_url(self.database_url)

    @property
    def resolved_migration_database_url(self) -> str:
        if self.database_url_unpooled.strip():
            return self._normalize_db_url(self.database_url_unpooled)
        return self.resolved_database_url

    @property
    def oauth_configured(self) -> bool:
        return bool(self.hevy_client_id.strip() and self.hevy_client_secret.strip())

    @property
    def cloud_tasks_enabled(self) -> bool:
        return bool(
            self.gcp_project_id.strip()
            and self.cloud_tasks_queue.strip()
            and self.cloud_tasks_service_account_email.strip()
        )

    @property
    def resolved_webhook_worker_url(self) -> str:
        if self.webhook_worker_url.strip():
            return self.webhook_worker_url.strip()
        return f"{self.backend_url.rstrip('/')}/api/webhooks/internal/process"

    @property
    def resolved_cloud_tasks_audience(self) -> str:
        if self.cloud_tasks_oidc_audience.strip():
            return self.cloud_tasks_oidc_audience.strip()
        return self.resolved_webhook_worker_url


@lru_cache
def get_settings() -> Settings:
    return Settings()
