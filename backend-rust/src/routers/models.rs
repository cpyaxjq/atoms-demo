use axum::extract::State;
use axum::response::Json;
use axum::routing::get;
use axum::Router;
use serde_json::json;

use crate::error::AppResult;
use crate::schemas::{ModelInfo, ModelListResponse};
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/models", get(list_models))
}

async fn list_models(State(state): State<AppState>) -> AppResult<Json<ModelListResponse>> {
    let config = &state.config;
    let all = config.all_models();
    let default_model = config.llm_model.clone();

    let models: Vec<_> = all.iter().map(|m| ModelInfo {
        id: m.clone(),
        name: m.clone(),
        is_default: *m == default_model,
    }).collect();

    let total = models.len();
    Ok(Json(ModelListResponse { models, default_model, total }))
}
