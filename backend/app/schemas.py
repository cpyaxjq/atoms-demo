"""Pydantic schemas for request/response validation."""
from pydantic import BaseModel, Field
from typing import Optional, List, Any
from datetime import datetime


# ---- Project Schemas ----

class ProjectCreate(BaseModel):
    title: str = Field(default="Untitled Project", max_length=255)
    description: str = ""
    prompt: str = ""
    generated_code: str = ""
    html_content: str = ""
    status: str = "draft"


class ProjectUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    prompt: Optional[str] = None
    generated_code: Optional[str] = None
    html_content: Optional[str] = None
    status: Optional[str] = None


class ProjectResponse(BaseModel):
    id: int
    title: str
    description: str
    prompt: str
    generated_code: str
    html_content: str
    status: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


# ---- Chat Schemas ----

class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, description="Natural language description of the app to generate")
    project_id: Optional[int] = None
    template_id: Optional[int] = None
    stream: bool = True


class ChatResponse(BaseModel):
    success: bool
    message: str
    code: str = ""
    html_content: str = ""
    project_id: Optional[int] = None


# ---- Preview Schemas ----

class PreviewRequest(BaseModel):
    code: str = Field(..., description="HTML/CSS/JS code to preview")
    title: str = "Preview"


class PreviewResponse(BaseModel):
    success: bool
    html_content: str
    message: str = ""


# ---- Template Schemas ----

class TemplateResponse(BaseModel):
    id: int
    name: str
    description: str
    category: str
    icon: str
    prompt_template: str
    default_code: str
    created_at: Optional[str] = None


class TemplateListResponse(BaseModel):
    templates: List[TemplateResponse]
    total: int


# ---- Health Schemas ----

class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    llm_enabled: bool
    database: str
    uptime: str


# ---- Generic ----

class ErrorResponse(BaseModel):
    detail: str
    code: str = "ERROR"
