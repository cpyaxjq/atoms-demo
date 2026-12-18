"""Projects router - CRUD operations + revisions + html + messages.

Key upgrades v2:
- GET /projects/{id}/revisions - version history
- GET /projects/{id}/html - share link (HTMLResponse)
- GET /projects/{id}/messages - session recovery
- Python 3.9 compatible
"""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from typing import List
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models import Project, ProjectRevision, ChatMessage
from app.schemas import (
    ProjectCreate, ProjectUpdate, ProjectResponse,
    RevisionResponse, RevisionListResponse,
    MessageResponse, MessageListResponse,
)

router = APIRouter()


@router.get("/projects", response_model=List[ProjectResponse])
async def list_projects(db: AsyncSession = Depends(get_db)):
    """Get all projects ordered by updated_at desc."""
    result = await db.execute(select(Project).order_by(Project.updated_at.desc()))
    projects = result.scalars().all()
    return [ProjectResponse(**p.to_dict()) for p in projects]


@router.post("/projects", response_model=ProjectResponse, status_code=201)
async def create_project(data: ProjectCreate, db: AsyncSession = Depends(get_db)):
    """Create a new project."""
    project = Project(
        title=data.title,
        description=data.description,
        prompt=data.prompt,
        generated_code=data.generated_code,
        html_content=data.html_content,
        status=data.status,
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return ProjectResponse(**project.to_dict())


@router.get("/projects/{project_id}", response_model=ProjectResponse)
async def get_project(project_id: int, db: AsyncSession = Depends(get_db)):
    """Get a specific project by ID."""
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))
    return ProjectResponse(**project.to_dict())


@router.put("/projects/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: int, data: ProjectUpdate, db: AsyncSession = Depends(get_db)
):
    """Update a project."""
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))

    update_data = data.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(project, key, value)

    await db.commit()
    await db.refresh(project)
    return ProjectResponse(**project.to_dict())


@router.delete("/projects/{project_id}")
async def delete_project(project_id: int, db: AsyncSession = Depends(get_db)):
    """Delete a project."""
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))

    await db.delete(project)
    await db.commit()
    return {"success": True, "message": "Project {id} deleted".format(id=project_id)}


# ---- Revision Endpoints ----

@router.get("/projects/{project_id}/revisions", response_model=RevisionListResponse)
async def get_revisions(project_id: int, db: AsyncSession = Depends(get_db)):
    """Get version history (revisions) for a project."""
    # Verify project exists
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))

    # Get all revisions ordered by revision_number
    result = await db.execute(
        select(ProjectRevision)
        .where(ProjectRevision.project_id == project_id)
        .order_by(ProjectRevision.revision_number.desc())
    )
    revisions = result.scalars().all()
    return RevisionListResponse(
        revisions=[RevisionResponse(**r.to_dict()) for r in revisions],
        total=len(revisions),
    )


# ---- HTML Share Endpoint ----

@router.get("/projects/{project_id}/html", response_class=HTMLResponse)
async def get_project_html(project_id: int, db: AsyncSession = Depends(get_db)):
    """Get project HTML content for sharing/preview.

    Returns the HTML content directly as an HTMLResponse,
    suitable for iframe embedding or direct sharing.
    """
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))

    html = project.html_content or project.generated_code or ""
    if not html:
        raise HTTPException(status_code=404, detail="No HTML content found for project {id}".format(id=project_id))

    return HTMLResponse(content=html, status_code=200)


# ---- Messages Endpoint (Session Recovery) ----

@router.get("/projects/{project_id}/messages", response_model=MessageListResponse)
async def get_project_messages(project_id: int, db: AsyncSession = Depends(get_db)):
    """Get chat message history for session recovery."""
    # Verify project exists
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project {id} not found".format(id=project_id))

    # Get all messages ordered by id (chronological)
    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.project_id == project_id)
        .order_by(ChatMessage.id)
    )
    messages = result.scalars().all()
    return MessageListResponse(
        messages=[MessageResponse(**m.to_dict()) for m in messages],
        total=len(messages),
    )
