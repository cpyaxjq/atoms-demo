"""Atoms-Demo Backend - Main FastAPI Application."""
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import init_db
from app.routers import health, chat, projects, preview, templates, models, settings as settings_router

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan: init DB on startup."""
    logger.info("Starting {name} v{version}".format(name=settings.app_name, version=settings.app_version))
    logger.info("LLM enabled: {enabled}".format(enabled=settings.llm_enabled))
    logger.info("Default model: {model}".format(model=settings.llm_model))
    logger.info("Available models: {models}".format(models=", ".join(settings.all_models)))
    await init_db()
    settings_router.init_settings()
    logger.info("Database initialized")
    yield
    logger.info("Shutting down")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="AI Agent driven code generation platform",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers with /api prefix
app.include_router(health.router, prefix="/api", tags=["health"])
app.include_router(chat.router, prefix="/api", tags=["chat"])
app.include_router(projects.router, prefix="/api", tags=["projects"])
app.include_router(preview.router, prefix="/api", tags=["preview"])
app.include_router(templates.router, prefix="/api", tags=["templates"])
app.include_router(models.router, prefix="/api", tags=["models"])
app.include_router(settings_router.router, prefix="/api", tags=["settings"])


@app.get("/")
async def root():
    """Root endpoint with API info."""
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "docs": "/docs",
        "health": "/api/health",
        "endpoints": {
            "chat": "POST /api/chat",
            "projects": "GET/POST/PUT/DELETE /api/projects",
            "project_revisions": "GET /api/projects/{id}/revisions",
            "project_html": "GET /api/projects/{id}/html",
            "project_files": "GET /api/projects/{id}/files",
            "project_file_content": "GET /api/projects/{id}/files/content?path=index.html",
            "project_messages": "GET /api/projects/{id}/messages",
            "models": "GET /api/models",
            "preview": "POST /api/preview",
            "templates": "GET /api/templates",
            "health": "GET /api/health",
        },
    }
