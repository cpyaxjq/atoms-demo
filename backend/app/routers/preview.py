"""Preview router - generate preview HTML from code."""
from fastapi import APIRouter
from app.schemas import PreviewRequest, PreviewResponse
from app.services.code_generator import code_generator

router = APIRouter()


@router.post("/preview", response_model=PreviewResponse)
async def generate_preview(request: PreviewRequest):
    """Generate a previewable HTML page from code."""
    html_content = code_generator.wrap_preview(request.code, request.title)
    return PreviewResponse(
        success=True,
        html_content=html_content,
        message="Preview generated successfully",
    )
