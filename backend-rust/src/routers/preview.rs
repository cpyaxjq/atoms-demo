use axum::extract::State;
use axum::response::Json;
use axum::routing::{get, post};
use axum::Router;
use serde_json::json;

use crate::error::AppResult;
use crate::schemas::{PreviewRequest, PreviewResponse};
use crate::services::code_generator::CodeGenerator;
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/", post(preview_handler))
}

async fn preview_handler(
    State(state): State<AppState>,
    Json(req): Json<PreviewRequest>,
) -> AppResult<Json<PreviewResponse>> {
    let html = CodeGenerator::wrap_preview(&req.code, &req.title);
    Ok(Json(PreviewResponse {
        success: true,
        html_content: html,
        message: String::new(),
    }))
}
