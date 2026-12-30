from collections.abc import Generator

from sqlalchemy import event, text
from sqlmodel import Session, SQLModel, create_engine

from app.config import get_settings

_settings = get_settings()
_db_url = _settings.resolved_database_url

if _db_url.startswith("sqlite"):
    engine = create_engine(_db_url, connect_args={"check_same_thread": False})
else:
    engine = create_engine(
        _db_url,
        pool_pre_ping=True,
        pool_recycle=300,
        pool_size=5,
        max_overflow=5,
    )

if _db_url.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    if _db_url.startswith("sqlite"):
        with engine.begin() as conn:
            cols = {row[1] for row in conn.execute(text("PRAGMA table_info(user)")).fetchall()}
            if cols and "is_pro" not in cols:
                conn.execute(text("ALTER TABLE user ADD COLUMN is_pro BOOLEAN NOT NULL DEFAULT 0"))
            if cols and "weight_unit_locked" not in cols:
                conn.execute(
                    text(
                        "ALTER TABLE user ADD COLUMN weight_unit_locked BOOLEAN NOT NULL DEFAULT 0"
                    )
                )
            if cols and "gym_profile_json" not in cols:
                conn.execute(
                    text(
                        "ALTER TABLE user ADD COLUMN gym_profile_json VARCHAR NOT NULL DEFAULT '{}'"
                    )
                )


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
