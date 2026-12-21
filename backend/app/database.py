"""Database engine and session management."""
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event
from app.config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
)

# Enable SQLite WAL mode for better concurrent read performance.
# WAL allows readers to proceed without blocking writers and vice versa.
@event.listens_for(engine.sync_engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    if "sqlite" in settings.database_url:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.close()


async_session = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncSession:
    """Dependency: yield an async DB session."""
    async with async_session() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db():
    """Create all tables, run lightweight migrations, and seed initial data."""
    from app.models import Project, ProjectRevision, ChatMessage, Template  # noqa: F401
    from app.services.template_service import TemplateService

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_ensure_files_column)
        await conn.run_sync(_ensure_indexes)

    # Seed templates
    async with async_session() as session:
        await TemplateService.seed_templates(session)


def _ensure_files_column(sync_conn):
    """Idempotent migration: add projects.files if an existing DB predates it.

    The deployment keeps its old SQLite DB (data/atoms.db); create_all does not
    ALTER existing tables, so a fresh column declared on the model would be
    missing at runtime -> "no such column: projects.files". This adds it once.
    """
    from sqlalchemy import inspect, text

    inspector = inspect(sync_conn)
    if "projects" not in inspector.get_table_names():
        return
    columns = [c["name"] for c in inspector.get_columns("projects")]
    if "files" not in columns:
        sync_conn.execute(text("ALTER TABLE projects ADD COLUMN files TEXT DEFAULT '[]'"))


def _ensure_indexes(sync_conn):
    """Idempotent migration: add performance indexes on foreign keys.

    SQLite does not automatically create indexes for FK columns. Without
    these, every ``WHERE project_id = ?`` query scans the whole table.
    """
    from sqlalchemy import inspect, text

    inspector = inspect(sync_conn)
    existing_indexes = {idx["name"] for tbl in inspector.get_table_names()
                        for idx in inspector.get_indexes(tbl)}

    _index_defs = [
        ("idx_revisions_project_id", "project_revisions", "project_id"),
        ("idx_messages_project_id", "chat_messages", "project_id"),
        ("idx_projects_status", "projects", "status"),
        ("idx_projects_updated_at", "projects", "updated_at"),
    ]

    for idx_name, table, column in _index_defs:
        if idx_name not in existing_indexes and table in inspector.get_table_names():
            sync_conn.execute(
                text("CREATE INDEX IF NOT EXISTS {idx} ON {tbl} ({col})".format(
                    idx=idx_name, tbl=table, col=column))
            )
