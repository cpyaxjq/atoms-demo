use axum::extract::State;
use axum::response::Json;
use axum::routing::{get, post};
use axum::Router;
use serde_json::json;

use crate::error::AppResult;
use crate::schemas::{SettingsResponse, SettingUpdate};
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/settings", get(get_settings).post(update_setting))
}

async fn get_settings(State(state): State<AppState>) -> AppResult<Json<SettingsResponse>> {
    let config = &state.config;
    Ok(Json(SettingsResponse {
        llm_api_base_url: config.llm_api_base_url.clone(),
        llm_api_key_configured: config.llm_enabled(),
        llm_model: config.llm_model.clone(),
        available_models: config.all_models(),
        sandbox_enabled: config.sandbox_enabled,
    }))
}

async fn update_setting(
    State(state): State<AppState>,
    Json(req): Json<SettingUpdate>,
) -> AppResult<Json<serde_json::Value>> {
    // Upsert setting
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    .bind(&req.key)
    .bind(&req.value)
    .execute(&state.pool)
    .await?;

    Ok(Json(json!({"success": true, "key": req.key})))
}
