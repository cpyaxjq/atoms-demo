"""Database engine and session management."""
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from app.config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
)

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
