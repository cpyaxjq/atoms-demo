"""Health check router."""
from datetime import datetime
from fastapi import APIRouter
from app.config import settings
from app.schemas import HealthResponse

router = APIRouter()

_start_time = datetime.now()


@router.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint."""
    uptime = str(datetime.now() - _start_time)
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        llm_enabled=settings.llm_enabled,
        database="connected",
        uptime=uptime,
    )
