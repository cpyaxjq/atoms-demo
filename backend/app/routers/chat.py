"""Chat router - AI code generation with SSE streaming.

Key upgrades v2:
- Iterative modification: current_code + history support
- Revision creation on each generation
- Chat message persistence for session recovery
- SSE with proper no-buffering headers
- SSE heartbeat keepalive (every 15s) to prevent proxy/browser timeout
- Python 3.9 compatible
"""
import json
import logging
import asyncio
from typing import Optional, List, Dict
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.database import get_db, async_session
from app.schemas import ChatRequest, ChatResponse, HistoryMessage
from app.services.code_generator import code_generator
from app.services.template_service import TemplateService
from app.services.file_splitter import split_html_to_files, files_meta
from app.models import Project, ProjectRevision, ChatMessage
from datetime import datetime, timezone

logger = logging.getLogger(__name__)
router = APIRouter()

# SSE heartbeat interval (seconds). Sends a comment line to keep the
# connection alive through proxies / load balancers with idle timeouts.
SSE_HEARTBEAT_INTERVAL = 15.0


def _history_to_dicts(history: Optional[List[HistoryMessage]]) -> Optional[List[Dict[str, str]]]:
    """Convert HistoryMessage list to plain dicts for LLM service."""
    if not history:
        return None
    return [{"role": h.role, "content": h.content} for h in history]


async def _save_message(session: AsyncSession, project_id: int, role: str, content: str):
    """Save a chat message to the database."""
    msg = ChatMessage(project_id=project_id, role=role, content=content)
    session.add(msg)
    await session.commit()


async def _create_revision(
    session: AsyncSession,
    project_id: int,
    prompt: str,
    code: str,
    html_content: str,
    model: str,
) -> int:
    """Create a new revision for a project. Returns revision_number.

    Uses MAX(revision_number)+1 instead of COUNT+1 to avoid gaps when old
    revisions are deleted and to be resilient to concurrent inserts.
    """
    result = await session.execute(
        select(func.max(ProjectRevision.revision_number)).where(
            ProjectRevision.project_id == project_id
        )
    )
    max_rev = result.scalar() or 0
    revision_number = max_rev + 1

    revision = ProjectRevision(
        project_id=project_id,
        revision_number=revision_number,
        prompt=prompt,
        generated_code=code,
        html_content=html_content,
        model=model,
    )
    session.add(revision)
    await session.commit()
    return revision_number


@router.post("/chat")
async def chat(request: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Send a prompt and get AI-generated code.

    Supports iterative modification via current_code and history.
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
        title = prompt[:50] + ("..." if len(prompt) > 50 else "")
        project = Project(
            title=title,
            prompt=prompt,
            status="generating",
        )
        db.add(project)
        await db.commit()
        await db.refresh(project)

    project_id = project.id

    # Save user message
    await _save_message(db, project_id, "user", prompt)

    # Build history dicts
    history_dicts = _history_to_dicts(request.history)
    current_code = request.current_code or (project.generated_code if project.generated_code else None)
    model = request.model or None

    if request.stream:
        return StreamingResponse(
            _stream_generator(prompt, project_id, current_code, history_dicts, model),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
                "Content-Encoding": "identity",
            },
        )
    else:
        # Non-streaming response
        try:
            code = await code_generator.generate(
                prompt, current_code=current_code, history=history_dicts, model=model
            )
            html_content = code_generator.wrap_preview(code)
            project_files = split_html_to_files(html_content)

            # Update project
            async with async_session() as session:
                result = await session.execute(select(Project).where(Project.id == project_id))
                proj = result.scalars().first()
                if proj:
                    proj.generated_code = code
                    proj.html_content = html_content
                    proj.files = json.dumps(project_files, ensure_ascii=False)
                    proj.status = "completed"
                    proj.updated_at = datetime.now(timezone.utc)
                    await session.commit()

                # Save assistant message
                await _save_message(session, project_id, "assistant", code)

                # Create revision
                rev_num = await _create_revision(
                    session, project_id, prompt, code, html_content,
                    model or "default"
                )

            return ChatResponse(
                success=True,
                message="Code generated successfully",
                code=code,
                html_content=html_content,
                files=files_meta(project_files),
                project_id=project_id,
                revision_number=rev_num,
            )
        except Exception as e:
            logger.error("Non-streaming generation error: {error}".format(error=e))
            # Failure protection: return current_code if available
            protected_code = current_code or ""
            return ChatResponse(
                success=False,
                message="Generation failed: {error}".format(error=str(e)),
                code=protected_code,
                html_content=code_generator.wrap_preview(protected_code) if protected_code else "",
                project_id=project_id,
            )


async def _stream_generator(
    prompt: str,
    project_id: int,
    current_code: Optional[str],
    history: Optional[List[Dict[str, str]]],
    model: Optional[str],
):
    """SSE stream generator. Uses its own DB session.

    Event contract forwarded to the client (see CodeGenerator.generate_stream):
      text  -> status/notice
      chunk -> streamed delta
      done  -> {"content", "source", "degraded"}
      error -> {"message", "reason", "code", "project_id", "can_retry"}

    Heartbeat: every 15s of idle, a SSE comment (``: heartbeat\\n\\n``) is
    emitted.  Browsers and proxies treat comment lines as no-op, but they
    reset the idle timer so the connection is not prematurely closed.

    Persistence policy: only write generated_code when the model actually
    produced new code (LLM success or matching builtin fallback). On a pure
    failure we PRESERVE the existing code and mark the project status "error"
    (or "completed" if a valid current_code remains). We never persist an
    empty/placeholder page.
    """
    full_code = ""       # newly generated code this round
    preserved_code = ""  # current code to keep on failure
    source = "llm"
    degraded = False
    had_error = False
    error_message = None

    try:
        # Wrap the code generator stream with heartbeat interleaving.
        # We poll the generator with a timeout; if no chunk arrives within
        # SSE_HEARTBEAT_INTERVAL seconds, we emit a comment line.
        gen = code_generator.generate_stream(
            prompt, current_code=current_code, history=history, model=model
        )
        gen_done = False

        while not gen_done:
            try:
                chunk = await asyncio.wait_for(gen.__anext__(), timeout=SSE_HEARTBEAT_INTERVAL)
            except asyncio.TimeoutError:
                # No data for a while — send heartbeat comment
                yield ": heartbeat\n\n"
                continue
            except StopAsyncIteration:
                gen_done = True
                break

            try:
                data = json.loads(chunk)
            except json.JSONDecodeError:
                yield "data: {chunk}\n\n".format(chunk=chunk)
                continue

            if isinstance(data, dict):
                etype = data.get("type")
                if etype == "chunk":
                    full_code += data.get("content", "")
                elif etype == "done":
                    full_code = data.get("content", "") or full_code
                    source = data.get("source", source)
                    degraded = bool(data.get("degraded", degraded))
                elif etype == "error":
                    had_error = True
                    error_message = data.get("message")
                    if data.get("code"):
                        preserved_code = data["code"]
                    # Inject project_id so the frontend can correlate.
                    data["project_id"] = project_id
                    chunk = json.dumps(data)

            yield "data: {chunk}\n\n".format(chunk=chunk)

        # Persist final state.
        final_code = full_code or preserved_code
        html_content = code_generator.wrap_preview(final_code)
        project_files = split_html_to_files(html_content) if full_code else []
        files_meta_out = files_meta(project_files) if full_code else []
        revision_number = None
        status = "completed" if final_code else "error"

        if final_code:
            async with async_session() as session:
                result = await session.execute(select(Project).where(Project.id == project_id))
                project = result.scalars().first()
                if project:
                    if full_code:
                        # New code produced this round -> write it.
                        project.generated_code = full_code
                        project.html_content = html_content
                        project.files = json.dumps(project_files, ensure_ascii=False)
                    # else: preserved_code only -> keep existing code untouched.
                    project.status = "completed"
                    project.updated_at = datetime.now(timezone.utc)
                    await session.commit()

                if full_code:
                    await _save_message(session, project_id, "assistant", full_code)
                    revision_number = await _create_revision(
                        session, project_id, prompt, full_code, html_content,
                        model or "default"
                    )
        else:
            # Pure failure with no usable code: mark error, preserve existing.
            try:
                async with async_session() as session:
                    result = await session.execute(select(Project).where(Project.id == project_id))
                    project = result.scalars().first()
                    if project:
                        project.status = "error"
                        project.updated_at = datetime.now(timezone.utc)
                        await session.commit()
            except Exception:
                logger.error("Failed to mark project %s as error", project_id, exc_info=True)

        result_data = {
            "type": "project",
            "project_id": project_id,
            "status": status,
            "source": source,
            "degraded": degraded,
            "files": files_meta_out,
        }
        if revision_number:
            result_data["revision_number"] = revision_number
        if had_error and error_message:
            result_data["message"] = error_message
        yield "data: {data}\n\n".format(data=json.dumps(result_data))

    except Exception as e:
        logger.error("Stream generation error: %s", e, exc_info=True)
        error_msg = json.dumps({
            "type": "error",
            "message": "生成出错：{msg}".format(msg=str(e)),
            "reason": "internal_error",
            "code": current_code or "",
            "project_id": project_id,
            "can_retry": True,
        })
        yield "data: {msg}\n\n".format(msg=error_msg)

        # Update project status to error, but preserve existing code
        try:
            async with async_session() as session:
                result = await session.execute(select(Project).where(Project.id == project_id))
                project = result.scalars().first()
                if project:
                    project.status = "error"
                    project.updated_at = datetime.now(timezone.utc)
                    # Do NOT overwrite generated_code - protect existing code
                    await session.commit()
        except Exception:
            pass
