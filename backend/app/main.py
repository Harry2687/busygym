import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router as api_router
from app.api.security import SecurityMiddleware
from app.api.webhooks import router as webhooks_router
from app.config import REPO_ROOT, get_settings
from app.db.session import init_db
from app.hevy.oauth import router as auth_router

FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"


class ImmutableStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    if not settings.is_production or settings.resolved_database_url.startswith("sqlite"):
        init_db()
    yield


def _configure_app_logging() -> None:
    app_logger = logging.getLogger("app")
    if not app_logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:%(name)s:%(message)s"))
        app_logger.addHandler(handler)
    app_logger.setLevel(logging.INFO)


def create_app() -> FastAPI:
    _configure_app_logging()
    settings = get_settings()
    app = FastAPI(title="BusyGym for Hevy", version=settings.app_version, lifespan=lifespan)
    app.add_middleware(SecurityMiddleware)

    if not settings.is_production:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[settings.frontend_url, "http://localhost:5173", "http://127.0.0.1:5173"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    app.include_router(auth_router)
    app.include_router(api_router)
    app.include_router(webhooks_router)

    if FRONTEND_DIST.exists():
        assets_dir = FRONTEND_DIST / "assets"
        if assets_dir.exists():
            app.mount("/assets", ImmutableStaticFiles(directory=assets_dir), name="assets")

        dist_root = FRONTEND_DIST.resolve()

        @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
        def serve_spa(full_path: str):
            candidate = (dist_root / full_path).resolve()
            if full_path and candidate.is_relative_to(dist_root) and candidate.is_file():
                return FileResponse(candidate, headers={"Cache-Control": "public, max-age=3600"})
            return FileResponse(dist_root / "index.html", headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
