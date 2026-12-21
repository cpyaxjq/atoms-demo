"""SQLAlchemy ORM models."""
import json
from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, DateTime, Integer, Index, ForeignKey
from sqlalchemy.orm import relationship
from app.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("idx_projects_status", "status"),
        Index("idx_projects_updated_at", "updated_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(255), nullable=False, default="Untitled Project")
    description = Column(Text, default="")
    prompt = Column(Text, default="")
    generated_code = Column(Text, default="")
    html_content = Column(Text, default="")
    # Virtual multi-file tree derived from the single-file html_content.
    # Stored as a JSON string: [{"path","language","content","size"}, ...].
    # html_content is kept as the full single-file HTML for preview/share.
    files = Column(Text, default="[]")
    status = Column(String(50), default="draft")  # draft / generating / completed / error
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    # Relationships
    revisions = relationship("ProjectRevision", back_populates="project", cascade="all, delete-orphan")
    messages = relationship("ChatMessage", back_populates="project", cascade="all, delete-orphan")

    def files_list(self):
        """Parse the stored JSON files list (full content). Safe on bad data."""
        try:
            data = json.loads(self.files) if self.files else []
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

    def files_meta(self):
        """Metadata-only view (path/language/size) for list/detail responses."""
        meta = []
        for f in self.files_list():
            if isinstance(f, dict):
                content = f.get("content", "") or ""
                meta.append({
                    "path": f.get("path"),
                    "language": f.get("language", ""),
                    "size": f.get("size", len(content.encode("utf-8"))),
                })
        return meta

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "prompt": self.prompt,
            "generated_code": self.generated_code,
            "html_content": self.html_content,
            "files": self.files_meta(),
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class ProjectRevision(Base):
    __tablename__ = "project_revisions"
    __table_args__ = (
        Index("idx_revisions_project_id", "project_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    revision_number = Column(Integer, nullable=False)
    prompt = Column(Text, default="")
    generated_code = Column(Text, default="")
    html_content = Column(Text, default="")
    model = Column(String(100), default="")
    created_at = Column(DateTime, default=_utcnow)

    # Relationship
    project = relationship("Project", back_populates="revisions")

    def to_dict(self):
        return {
            "id": self.id,
            "project_id": self.project_id,
            "revision_number": self.revision_number,
            "prompt": self.prompt,
            "generated_code": self.generated_code,
            "html_content": self.html_content,
            "model": self.model,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        Index("idx_messages_project_id", "project_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(50), nullable=False)  # user / assistant / system
    content = Column(Text, default="")
    created_at = Column(DateTime, default=_utcnow)

    # Relationship
    project = relationship("Project", back_populates="messages")

    def to_dict(self):
        return {
            "id": self.id,
            "project_id": self.project_id,
            "role": self.role,
            "content": self.content,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Template(Base):
    __tablename__ = "templates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    category = Column(String(100), default="general")
    icon = Column(String(50), default="\U0001f4c4")
    prompt_template = Column(Text, default="")
    default_code = Column(Text, default="")
    created_at = Column(DateTime, default=_utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "category": self.category,
            "icon": self.icon,
            "prompt_template": self.prompt_template,
            "default_code": self.default_code,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
