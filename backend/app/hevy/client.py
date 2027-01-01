import asyncio
import logging
from datetime import UTC, timedelta
from typing import Any

import httpx
from sqlmodel import Session

from app.config import Settings, get_settings
from app.db.models import OAuthToken, utcnow
from app.db.session import engine
from app.hevy.crypto import decrypt_token, encrypt_token

logger = logging.getLogger(__name__)

_refresh_locks: dict[str, asyncio.Lock] = {}


def _get_refresh_lock(user_id: str) -> asyncio.Lock:
    if user_id not in _refresh_locks:
        _refresh_locks[user_id] = asyncio.Lock()
    return _refresh_locks[user_id]


class HevyAPIError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(f"Hevy API error {status_code}: {message}")
        self.status_code = status_code
        self.message = message


def _read_token_snapshot(
    session: Session | None,
    user_id: str,
    settings: Settings,
    *,
    expire: bool = False,
) -> tuple[str, str, Any]:
    """Read and decrypt the user's OAuth token using a short-lived DB check."""
    if session is not None:
        if expire:
            session.expire_all()
        token = session.get(OAuthToken, user_id)
        if not token:
            raise HevyAPIError(401, "No OAuth token found for user")
        return (
            decrypt_token(token.access_token, settings),
            decrypt_token(token.refresh_token, settings),
            token.expires_at,
        )

    with Session(engine) as short_session:
        token = short_session.get(OAuthToken, user_id)
        if not token:
            raise HevyAPIError(401, "No OAuth token found for user")
        return (
            decrypt_token(token.access_token, settings),
            decrypt_token(token.refresh_token, settings),
            token.expires_at,
        )


def _persist_refreshed_token(
    session: Session | None,
    user_id: str,
    payload: dict[str, Any],
    settings: Settings,
) -> str:
    """Persist rotated OAuth tokens in a short atomic transaction."""
    new_access = payload["access_token"]
    enc_access = encrypt_token(new_access, settings)
    enc_refresh = (
        encrypt_token(payload["refresh_token"], settings) if payload.get("refresh_token") else None
    )
    expires_at = utcnow() + timedelta(seconds=int(payload.get("expires_in", 3600)))

    def _apply(target: Session) -> None:
        token = target.get(OAuthToken, user_id)
        if not token:
            raise HevyAPIError(401, "No OAuth token found for user")
        token.access_token = enc_access
        if enc_refresh is not None:
            token.refresh_token = enc_refresh
        token.expires_at = expires_at
        token.updated_at = utcnow()
        target.add(token)
        target.commit()

    if session is not None:
        _apply(session)
    else:
        with Session(engine) as short_session:
            _apply(short_session)
    return new_access


class HevyClient:
    """Async Hevy REST client with locked single-use token rotation and 429 backoff."""

    def __init__(self, session: Session | None, user_id: str, settings: Settings | None = None):
        self.session = session
        self.user_id = user_id
        self.settings = settings or get_settings()
        self._http: httpx.AsyncClient | None = None

    async def __aenter__(self) -> "HevyClient":
        self._http = httpx.AsyncClient(timeout=25.0)
        return self

    async def __aexit__(self, *_exc: object) -> None:
        if self._http is not None:
            await self._http.aclose()
            self._http = None

    async def _read_token(self, *, expire: bool = False) -> tuple[str, str, Any]:
        if self.session is not None:
            return _read_token_snapshot(self.session, self.user_id, self.settings, expire=expire)
        return await asyncio.to_thread(
            _read_token_snapshot, None, self.user_id, self.settings, expire=expire
        )

    async def _save_token(self, payload: dict[str, Any]) -> str:
        if self.session is not None:
            return _persist_refreshed_token(self.session, self.user_id, payload, self.settings)
        return await asyncio.to_thread(
            _persist_refreshed_token, None, self.user_id, payload, self.settings
        )

    async def _get_valid_access_token(self, force_refresh: bool = False) -> str:
        access_token, _refresh_token, expires_at = await self._read_token()
        now = utcnow()
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=UTC)

        if not force_refresh and expires_at > now + timedelta(seconds=90):
            return access_token

        lock = _get_refresh_lock(self.user_id)
        async with lock:
            access_token, plain_refresh, expires_at = await self._read_token(expire=True)
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=UTC)
            if not force_refresh and expires_at > utcnow() + timedelta(seconds=90):
                return access_token

            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"{self.settings.hevy_auth_base}/api/token",
                    data={
                        "grant_type": "refresh_token",
                        "refresh_token": plain_refresh,
                        "client_id": self.settings.hevy_client_id,
                        "client_secret": self.settings.hevy_client_secret,
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )

            if resp.status_code != 200:
                raise HevyAPIError(resp.status_code, f"Token refresh failed: {resp.text}")

            return await self._save_token(resp.json())

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> Any:
        url = f"{self.settings.hevy_api_base}{path}"
        refreshed_once = False

        for attempt in range(4):
            access_token = await self._get_valid_access_token(
                force_refresh=refreshed_once and attempt == 1
            )
            headers = {"Authorization": f"Bearer {access_token}"}

            if self._http is not None:
                resp = await self._http.request(
                    method,
                    url,
                    params=params,
                    json=json_body,
                    headers=headers,
                )
            else:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.request(
                        method,
                        url,
                        params=params,
                        json=json_body,
                        headers=headers,
                    )

            if resp.status_code == 401 and not refreshed_once:
                refreshed_once = True
                continue

            if resp.status_code == 429 and attempt < 3:
                wait_seconds = 1.5 * (2**attempt)
                logger.warning("Hevy 429 rate limit on %s; backing off %.1fs", path, wait_seconds)
                await asyncio.sleep(wait_seconds)
                continue

            if resp.status_code == 204 or not resp.content:
                return {}

            if resp.status_code >= 400:
                raise HevyAPIError(resp.status_code, resp.text)

            return resp.json()

        raise HevyAPIError(429, f"Exceeded retry limit on {path}")

    async def _paginate(
        self,
        path: str,
        list_key: str,
        *,
        page_size: int = 10,
        max_pages: int = 30,
        extra_params: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for page in range(1, max_pages + 1):
            params: dict[str, Any] = {"page": page, "pageSize": page_size}
            if extra_params:
                params.update(extra_params)
            try:
                data = await self.request("GET", path, params=params)
            except HevyAPIError as exc:
                if exc.status_code == 404 and page > 1:
                    break
                raise
            batch = data.get(list_key) if isinstance(data, dict) else data
            if not isinstance(batch, list) or not batch:
                break
            items.extend(batch)
            page_count = data.get("page_count") if isinstance(data, dict) else None
            if page_count is not None and page >= int(page_count):
                break
            if len(batch) < page_size:
                break
        return items

    async def get_user_info(self) -> dict[str, Any]:
        data = await self.request("GET", "/v1/user/info")
        if isinstance(data, dict) and isinstance(data.get("data"), dict):
            return data["data"]
        return data if isinstance(data, dict) else {}

    async def list_exercise_templates(self) -> list[dict[str, Any]]:
        return await self._paginate(
            "/v1/exercise_templates",
            "exercise_templates",
            page_size=100,
            max_pages=20,
        )

    async def list_routines(self) -> list[dict[str, Any]]:
        return await self._paginate("/v1/routines", "routines", page_size=10, max_pages=20)

    async def create_routine(self, routine_payload: dict[str, Any]) -> dict[str, Any]:
        return await self.request("POST", "/v1/routines", json_body={"routine": routine_payload})

    async def update_routine(
        self, routine_id: str, routine_payload: dict[str, Any]
    ) -> dict[str, Any]:
        return await self.request(
            "PUT",
            f"/v1/routines/{routine_id}",
            json_body={"routine": routine_payload},
        )

    async def list_routine_folders(self) -> list[dict[str, Any]]:
        return await self._paginate(
            "/v1/routine_folders",
            "routine_folders",
            page_size=10,
            max_pages=20,
        )

    async def create_routine_folder(self, title: str) -> dict[str, Any]:
        return await self.request(
            "POST",
            "/v1/routine_folders",
            json_body={"routine_folder": {"title": title}},
        )

    async def list_workouts(self, max_pages: int = 25) -> list[dict[str, Any]]:
        return await self._paginate("/v1/workouts", "workouts", page_size=10, max_pages=max_pages)

    async def get_workout(self, workout_id: str) -> dict[str, Any]:
        data = await self.request("GET", f"/v1/workouts/{workout_id}")
        if isinstance(data, dict) and isinstance(data.get("workout"), dict):
            return data["workout"]
        return data if isinstance(data, dict) else {}

    async def list_workout_events(self, since: str) -> list[dict[str, Any]]:
        return await self._paginate(
            "/v1/workouts/events",
            "events",
            page_size=10,
            max_pages=25,
            extra_params={"since": since},
        )

    async def list_pinned_notes(self) -> list[dict[str, Any]]:
        return await self._paginate(
            "/v1/pinned_notes",
            "pinned_notes",
            page_size=10,
            max_pages=30,
        )

    async def create_pinned_note(self, exercise_template_id: str, content: str) -> dict[str, Any]:
        return await self.request(
            "POST",
            "/v1/pinned_notes",
            json_body={
                "pinned_note": {
                    "exercise_template_id": exercise_template_id,
                    "content": content,
                }
            },
        )

    async def update_pinned_note(self, note_id: str, content: str) -> dict[str, Any]:
        return await self.request(
            "PUT",
            f"/v1/pinned_notes/{note_id}",
            json_body={"pinned_note": {"content": content}},
        )

    async def delete_pinned_note(self, note_id: str) -> dict[str, Any]:
        return await self.request("DELETE", f"/v1/pinned_notes/{note_id}")
