"""Settings router - dynamic LLM configuration."""
import json
import os
import logging
from typing import Optional
from fastapi import APIRouter
from pydantic import BaseModel
from app.config import settings
from app.services.llm_service import llm_service

logger = logging.getLogger(__name__)
router = APIRouter()

SETTINGS_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".llm_settings.json")


class LLMSettingsUpdate(BaseModel):
    api_base_url: Optional[str] = None
    api_key: Optional[str] = None
    model: Optional[str] = None
    extra_models: Optional[str] = None
    max_tokens: Optional[int] = None


class LLMSettingsResponse(BaseModel):
    api_base_url: str
    api_base_url_configured: bool
    api_key_configured: bool
    api_key_preview: str
    model: str
    extra_models: str
    max_tokens: int
    all_models: list
    llm_enabled: bool


def _save_settings(data: dict):
    """Persist settings to JSON file."""
    try:
        with open(SETTINGS_FILE, "w") as f:
            json.dump(data, f)
    except Exception as e:
        logger.warning("Failed to save LLM settings: %s", e)


def _load_settings():
    """Load persisted settings."""
    try:
        if os.path.exists(SETTINGS_FILE):
            with open(SETTINGS_FILE, "r") as f:
                return json.load(f)
    except Exception as e:
        logger.warning("Failed to load LLM settings: %s", e)
    return None


def _apply_settings(update: LLMSettingsUpdate):
    """Apply settings update to runtime objects."""
    changed = False
    if update.api_base_url is not None:
        new_url = update.api_base_url.rstrip("/")
        llm_service.base_url = new_url
        settings.llm_api_base_url = new_url
        changed = True
    if update.api_key is not None:
        llm_service.api_key = update.api_key
        settings.llm_api_key = update.api_key
        llm_service.enabled = bool(update.api_key)
        changed = True
    if update.model is not None:
        llm_service.model = update.model
        settings.llm_model = update.model
        changed = True
    if update.extra_models is not None:
        settings.extra_models = update.extra_models
        changed = True
    if update.max_tokens is not None:
        llm_service.max_tokens = update.max_tokens
        changed = True
    if changed:
        logger.info(
            "LLM settings updated: base_url=%s model=%s max_tokens=%s enabled=%s",
            llm_service.base_url, llm_service.model, llm_service.max_tokens, llm_service.enabled,
        )
        _save_settings({
            "api_base_url": llm_service.base_url,
            "api_key": llm_service.api_key,
            "model": llm_service.model,
            "extra_models": settings.extra_models,
            "max_tokens": llm_service.max_tokens,
        })
    return changed


@router.get("/settings", response_model=LLMSettingsResponse)
async def get_settings():
    """Get current LLM settings (API key is masked)."""
    key = llm_service.api_key or ""
    # 安全：绝对不回显真实 Key 的任何字符（含前8/后4），前端仅展示"已配置"。
    preview = "••••••••" if key else ""
    return LLMSettingsResponse(
        api_base_url="",
        api_base_url_configured=bool(llm_service.base_url),
        api_key_configured=bool(key),
        api_key_preview=preview,
        model=llm_service.model,
        extra_models=settings.extra_models,
        max_tokens=llm_service.max_tokens,
        all_models=settings.all_models,
        llm_enabled=llm_service.enabled,
    )


@router.put("/settings")
async def update_settings(update: LLMSettingsUpdate):
    """Update LLM settings dynamically."""
    changed = _apply_settings(update)
    return {
        "success": True,
        "changed": changed,
        "message": "Settings updated successfully" if changed else "No changes",
        "llm_enabled": llm_service.enabled,
        "models": settings.all_models,
    }


def init_settings():
    """Load persisted settings on startup."""
    saved = _load_settings()
    if saved:
        update = LLMSettingsUpdate(
            api_base_url=saved.get("api_base_url"),
            api_key=saved.get("api_key"),
            model=saved.get("model"),
            extra_models=saved.get("extra_models"),
            max_tokens=saved.get("max_tokens"),
        )
        _apply_settings(update)
        logger.info("Loaded persisted LLM settings")
