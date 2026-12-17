"""SQLAlchemy ORM models."""
from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, DateTime, Integer, Index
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


class Template(Base):
    __tablename__ = "templates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    category = Column(String(100), default="general")
    icon = Column(String(50), default="📄")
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
