"""Atoms-Demo Backend - Main FastAPI Application."""
import logging
import json
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.config import settings
from app.database import init_db
from app.middleware import SecurityHeadersMiddleware, RequestIDMiddleware, RateLimitMiddleware
from app.routers import health, chat, projects, preview, templates, models, settings as settings_router


# Structured JSON logging — easier for log aggregation / monitoring
class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        log_entry = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        # Attach request_id if present on the record
        rid = getattr(record, "request_id", None)
        if rid:
            log_entry["request_id"] = rid
        if record.exc_info:
            log_entry["exc"] = self.formatException(record.exc_info)
        return json.dumps(log_entry, ensure_ascii=False)


_logging_fmt = _JsonFormatter()
logging.basicConfig(level=logging.INFO, handlers=[logging.StreamHandler()])
for h in logging.getLogger().handlers:
    h.setFormatter(_logging_fmt)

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
    # Clean up: close LLM HTTP client connection pool
    from app.services.llm_service import llm_service
    await llm_service.close()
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

# Security headers (OPT-2)
app.add_middleware(SecurityHeadersMiddleware)
# Request ID tracking (OPT-8)
app.add_middleware(RequestIDMiddleware)
# Rate limiting (OPT-5)
app.add_middleware(
    RateLimitMiddleware,
    chat_limit=settings.rate_limit_chat,
    global_limit=settings.rate_limit_global,
)


@app.middleware("http")
async def _request_logging(request: Request, call_next):
    """Log every request with method, path, status, duration and request_id."""
    import time as _time
    start = _time.time()
    response = await call_next(request)
    duration_ms = round((_time.time() - start) * 1000, 1)
    rid = getattr(request.state, "request_id", "-")
    logger.info(
        "%s %s -> %s (%sms) [%s]",
        request.method, request.url.path, response.status_code, duration_ms, rid,
        extra={"request_id": rid},
    )
    return response


@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception):
    """Catch-all for unhandled exceptions — return JSON 500 instead of plain text."""
    rid = getattr(request.state, "request_id", "-")
    logger.error("Unhandled error [%s]: %s", rid, exc, exc_info=True, extra={"request_id": rid})
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "code": "INTERNAL_ERROR", "request_id": rid},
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
