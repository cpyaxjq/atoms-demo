use axum::extract::State;
use axum::response::Json;
use axum::routing::get;
use axum::Router;
use serde_json::json;

use crate::error::AppResult;
use crate::schemas::{TemplateResponse, TemplateListResponse};
use crate::services::template_service::TemplateService;
use crate::AppState;

pub fn router() -> Router<AppState> {
    // NOTE: "/templates" (not "/") to avoid overlapping GET / conflicts with
    // the projects router that also defines GET / under /api.
    Router::new().route("/templates", get(list_templates))
}

async fn list_templates(State(state): State<AppState>) -> AppResult<Json<TemplateListResponse>> {
    let templates = TemplateService::list_all(&state.pool).await?;

    let list: Vec<_> = templates.iter().map(|t| TemplateResponse {
        id: t.id,
        name: t.name.clone(),
        description: t.description.clone(),
        category: t.category.clone(),
        icon: t.icon.clone(),
        prompt_template: t.prompt_template.clone(),
        default_code: t.default_code.clone(),
        created_at: Some(t.created_at.clone()),
    }).collect();

    let total = list.len();
    Ok(Json(TemplateListResponse { templates: list, total }))
}
