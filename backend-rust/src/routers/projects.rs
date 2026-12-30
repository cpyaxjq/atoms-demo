use axum::extract::{Path, Query, State};
use axum::response::Json;
use axum::routing::{get, post, put, delete};
use axum::Router;
use serde::Deserialize;
use serde_json::json;
use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::models::{self, now_iso, parse_files, files_meta, sanitize_path, VerificationResult};
use crate::schemas::{ProjectCreate, ProjectUpdate, ProjectResponse, RevisionResponse, RevisionListResponse, MessageResponse, MessageListResponse, FileContentResponse};
use crate::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_projects).post(create_project_handler))
        .route("/:id", get(get_project).put(update_project).delete(delete_project))
        .route("/:id/revisions", get(list_revisions))
        .route("/:id/html", get(get_project_html))
        .route("/:id/files", get(get_project_files))
        .route("/:id/files/content", get(get_file_content))
        .route("/:id/messages", get(get_messages))
}

async fn list_projects(State(state): State<AppState>) -> AppResult<Json<serde_json::Value>> {
    let projects: Vec<models::Project> = sqlx::query_as(
        "SELECT * FROM projects ORDER BY updated_at DESC"
    )
    .fetch_all(&state.pool)
    .await?;

    let list: Vec<_> = projects.iter().map(|p| {
        let files = parse_files(&p.files);
        json!({
            "id": p.id,
            "title": p.title,
            "description": p.description,
            "prompt": p.prompt,
            "status": p.status,
            "files": files_meta(&files),
            "verification": VerificationResult::from_json(&p.verification_result),
            "created_at": p.created_at,
            "updated_at": p.updated_at,
        })
    }).collect();

    Ok(Json(json!({"projects": list, "total": list.len()})))
}

async fn create_project_handler(
    State(state): State<AppState>,
    Json(req): Json<ProjectCreate>,
) -> AppResult<Json<ProjectResponse>> {
    let result: (i64,) = sqlx::query_as(
        "INSERT INTO projects (title, description, prompt, generated_code, html_content, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id"
    )
    .bind(&req.title)
    .bind(&req.description)
    .bind(&req.prompt)
    .bind(&req.generated_code)
    .bind(&req.html_content)
    .bind(&req.status)
    .fetch_one(&state.pool)
    .await?;

    get_project_inner(&state.pool, result.0).await
}

async fn get_project(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<ProjectResponse>> {
    get_project_inner(&state.pool, id).await
}

async fn get_project_inner(pool: &SqlitePool, id: i64) -> AppResult<Json<ProjectResponse>> {
    let p: models::Project = sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Project {} not found", id)))?;

    let files = parse_files(&p.files);
    Ok(Json(ProjectResponse {
        id: p.id,
        title: p.title,
        description: p.description,
        prompt: p.prompt,
        generated_code: p.generated_code,
        html_content: p.html_content,
        files: files_meta(&files),
        status: p.status,
        verification: VerificationResult::from_json(&p.verification_result),
        created_at: Some(p.created_at),
        updated_at: Some(p.updated_at),
    }))
}

async fn update_project(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Json(req): Json<ProjectUpdate>,
) -> AppResult<Json<serde_json::Value>> {
    let p: models::Project = sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Project {} not found", id)))?;

    let title = req.title.unwrap_or(p.title);
    let description = req.description.unwrap_or(p.description);
    let prompt = req.prompt.unwrap_or(p.prompt);
    let generated_code = req.generated_code.unwrap_or(p.generated_code);
    let html_content = req.html_content.unwrap_or(p.html_content);
    let status = req.status.unwrap_or(p.status);

    sqlx::query("UPDATE projects SET title = ?, description = ?, prompt = ?, generated_code = ?, html_content = ?, status = ?, updated_at = ? WHERE id = ?")
        .bind(&title)
        .bind(&description)
        .bind(&prompt)
        .bind(&generated_code)
        .bind(&html_content)
        .bind(&status)
        .bind(now_iso())
        .bind(id)
        .execute(&state.pool)
        .await?;

    Ok(Json(json!({"success": true, "id": id})))
}

async fn delete_project(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    Ok(Json(json!({"success": true, "id": id})))
}

async fn list_revisions(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<RevisionListResponse>> {
    let revisions: Vec<models::ProjectRevision> = sqlx::query_as(
        "SELECT * FROM project_revisions WHERE project_id = ? ORDER BY revision_number DESC"
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;

    let list: Vec<_> = revisions.iter().map(|r| RevisionResponse {
        id: r.id,
        project_id: r.project_id,
        revision_number: r.revision_number,
        prompt: r.prompt.clone(),
        generated_code: r.generated_code.clone(),
        html_content: r.html_content.clone(),
        model: r.model.clone(),
        verification: VerificationResult::from_json(&r.verification_result),
        created_at: Some(r.created_at.clone()),
    }).collect();

    let total = list.len();
    Ok(Json(RevisionListResponse { revisions: list, total }))
}

async fn get_project_html(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<serde_json::Value>> {
    let p: models::Project = sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Project {} not found", id)))?;

    Ok(Json(json!({"html": p.html_content})))
}

async fn get_project_files(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<serde_json::Value>> {
    let p: models::Project = sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Project {} not found", id)))?;

    let files = parse_files(&p.files);
    Ok(Json(json!({"files": files_meta(&files)})))
}

#[derive(Deserialize)]
struct FilePathQuery {
    path: String,
}

async fn get_file_content(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Query(q): Query<FilePathQuery>,
) -> AppResult<Json<FileContentResponse>> {
    let p: models::Project = sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Project {} not found", id)))?;

    // Reject traversal / absolute / control-char paths before lookup
    let safe_path = sanitize_path(&q.path)
        .ok_or_else(|| AppError::BadRequest(format!("Invalid file path: {}", q.path)))?;

    let files = parse_files(&p.files);
    let file = files.iter().find(|f| f.path == safe_path)
        .ok_or_else(|| AppError::NotFound(format!("File {} not found", safe_path)))?;

    Ok(Json(FileContentResponse {
        path: file.path.clone(),
        content: file.content.clone(),
        language: file.language.clone(),
        size: file.size,
    }))
}

async fn get_messages(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<Json<MessageListResponse>> {
    let messages: Vec<models::ChatMessage> = sqlx::query_as(
        "SELECT * FROM chat_messages WHERE project_id = ? ORDER BY id ASC"
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;

    let list: Vec<_> = messages.iter().map(|m| MessageResponse {
        id: m.id,
        project_id: m.project_id,
        role: m.role.clone(),
        content: m.content.clone(),
        created_at: Some(m.created_at.clone()),
    }).collect();

    let total = list.len();
    Ok(Json(MessageListResponse { messages: list, total }))
}
