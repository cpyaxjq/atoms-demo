"""Templates router."""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.schemas import TemplateListResponse, TemplateResponse
from app.services.template_service import TemplateService

router = APIRouter()


@router.get("/templates", response_model=TemplateListResponse)
async def list_templates(db: AsyncSession = Depends(get_db)):
    """Get all available templates."""
    templates = await TemplateService.get_all_templates(db)
    return TemplateListResponse(
        templates=[TemplateResponse(**t.to_dict()) for t in templates],
        total=len(templates),
    )
