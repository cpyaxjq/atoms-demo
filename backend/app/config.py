"""Application configuration using pydantic-settings."""
import os
from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    # Server
    host: str = "0.0.0.0"
    port: int = 8000

    # Database
    database_url: str = "sqlite+aiosqlite:///./data/atoms.db"

    # LLM API (OpenAI-compatible) — users configure via Settings UI
    llm_api_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""

    # SSL verification for LLM API. The gateway cert is a trusted CA cert
    # (Xcc Trust OV SSL CA), so verification SHOULD stay enabled (True).
    # Only set LLM_VERIFY_SSL=false if a real TLS handshake failure occurs
    # (e.g. self-signed / untrusted cert on another environment).
    llm_verify_ssl: bool = True

    # Request tuning. These were hard-coded in llm_service in the old version;
    # exposing them lets ops tune without code changes.
    # max_tokens must be >= 16384 so a full HTML app is not truncated.
    llm_max_tokens: int = 32768
    # httpx timeout (seconds). Generation of a full page can be slow -> 300s.
    llm_timeout: float = 300.0
    # Send thinking:{type:disabled}. Set to false if the gateway rejects it (HTTP 400).
    llm_thinking_disabled: bool = True

    # Extra models (comma-separated, e.g. "glm-5.3-flash,deepseek-flash")
    extra_models: str = ""

    # CORS — production should set specific origins, not "*"
    cors_origins: str = "*"

    # Rate limiting (requests per minute per IP)
    rate_limit_chat: int = 10  # /api/chat: 10 req/min
    rate_limit_global: int = 60  # global: 60 req/min

    # App info
    app_name: str = "Atoms-Demo"
    app_version: str = "2.0.0"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"

    @property
    def cors_origin_list(self) -> List[str]:
        if self.cors_origins == "*":
            return ["*"]
        return [o.strip() for o in self.cors_origins.split(",")]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)

    @property
    def extra_model_list(self) -> List[str]:
        """Parse EXTRA_MODELS into a list of model names."""
        if not self.extra_models:
            return []
        return [m.strip() for m in self.extra_models.split(",") if m.strip()]

    @property
    def all_models(self) -> List[str]:
        """All available models: default model + extra models (deduplicated)."""
        models = [self.llm_model]
        for m in self.extra_model_list:
            if m not in models:
                models.append(m)
        return models


settings = Settings()
