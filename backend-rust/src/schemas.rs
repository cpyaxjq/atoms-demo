use serde::{Deserialize, Serialize};

use crate::models::{ProjectFileMeta, VerificationResult};

// ---- Project Schemas ----

#[derive(Debug, Deserialize)]
pub struct ProjectCreate {
    #[serde(default = "default_title")]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub prompt: String,
    #[serde(default)]
    pub generated_code: String,
    #[serde(default)]
    pub html_content: String,
    #[serde(default = "default_draft")]
    pub status: String,
}

fn default_title() -> String {
    "Untitled Project".to_string()
}
fn default_draft() -> String {
    "draft".to_string()
}

#[derive(Debug, Deserialize)]
pub struct ProjectUpdate {
    pub title: Option<String>,
    pub description: Option<String>,
    pub prompt: Option<String>,
    pub generated_code: Option<String>,
    pub html_content: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ProjectResponse {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub prompt: String,
    pub generated_code: String,
    pub html_content: String,
    pub files: Vec<ProjectFileMeta>,
    pub status: String,
    pub verification: Option<VerificationResult>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

// ---- Chat Schemas ----

#[derive(Debug, Deserialize)]
pub struct HistoryMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct ChatRequest {
    pub prompt: String,
    // Accept both number and string project_id (frontend may pass URL query
    // string which is always text). Deserialize into i64 from either form.
    #[serde(deserialize_with = "deserialize_opt_i64", default)]
    pub project_id: Option<i64>,
    #[serde(deserialize_with = "deserialize_opt_i64", default)]
    pub template_id: Option<i64>,
    #[serde(default = "default_true")]
    pub stream: bool,
    pub current_code: Option<String>,
    pub history: Option<Vec<HistoryMessage>>,
    pub messages: Option<Vec<HistoryMessage>>,
    pub model: Option<String>,
    #[serde(default)]
    pub verify: bool,
}

/// Deserialize an Option<i64> from either a JSON number or a JSON string.
/// This prevents 422 when the frontend sends a URL-derived string id.
fn deserialize_opt_i64<'de, D>(deserializer: D) -> Result<Option<i64>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::Deserialize;
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum IntOrStr {
        Num(i64),
        Str(String),
    }
    match Option::<IntOrStr>::deserialize(deserializer)? {
        None => Ok(None),
        Some(IntOrStr::Num(n)) => Ok(Some(n)),
        Some(IntOrStr::Str(s)) => {
            if s.trim().is_empty() {
                Ok(None)
            } else {
                s.trim().parse::<i64>().map(Some).map_err(serde::de::Error::custom)
            }
        }
    }
}

fn default_true() -> bool {
    true
}

impl ChatRequest {
    pub fn effective_history(&self) -> Option<&Vec<HistoryMessage>> {
        self.history.as_ref().or(self.messages.as_ref())
    }
}

#[derive(Debug, Serialize)]
pub struct ChatResponse {
    pub success: bool,
    pub message: String,
    pub code: String,
    pub html_content: String,
    pub files: Vec<ProjectFileMeta>,
    pub project_id: Option<i64>,
    pub revision_number: Option<i64>,
    pub verification: Option<VerificationResult>,
}

// ---- Preview Schemas ----

#[derive(Debug, Deserialize)]
pub struct PreviewRequest {
    pub code: String,
    #[serde(default = "default_preview_title")]
    pub title: String,
}

fn default_preview_title() -> String {
    "Preview".to_string()
}

#[derive(Debug, Serialize)]
pub struct PreviewResponse {
    pub success: bool,
    pub html_content: String,
    pub message: String,
}

// ---- Template Schemas ----

#[derive(Debug, Serialize)]
pub struct TemplateResponse {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub category: String,
    pub icon: String,
    pub prompt_template: String,
    pub default_code: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TemplateListResponse {
    pub templates: Vec<TemplateResponse>,
    pub total: usize,
}

// ---- Revision Schemas ----

#[derive(Debug, Serialize)]
pub struct RevisionResponse {
    pub id: i64,
    pub project_id: i64,
    pub revision_number: i64,
    pub prompt: String,
    pub generated_code: String,
    pub html_content: String,
    pub model: String,
    pub verification: Option<VerificationResult>,
    pub created_at: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RevisionListResponse {
    pub revisions: Vec<RevisionResponse>,
    pub total: usize,
}

// ---- Message Schemas ----

#[derive(Debug, Serialize)]
pub struct MessageResponse {
    pub id: i64,
    pub project_id: i64,
    pub role: String,
    pub content: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct MessageListResponse {
    pub messages: Vec<MessageResponse>,
    pub total: usize,
}

// ---- Model Schemas ----

#[derive(Debug, Serialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Serialize)]
pub struct ModelListResponse {
    pub models: Vec<ModelInfo>,
    pub default_model: String,
    pub total: usize,
}

// ---- Health Schemas ----

#[derive(Debug, Serialize)]
pub struct HealthResponse {
    pub status: String,
    pub app_name: String,
    pub version: String,
    pub llm_enabled: bool,
    pub sandbox_enabled: bool,
    pub database: String,
    pub uptime: String,
}

// ---- Settings Schemas ----

#[derive(Debug, Deserialize)]
pub struct SettingUpdate {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Serialize)]
pub struct SettingsResponse {
    pub llm_api_base_url: String,
    pub llm_api_key_configured: bool,
    pub llm_model: String,
    pub available_models: Vec<String>,
    pub sandbox_enabled: bool,
}

// ---- File Content ----

#[derive(Debug, Serialize)]
pub struct FileContentResponse {
    pub path: String,
    pub content: String,
    pub language: String,
    pub size: usize,
}

// ---- Generic ----

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub detail: String,
    pub code: String,
}
