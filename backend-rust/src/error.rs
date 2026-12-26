use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Bad request: {0}")]
    BadRequest(String),

    #[error("LLM error: {0}")]
    Llm(String),

    #[error("LLM not configured (missing LLM_API_KEY)")]
    LlmNotConfigured,

    #[error("LLM returned empty response")]
    LlmEmptyResponse,

    #[error("LLM timeout")]
    LlmTimeout,

    #[error("LLM SSL error: {0}")]
    LlmSsl(String),

    #[error("LLM auth error: {0}")]
    LlmAuth(String),

    #[error("LLM HTTP error: status={0} body={1}")]
    LlmHttp(u16, String),

    #[error("Sandbox error: {0}")]
    Sandbox(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Internal error: {0}")]
    Internal(String),
}

impl AppError {
    pub fn reason_code(&self) -> &str {
        match self {
            AppError::LlmNotConfigured => "llm_not_configured",
            AppError::LlmEmptyResponse => "llm_empty_response",
            AppError::LlmTimeout => "llm_timeout",
            AppError::LlmSsl(_) => "llm_ssl_error",
            AppError::LlmAuth(_) => "llm_auth_error",
            AppError::LlmHttp(_, _) => "llm_http_error",
            AppError::Llm(_) => "llm_error",
            AppError::Sandbox(_) => "sandbox_error",
            AppError::Database(_) => "database_error",
            AppError::NotFound(_) => "not_found",
            AppError::BadRequest(_) => "bad_request",
            AppError::Internal(_) => "internal_error",
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        match e {
            sqlx::Error::RowNotFound => AppError::NotFound("resource not found".into()),
            _ => AppError::Database(e.to_string()),
        }
    }
}

impl From<reqwest::Error> for AppError {
    fn from(e: reqwest::Error) -> Self {
        if e.is_timeout() {
            AppError::LlmTimeout
        } else if e.is_connect() {
            AppError::Llm(format!("connection error: {e}"))
        } else {
            AppError::Llm(e.to_string())
        }
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Internal(format!("JSON error: {e}"))
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let status = match &self {
            AppError::NotFound(_) => StatusCode::NOT_FOUND,
            AppError::BadRequest(_) => StatusCode::BAD_REQUEST,
            AppError::LlmNotConfigured => StatusCode::SERVICE_UNAVAILABLE,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };

        let body = Json(json!({
            "detail": self.to_string(),
            "code": self.reason_code(),
        }));

        (status, body).into_response()
    }
}

pub type AppResult<T> = Result<T, AppError>;
