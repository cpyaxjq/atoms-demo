"""Models router - list available LLM models."""
from fastapi import APIRouter
from app.config import settings
from app.schemas import ModelInfo, ModelListResponse

router = APIRouter()


@router.get("/models", response_model=ModelListResponse)
async def list_models():
    """Get list of available LLM models.

    Returns the default model plus any extra models configured via EXTRA_MODELS.
    """
    models = []
    for m in settings.all_models:
        models.append(ModelInfo(
            id=m,
            name=m,
            is_default=(m == settings.llm_model),
        ))

    return ModelListResponse(
        models=models,
        default_model=settings.llm_model,
        total=len(models),
    )
