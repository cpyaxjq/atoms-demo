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
    """Create all tables and seed initial data."""
    from app.models import Project, ProjectRevision, ChatMessage, Template  # noqa: F401
    from app.services.template_service import TemplateService

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Seed templates
    async with async_session() as session:
        await TemplateService.seed_templates(session)
