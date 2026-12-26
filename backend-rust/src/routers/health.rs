use axum::extract::State;
use axum::response::Json;
use axum::routing::get;
use axum::Router;
use serde_json::json;
use std::time::Instant;

use crate::error::AppResult;
use crate::schemas::HealthResponse;
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/health", get(health_handler))
}

async fn health_handler(State(state): State<AppState>) -> AppResult<Json<HealthResponse>> {
    let config = &state.config;

    // Check database
    let db_ok: Option<(i64,)> = sqlx::query_as("SELECT 1")
        .fetch_optional(&state.pool)
        .await
        .ok()
        .flatten();

    Ok(Json(HealthResponse {
        status: if db_ok.is_some() { "healthy".into() } else { "degraded".into() },
        app_name: config.app_name.clone(),
        version: config.app_version.clone(),
        llm_enabled: config.llm_enabled(),
        sandbox_enabled: config.sandbox_enabled,
        database: if db_ok.is_some() { "connected".into() } else { "error".into() },
        uptime: format!("{}s", state.start_time.elapsed().as_secs()),
    }))
}
