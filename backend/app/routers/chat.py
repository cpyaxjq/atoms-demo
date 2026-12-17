"""Chat router - AI code generation with SSE streaming."""
import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db, async_session
from app.schemas import ChatRequest, ChatResponse
from app.services.code_generator import code_generator
from app.services.template_service import TemplateService
from app.models import Project
from sqlalchemy import select
from datetime import datetime, timezone

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/chat")
async def chat(request: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Send a prompt and get AI-generated code.

    If stream=true, returns SSE stream. Otherwise returns JSON.
    """
    # If template_id is provided, use template prompt
    prompt = request.prompt
    if request.template_id:
        tmpl = await TemplateService.get_template_by_id(db, request.template_id)
        if tmpl:
            prompt = tmpl.prompt_template or prompt

    # Create or update project
    project = None
    if request.project_id:
        result = await db.execute(select(Project).where(Project.id == request.project_id))
        project = result.scalars().first()
        if project:
            project.prompt = prompt
            project.status = "generating"
            await db.commit()

    if not project:
        project = Project(
            title=prompt[:50] + ("..." if len(prompt) > 50 else ""),
            prompt=prompt,
            status="generating",
        )
        db.add(project)
        await db.commit()
        await db.refresh(project)

    project_id = project.id

    if request.stream:
        return StreamingResponse(
            _stream_generator(prompt, project_id),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )
    else:
        # Non-streaming response
        code = await code_generator.generate(prompt)
        html_content = code_generator.wrap_preview(code)

        project.generated_code = code
        project.html_content = html_content
        project.status = "completed"
        project.updated_at = datetime.now(timezone.utc)
        await db.commit()

        return ChatResponse(
            success=True,
            message="Code generated successfully",
            code=code,
            html_content=html_content,
            project_id=project.id,
        )


async def _stream_generator(prompt: str, project_id: int):
    """SSE stream generator. Uses its own DB session."""
    full_code = ""
    try:
        async for chunk in code_generator.generate_stream(prompt):
            yield f"data: {chunk}\n\n"
            # Accumulate code from done event
            try:
                data = json.loads(chunk)
                if data.get("type") == "done":
                    full_code = data.get("content", "")
                elif data.get("type") == "chunk":
                    full_code += data.get("content", "")
            except json.JSONDecodeError:
                pass

        # Update project with final code using a fresh session
        html_content = code_generator.wrap_preview(full_code)
        async with async_session() as session:
            result = await session.execute(select(Project).where(Project.id == project_id))
            project = result.scalars().first()
            if project:
                project.generated_code = full_code
                project.html_content = html_content
                project.status = "completed"
                project.updated_at = datetime.now(timezone.utc)
                await session.commit()

        yield f"data: {json.dumps({'type': 'project', 'project_id': project_id, 'status': 'completed'})}\n\n"

    except Exception as e:
        logger.error(f"Stream generation error: {e}")
        error_msg = json.dumps({"type": "error", "message": str(e)})
        yield f"data: {error_msg}\n\n"

        # Update project status to error
        try:
            async with async_session() as session:
                result = await session.execute(select(Project).where(Project.id == project_id))
                project = result.scalars().first()
                if project:
                    project.status = "error"
                    project.updated_at = datetime.now(timezone.utc)
                    await session.commit()
        except Exception:
            pass
