use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Project {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub prompt: String,
    pub generated_code: String,
    pub html_content: String,
    pub files: String,
    pub status: String,
    pub verification_result: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct ProjectRevision {
    pub id: i64,
    pub project_id: i64,
    pub revision_number: i64,
    pub prompt: String,
    pub generated_code: String,
    pub html_content: String,
    pub model: String,
    pub verification_result: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct ChatMessage {
    pub id: i64,
    pub project_id: i64,
    pub role: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Template {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub category: String,
    pub icon: String,
    pub prompt_template: String,
    pub default_code: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Setting {
    pub key: String,
    pub value: String,
}

// ---- Verification result types ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationResult {
    pub success: bool,
    pub total_scenarios: usize,
    pub passed: usize,
    pub failed: usize,
    pub duration_ms: u64,
    pub scenarios: Vec<ScenarioResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioResult {
    pub name: String,
    pub passed: bool,
    pub duration_ms: u64,
    pub message: String,
    pub steps: Vec<StepResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StepResult {
    pub action: String,
    pub success: bool,
    pub detail: String,
}

impl VerificationResult {
    pub fn to_json_string(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| "{}".to_string())
    }

    pub fn from_json(s: &Option<String>) -> Option<Self> {
        s.as_ref()
            .and_then(|v| serde_json::from_str(v).ok())
    }
}

// ---- File meta helpers ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectFile {
    pub path: String,
    pub language: String,
    pub content: String,
    pub size: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectFileMeta {
    pub path: String,
    pub language: String,
    pub size: usize,
}

impl ProjectFile {
    pub fn meta(&self) -> ProjectFileMeta {
        ProjectFileMeta {
            path: self.path.clone(),
            language: self.language.clone(),
            size: self.size,
        }
    }
}

/// Sanitize a file path before it is stored in / read from the DB.
/// Rejects absolute paths, `..` traversal segments, NUL / control chars,
/// and any path that tries to escape the project's virtual file tree.
/// Returns None if the path is unsafe.
pub fn sanitize_path(p: &str) -> Option<String> {
    let p = p.trim();
    if p.is_empty() {
        return None;
    }
    // Reject NUL bytes and control characters
    if p.chars().any(|c| (c.is_control() && c != '/')) {
        return None;
    }
    // Reject absolute paths
    if p.starts_with('/') || p.starts_with('\\') || p.starts_with("~") {
        return None;
    }
    // Normalize separators to '/' and reject any `..` segment
    let normalized = p.replace('\\', "/");
    for seg in normalized.split('/') {
        if seg == ".." || seg.starts_with(':') {
            return None;
        }
    }
    // Collapse leading './'
    let cleaned = normalized
        .split('/')
        .filter(|s| !s.is_empty() && *s != ".")
        .collect::<Vec<_>>()
        .join("/");
    if cleaned.is_empty() || cleaned.len() > 255 {
        return None;
    }
    Some(cleaned)
}

pub fn parse_files(json_str: &str) -> Vec<ProjectFile> {
    if json_str.is_empty() || json_str == "[]" {
        return vec![];
    }
    match serde_json::from_str::<Vec<ProjectFile>>(json_str) {
        Ok(files) => files
            .into_iter()
            .filter(|f| sanitize_path(&f.path).is_some())
            .collect(),
        Err(e) => {
            tracing::warn!("parse_files: invalid files json: {}", e);
            vec![]
        }
    }
}

pub fn files_meta(files: &[ProjectFile]) -> Vec<ProjectFileMeta> {
    files.iter().map(|f| f.meta()).collect()
}

pub fn files_to_json(files: &[ProjectFile]) -> String {
    serde_json::to_string(files).unwrap_or_else(|_| "[]".to_string())
}

pub fn now_iso() -> String {
    DateTime::<Utc>::from(Utc::now())
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string()
}
