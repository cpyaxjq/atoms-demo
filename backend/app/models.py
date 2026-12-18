"""SQLAlchemy ORM models."""
from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, DateTime, Integer, Index, ForeignKey
from sqlalchemy.orm import relationship
from app.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(255), nullable=False, default="Untitled Project")
    description = Column(Text, default="")
    prompt = Column(Text, default="")
    generated_code = Column(Text, default="")
    html_content = Column(Text, default="")
    status = Column(String(50), default="draft")  # draft / generating / completed / error
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    # Relationships
    revisions = relationship("ProjectRevision", back_populates="project", cascade="all, delete-orphan")
    messages = relationship("ChatMessage", back_populates="project", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "prompt": self.prompt,
            "generated_code": self.generated_code,
            "html_content": self.html_content,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class ProjectRevision(Base):
    __tablename__ = "project_revisions"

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
