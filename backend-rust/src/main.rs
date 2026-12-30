use axum::extract::State;
use axum::response::Json;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{get, post};
use axum::Router;
use std::net::SocketAddr;
use std::time::Instant;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;
use sqlx::SqlitePool;

mod config;
mod error;
mod database;
mod models;
mod schemas;
mod middleware;
mod routers;
mod services;

use config::Config;
use services::llm_service::LlmService;
use services::template_service::TemplateService;

#[derive(Clone)]
pub struct AppState {
    pub config: Config,
    pub pool: SqlitePool,
    pub start_time: Instant,
    pub rate_limiter: std::sync::Arc<crate::middleware::rate_limit::RateLimiter>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Load .env
    let _ = dotenvy::dotenv();

    // Load config
    let config = Config::from_env();

    // Initialize logging (use local timezone — server TZ is Asia/Shanghai +08:00)
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .json()
        .with_timer(tracing_subscriber::fmt::time::LocalTime::rfc_3339())
        .init();

    tracing::info!(
        "Starting {} v{}",
        config.app_name,
        config.app_version
    );
    tracing::info!("LLM enabled: {}", config.llm_enabled());
    tracing::info!("Default model: {}", config.llm_model);
    tracing::info!("Available models: {:?}", config.all_models());
    tracing::info!("Sandbox enabled: {}", config.sandbox_enabled);

    // Initialize database
    let pool = database::init_pool(&config.database_url).await?;

    // Seed default templates
    TemplateService::seed_defaults(&pool).await?;

    // Initialize LLM service
    LlmService::init(&config).await?;

    // Rate limiter
    let rate_limiter = std::sync::Arc::new(
        crate::middleware::rate_limit::RateLimiter::new(
            crate::middleware::rate_limit::RateLimitConfig {
                chat_limit: config.rate_limit_chat,
                global_limit: config.rate_limit_global,
            },
        ),
    );

    // Build app state
    let state = AppState {
        config: config.clone(),
        pool: pool.clone(),
        start_time: Instant::now(),
        rate_limiter,
    };

    // CORS. We do NOT allow credentials (the app uses no cookies; only
    // Authorization headers to the LLM gateway, not from the browser).
    // This lets us keep "*" or explicit origins without the
    // credentials+wildcard combination browsers reject.
    let cors = if config.cors_origins == "*" {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods(Any)
            .allow_headers(Any)
    } else {
        let origins: Vec<_> = config
            .cors_origins
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .filter_map(|s| s.parse().ok())
            .collect();
        if origins.is_empty() {
            tracing::warn!("CORS_ORIGINS set but no valid origin parsed; falling back to permissive");
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any)
        } else {
            CorsLayer::new()
                .allow_origin(origins)
                .allow_methods(Any)
                .allow_headers(Any)
        }
    };

    // Build router
    let app = build_router(state.clone())
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .layer(from_fn_with_state(
            state.rate_limiter.clone(),
            middleware::rate_limit::rate_limit_middleware,
        ))
        .layer(from_fn(middleware::request_id::request_id))
        .layer(from_fn(middleware::security::security_headers));

    // Start server
    let addr = format!("{}:{}", config.host, config.port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!("Server listening on {}", addr);

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

fn build_router(state: AppState) -> Router<()> {
    let api_v1 = Router::new()
        .merge(routers::health::router())
        .merge(routers::chat::router())
        .merge(routers::projects::router())
        .merge(routers::preview::router())
        .merge(routers::templates::router())
        .merge(routers::models::router())
        .merge(routers::settings::router());

    Router::new()
        .route("/", get(root_handler))
        .nest("/api", api_v1)
        .with_state(state)
}

async fn root_handler(State(state): State<AppState>) -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "name": state.config.app_name,
        "version": state.config.app_version,
        "docs": "/docs",
        "health": "/api/health",
        "endpoints": {
            "chat": "POST /api/chat",
            "projects": "GET/POST/PUT/DELETE /api/projects",
            "project_revisions": "GET /api/projects/{id}/revisions",
            "project_html": "GET /api/projects/{id}/html",
            "project_files": "GET /api/projects/{id}/files",
            "project_file_content": "GET /api/projects/{id}/files/content?path=index.html",
            "project_messages": "GET /api/projects/{id}/messages",
            "models": "GET /api/models",
            "preview": "POST /api/preview",
            "templates": "GET /api/templates",
            "settings": "GET/POST /api/settings",
            "health": "GET /api/health",
        },
    }))
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install signal handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    tracing::info!("Shutdown signal received");
}
