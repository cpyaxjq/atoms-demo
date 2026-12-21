"""Pydantic schemas for request/response validation."""
from pydantic import BaseModel, Field, model_validator
from typing import Optional, List, Any, Dict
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


class ProjectFileMeta(BaseModel):
    """Metadata of a virtual project file (no content)."""
    path: str
    language: str = ""
    size: int = 0


class FileContentResponse(BaseModel):
    """Full content of a single virtual project file."""
    path: str
    content: str = ""
    language: str = ""
    size: int = 0


class ProjectResponse(BaseModel):
    id: int
    title: str
    description: str
    prompt: str
    generated_code: str
    html_content: str
    files: List[ProjectFileMeta] = Field(default_factory=list)
    status: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


# ---- Chat Schemas ----

class HistoryMessage(BaseModel):
    role: str = Field(..., description="Message role: user or assistant")
    content: str = Field(..., description="Message content")


class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=10000, description="Natural language description of the app to generate")
    project_id: Optional[int] = None
    template_id: Optional[int] = None
    stream: bool = True
    current_code: Optional[str] = Field(None, description="Current HTML code for iterative modification")
    history: Optional[List[HistoryMessage]] = Field(None, description="Conversation history for iterative edits")
    # The frontend sends the conversation as `messages`; accept it as an alias
    # of `history` so iterative modification does not silently lose context.
    messages: Optional[List[HistoryMessage]] = Field(None, description="Alias of history (frontend field)")
    model: Optional[str] = Field(None, description="Model to use (defaults to LLM_MODEL)")

    @model_validator(mode="after")
    def _alias_messages_to_history(self):
        if not self.history and self.messages:
            self.history = self.messages
        return self


class ChatResponse(BaseModel):
    success: bool
    message: str
    code: str = ""
    html_content: str = ""
    files: List[ProjectFileMeta] = Field(default_factory=list)
    project_id: Optional[int] = None
    revision_number: Optional[int] = None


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


# ---- Revision Schemas ----

class RevisionResponse(BaseModel):
    id: int
    project_id: int
    revision_number: int
    prompt: str
    generated_code: str = ""
    html_content: str = ""
    model: str = ""
    created_at: Optional[str] = None


class RevisionListResponse(BaseModel):
    revisions: List[RevisionResponse]
    total: int


# ---- Message Schemas ----

class MessageResponse(BaseModel):
    id: int
    project_id: int
    role: str
    content: str
    created_at: Optional[str] = None


class MessageListResponse(BaseModel):
    messages: List[MessageResponse]
    total: int


# ---- Model Schemas ----

class ModelInfo(BaseModel):
    id: str
    name: str
    is_default: bool = False


class ModelListResponse(BaseModel):
    models: List[ModelInfo]
    default_model: str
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
