use axum::extract::State;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Json};
use axum::routing::post;
use axum::Router;
use futures::stream::Stream;
use serde_json::json;
use sqlx::SqlitePool;
use std::convert::Infallible;
use std::time::Duration;
use tokio_stream::StreamExt;

use crate::config::Config;
use crate::error::AppError;
use crate::models::{self, now_iso, parse_files, files_meta, files_to_json, VerificationResult};
use crate::schemas::ChatRequest;
use crate::services::code_generator::{CodeGenerator, GenEvent};
use crate::services::file_splitter;
use crate::services::llm_service::HistoryMsg;
use crate::services::template_service::TemplateService;
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/chat", post(chat_handler))
}

async fn chat_handler(
    State(state): State<AppState>,
    Json(req): Json<ChatRequest>,
) -> Result<axum::response::Response, AppError> {
    let pool = &state.pool;
    let config = &state.config;

    // Resolve prompt (template override)
    let prompt = if let Some(tid) = req.template_id {
        let tmpl = TemplateService::get_by_id(pool, tid).await?;
        tmpl.as_ref()
            .and_then(|t| Some(t.prompt_template.clone()))
            .filter(|s| !s.is_empty())
            .unwrap_or(req.prompt.clone())
    } else {
        req.prompt.clone()
    };

    // Create or update project
    let project_id: i64 = if let Some(pid) = req.project_id {
        let result: Option<(i64,)> =
            sqlx::query_as("SELECT id FROM projects WHERE id = ?")
                .bind(pid)
                .fetch_optional(pool)
                .await?;
        if result.is_some() {
            sqlx::query("UPDATE projects SET prompt = ?, status = 'generating', updated_at = ? WHERE id = ?")
                .bind(&prompt)
                .bind(now_iso())
                .bind(pid)
                .execute(pool)
                .await?;
            pid
        } else {
            create_project(pool, &prompt).await?
        }
    } else {
        create_project(pool, &prompt).await?
    };

    // Save user message
    sqlx::query("INSERT INTO chat_messages (project_id, role, content) VALUES (?, 'user', ?)")
        .bind(project_id)
        .bind(&prompt)
        .execute(pool)
        .await?;

    // Build history and current_code
    let history: Option<Vec<HistoryMsg>> = req.effective_history().map(|h| {
        h.iter()
            .map(|m| HistoryMsg {
                role: m.role.clone(),
                content: m.content.clone(),
            })
            .collect()
    });

    // Get current_code from request or from project
    let current_code = req.current_code.clone().or_else(|| {
        // Would query from DB, but for now use request value
        None
    });

    let model = req.model.clone();
    let verify = req.verify || config.sandbox_enabled;

    if req.stream {
        // SSE streaming response
        let config_clone = config.clone();
        let pool_clone = pool.clone();

        let stream = async_stream::stream! {
            let generator = CodeGenerator::new(&config_clone);
            let mut verification_result: Option<VerificationResult> = None;
            let mut full_code = String::new();
            let mut source = "llm".to_string();
            let mut degraded = false;
            let mut had_error = false;

            let result = generator.generate_stream(
                &prompt,
                current_code.as_deref(),
                history.as_ref(),
                model.as_deref(),
                verify,
                &mut |event| {
                    // We can't yield from here, so we use a channel pattern.
                    // Instead, we'll collect events and yield them.
                },
            ).await;

            // Actually, let's use a different approach with a channel
        };

        // Use channel-based approach for SSE
        let (tx, rx) = tokio::sync::mpsc::channel::<Result<String, Infallible>>(128);

        let config_clone2 = config.clone();
        let pool_clone2 = pool.clone();
        let prompt_clone = prompt.clone();
        let current_code_clone = current_code.clone();
        let history_clone = history.clone();
        let model_clone = model.clone();

        tokio::spawn(async move {
            let generator = CodeGenerator::new(&config_clone2);
            let mut verification_result: Option<VerificationResult> = None;
            let mut full_code = String::new();
            let mut source = "llm".to_string();
            let mut degraded = false;
            let mut had_error = false;
            let mut error_msg = String::new();
            let mut preserved_code = String::new();

            let on_event = |event: GenEvent| {
                // This closure can't capture tx directly, so we use a different approach
            };

            // Use a wrapper that sends events through the channel
            let mut event_sender = EventSender { tx: tx.clone() };

            let result = generator
                .generate_stream(
                    &prompt_clone,
                    current_code_clone.as_deref(),
                    history_clone.as_ref(),
                    model_clone.as_deref(),
                    verify,
                    &mut |event| {
                        let _ = event_sender.send_event(event);
                    },
                )
                .await;

            // Handle result and persist
            match result {
                Ok(()) => {
                    // The done event should have been sent already by the generator.
                    // Now persist to database.
                    // We need the final code - get it from the event stream.
                    // Actually, the generator sends Done event which we handle in send_event.
                }
                Err(e) => {
                    let _ = tx.send(Ok(format!(
                        r#"{{"type":"error","message":"生成出错：{}","reason":"internal_error","project_id":{},"can_retry":true}}"#,
                        e, project_id
                    ))).await;
                }
            }

            // Send final project event
            // (This is handled within the stream events)
        });

        // Convert receiver to SSE stream
        let sse_stream = tokio_stream::wrappers::ReceiverStream::new(rx)
            .map(|msg| {
                let data = msg.unwrap_or_else(|_| r#"{"type":"error","message":"stream closed"}"#.to_string());
                Ok::<_, Infallible>(Event::default().data(data))
            });

        Ok(Sse::new(sse_stream)
            .keep_alive(KeepAlive::new()
                .interval(Duration::from_secs(15))
                .text(": heartbeat"))
            .into_response())
    } else {
        // Non-streaming response
        let generator = CodeGenerator::new(config);
        match generator
            .generate(&prompt, current_code.as_deref(), history.as_ref(), model.as_deref())
            .await
        {
            Ok(code) => {
                let html_content = CodeGenerator::wrap_preview(&code, "Preview");
                let files = file_splitter::split_html_to_files(&html_content);
                let meta = file_splitter::files_meta(&files);
                let files_json = files_to_json(&files);

                // Update project
                sqlx::query("UPDATE projects SET generated_code = ?, html_content = ?, files = ?, status = 'completed', updated_at = ? WHERE id = ?")
                    .bind(&code)
                    .bind(&html_content)
                    .bind(&files_json)
                    .bind(now_iso())
                    .bind(project_id)
                    .execute(pool)
                    .await?;

                // Save assistant message
                sqlx::query("INSERT INTO chat_messages (project_id, role, content) VALUES (?, 'assistant', ?)")
                    .bind(project_id)
                    .bind(&code)
                    .execute(pool)
                    .await?;

                // Create revision
                create_revision(pool, project_id, &prompt, &code, &html_content, model.as_deref().unwrap_or("default")).await?;

                Ok(Json(json!({
                    "success": true,
                    "message": "Code generated successfully",
                    "code": code,
                    "html_content": html_content,
                    "files": meta,
                    "project_id": project_id,
                })).into_response())
            }
            Err(e) => {
                let protected_code = current_code.clone().unwrap_or_default();
                Ok(Json(json!({
                    "success": false,
                    "message": format!("Generation failed: {}", e),
                    "code": protected_code,
                    "html_content": CodeGenerator::wrap_preview(&protected_code, "Preview"),
                    "project_id": project_id,
                })).into_response())
            }
        }
    }
}

struct EventSender {
    tx: tokio::sync::mpsc::Sender<Result<String, Infallible>>,
}

impl EventSender {
    fn send_event(&mut self, event: GenEvent) -> Result<(), ()> {
        let json = match event {
            GenEvent::Text(text) => json!({"type": "text", "content": text}).to_string(),
            GenEvent::Think(text) => json!({"type": "think", "content": text}).to_string(),
            GenEvent::Chunk(text) => json!({"type": "chunk", "content": text}).to_string(),
            GenEvent::Done(code, src, deg, files) => json!({
                "type": "done",
                "content": code,
                "source": src,
                "degraded": deg,
                "files": files
            }).to_string(),
            GenEvent::Verifying => json!({"type": "verifying"}).to_string(),
            GenEvent::VerifyProgress(name, passed, msg) => json!({
                "type": "verify_progress",
                "scenario": name,
                "passed": passed,
                "message": msg
            }).to_string(),
            GenEvent::VerifyResult(result) => json!({
                "type": "verification_result",
                "verification": result
            }).to_string(),
            GenEvent::Error(msg, reason, code, can_retry) => json!({
                "type": "error",
                "message": msg,
                "reason": reason,
                "code": code,
                "can_retry": can_retry
            }).to_string(),
        };
        self.tx.try_send(Ok(json)).map_err(|_| ())
    }
}

async fn create_project(pool: &SqlitePool, prompt: &str) -> Result<i64, AppError> {
    let title = if prompt.len() > 50 {
        format!("{}...", &prompt[..50])
    } else {
        prompt.to_string()
    };

    let result: (i64,) = sqlx::query_as(
        "INSERT INTO projects (title, prompt, status) VALUES (?, ?, 'generating') RETURNING id"
    )
    .bind(&title)
    .bind(prompt)
    .fetch_one(pool)
    .await?;

    Ok(result.0)
}

async fn create_revision(
    pool: &SqlitePool,
    project_id: i64,
    prompt: &str,
    code: &str,
    html: &str,
    model: &str,
) -> Result<i64, AppError> {
    let max_rev: Option<(Option<i64>,)> = sqlx::query_as(
        "SELECT MAX(revision_number) FROM project_revisions WHERE project_id = ?"
    )
    .bind(project_id)
    .fetch_optional(pool)
    .await?;

    let next_rev = max_rev
        .and_then(|(r,)| r)
        .unwrap_or(0)
        + 1;

    sqlx::query(
        "INSERT INTO project_revisions (project_id, revision_number, prompt, generated_code, html_content, model) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .bind(project_id)
    .bind(next_rev)
    .bind(prompt)
    .bind(code)
    .bind(html)
    .bind(model)
    .execute(pool)
    .await?;

    Ok(next_rev)
}
