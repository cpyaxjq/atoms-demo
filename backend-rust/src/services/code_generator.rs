use crate::config::Config;
use crate::error::{AppError, AppResult};
use crate::models::{ProjectFile, ProjectFileMeta, VerificationResult};
use crate::services::builtin_templates;
use crate::services::file_splitter;
use crate::services::llm_service::{HistoryMsg, LlmService, StreamEvent};
use regex::Regex;
use std::sync::LazyLock;

/// SSE event types emitted during code generation + verification.
#[derive(Debug, Clone)]
pub enum GenEvent {
    /// Human-readable status text
    Text(String),
    /// Thinking/reasoning content
    Think(String),
    /// Streamed code delta
    Chunk(String),
    /// Generation done: (full_code, source, degraded, files_meta)
    Done(String, String, bool, Vec<ProjectFileMeta>),
    /// Verification started
    Verifying,
    /// Verification progress: (scenario_name, passed, message)
    VerifyProgress(String, bool, String),
    /// Verification complete
    VerifyResult(VerificationResult),
    /// Error: (message, reason_code, preserved_code, can_retry)
    Error(String, String, String, bool),
}

pub struct CodeGenerator {
    config: Config,
}

impl CodeGenerator {
    pub fn new(config: &Config) -> Self {
        Self {
            config: config.clone(),
        }
    }

    /// Clean LLM output: extract HTML from markdown fences etc.
    pub fn clean_llm_output(code: &str) -> String {
        if code.is_empty() {
            return String::new();
        }

        let mut code = code.trim().to_string();

        // Remove BOM
        if code.starts_with('\u{feff}') {
            code = code[3..].to_string();
        }

        // Strategy 1: Extract from markdown code fences
        let fence_re = Regex::new(r"(?s)```(?:html|HTML)?\s*\n?(.*?)```").unwrap();
        if let Some(captures) = fence_re.captures(&code) {
            let fenced = captures[1].trim();
            if fenced.to_lowercase().contains("<!doctype") || fenced.to_lowercase().contains("<html") {
                code = fenced.to_string();
            } else {
                // Try all captures, pick the one with <!DOCTYPE or longest
                let mut best = String::new();
                for caps in fence_re.captures_iter(&code) {
                    let f = caps[1].trim();
                    if f.to_lowercase().contains("<!doctype") || f.to_lowercase().contains("<html") {
                        best = f.to_string();
                        break;
                    }
                    if f.len() > best.len() {
                        best = f.to_string();
                    }
                }
                if !best.is_empty() {
                    code = best;
                }
            }
        }

        // Strategy 2: Remove leading/trailing fences
        code = code.trim().to_string();
        if code.starts_with("```html") {
            code = code[7..].to_string();
        } else if code.starts_with("```HTML") {
            code = code[7..].to_string();
        } else if code.starts_with("```") {
            code = code[3..].to_string();
        }
        if code.ends_with("```") {
            code = code[..code.len() - 3].to_string();
        }
        code = code.trim().to_string();

        // Strategy 3: Extract from <!DOCTYPE to </html>
        let lower = code.to_lowercase();
        if let (Some(doctype_idx), Some(html_end_idx)) = (lower.find("<!doctype"), lower.rfind("</html>")) {
            if html_end_idx > doctype_idx {
                code = code[doctype_idx..html_end_idx + 7].to_string();
            }
        }

        // Strategy 4: If no <!DOCTYPE but has <html
        let lower = code.to_lowercase();
        if !lower.contains("<!doctype") {
            if let (Some(start), Some(end)) = (lower.find("<html"), lower.rfind("</html>")) {
                if end > start {
                    code = code[start..end + 7].to_string();
                }
            }
        }

        code.trim().to_string()
    }

    /// Wrap code into a previewable HTML page if not already complete.
    pub fn wrap_preview(code: &str, title: &str) -> String {
        if code.is_empty() {
            return String::new();
        }
        if code.trim().to_lowercase().starts_with("<!doctype html>") {
            return code.to_string();
        }
        format!(
            r#"<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<style>
body{{margin:0;padding:0;font-family:sans-serif}}
</style>
</head>
<body>
{code}
</body>
</html>"#,
            title = title,
            code = code
        )
    }

    /// Classify LLM error into a stable reason code.
    pub fn classify_llm_error(e: &AppError) -> String {
        e.reason_code().to_string()
    }

    /// Non-streaming generation.
    pub async fn generate(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
    ) -> AppResult<String> {
        if self.config.llm_enabled() {
            match LlmService::get()
                .generate(prompt, current_code, history, model)
                .await
            {
                Ok(code) => {
                    let cleaned = Self::clean_llm_output(&code);
                    if !cleaned.is_empty() {
                        return Ok(cleaned);
                    }
                    if !code.is_empty() {
                        return Ok(code);
                    }
                    Err(AppError::LlmEmptyResponse)
                }
                Err(e) => {
                    tracing::warn!("LLM generation failed: {}", e);
                    if let Some(code) = current_code {
                        tracing::info!("Returning current_code due to LLM failure (protection)");
                        return Ok(code.to_string());
                    }
                    let builtin = builtin_templates::match_builtin(prompt);
                    if !builtin.is_empty() {
                        tracing::warn!("LLM failed; returning matching builtin template");
                        return Ok(builtin);
                    }
                    Err(e)
                }
            }
        } else {
            // LLM not configured
            if let Some(code) = current_code {
                return Ok(code.to_string());
            }
            let builtin = builtin_templates::match_builtin(prompt);
            if !builtin.is_empty() {
                return Ok(builtin);
            }
            Err(AppError::LlmNotConfigured)
        }
    }

    /// Streaming generation with verification. Calls on_event for each GenEvent.
    pub async fn generate_stream(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
        verify: bool,
        on_event: &mut (dyn FnMut(GenEvent) + Send),
    ) -> AppResult<()> {
        // NOTE: on_event MUST be `+ Send` because we are awaited inside a
        // tokio::spawn'ed task (see routers/chat.rs). A non-Send
        // `&mut dyn FnMut` would make the whole future !Send and fail to spawn.
        // --- Primary path: LLM streaming ---
        if self.config.llm_enabled() {
            let mut full_code = String::new();

            match self.try_llm_stream(prompt, current_code, history, model, &mut full_code, on_event).await {
                Ok(()) => {
                    let cleaned = Self::clean_llm_output(&full_code);
                    let final_code = if cleaned.is_empty() { full_code.clone() } else { cleaned };
                    if final_code.is_empty() {
                        return Err(AppError::LlmEmptyResponse);
                    }
                    let files = file_splitter::split_html_to_files(&final_code);
                    let meta = file_splitter::files_meta(&files);

                    // Verification step FIRST, before Done, so the client
                    // receives verifying/verify_progress/verification_result
                    // events while the stream is still open. (If we emitted
                    // Done first, some clients tear down the SSE reader right
                    // away and never see the verification results.)
                    if verify && self.config.sandbox_enabled {
                        self.run_verification(&final_code, on_event).await;
                    }
                    on_event(GenEvent::Done(final_code.clone(), "llm".into(), false, meta));
                    return Ok(());
                }
                Err(e) => {
                    tracing::warn!("LLM streaming failed: {}", e);
                    let reason = Self::classify_llm_error(&e);

                    if let Some(code) = current_code {
                        on_event(GenEvent::Error(
                            format!("本轮未能更新：{}。已为你保留当前页面，可稍后重试。", e),
                            reason,
                            code.to_string(),
                            true,
                        ));
                        return Ok(());
                    }

                    let builtin = builtin_templates::match_builtin(prompt);
                    if !builtin.is_empty() {
                        on_event(GenEvent::Text(format!(
                            "大模型暂时不可用（{}），已为你返回离线内置应用。",
                            e
                        )));
                        let files = file_splitter::split_html_to_files(&builtin);
                        let meta = file_splitter::files_meta(&files);

                        if verify && self.config.sandbox_enabled {
                            self.run_verification(&builtin, on_event).await;
                        }
                        on_event(GenEvent::Done(builtin.clone(), "builtin".into(), true, meta));
                        return Ok(());
                    }

                    on_event(GenEvent::Error(
                        format!("生成失败：{}", e),
                        reason,
                        String::new(),
                        true,
                    ));
                    return Ok(());
                }
            }
        }

        // --- LLM not configured ---
        if let Some(code) = current_code {
            on_event(GenEvent::Error(
                "LLM 未配置（缺少 LLM_API_KEY），本轮未更新，已为你保留当前页面。".into(),
                "llm_not_configured".into(),
                code.to_string(),
                true,
            ));
            return Ok(());
        }

        let builtin = builtin_templates::match_builtin(prompt);
        if !builtin.is_empty() {
            on_event(GenEvent::Text(
                "LLM 未配置，已为你返回离线内置应用。配置 LLM_API_KEY 后可生成任意定制页面。".into(),
            ));
            let files = file_splitter::split_html_to_files(&builtin);
            let meta = file_splitter::files_meta(&files);

            if verify && self.config.sandbox_enabled {
                self.run_verification(&builtin, on_event).await;
            }
            on_event(GenEvent::Done(builtin.clone(), "builtin".into(), true, meta));
            return Ok(());
        }

        on_event(GenEvent::Error(
            "LLM 未配置（缺少 LLM_API_KEY），且该需求没有可用的内置模板。请联系管理员配置 LLM_API_KEY 后重试。".into(),
            "llm_not_configured".into(),
            String::new(),
            true,
        ));
        Ok(())
    }

    async fn try_llm_stream(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
        full_code: &mut String,
        on_event: &mut (dyn FnMut(GenEvent) + Send),
    ) -> AppResult<()> {
        // on_event is `+ Send` here so the future stays Send across await points.
        on_event(GenEvent::Text("正在调用大模型生成页面…".into()));

        LlmService::get()
            .generate_stream_events(prompt, current_code, history, model, &mut |event| {
                match event {
                    StreamEvent::Think(text) => on_event(GenEvent::Think(text)),
                    StreamEvent::Content(text) => {
                        full_code.push_str(&text);
                        on_event(GenEvent::Chunk(text));
                    }
                }
            })
            .await?;
        Ok(())
    }

    async fn run_verification(&self, html: &str, on_event: &mut (dyn FnMut(GenEvent) + Send)) {
        on_event(GenEvent::Verifying);

        use crate::services::verification_runner::VerificationRunner;
        let mut runner = VerificationRunner::new(&self.config);

        match runner.verify(html).await {
            Ok(result) => {
                for scenario in &result.scenarios {
                    on_event(GenEvent::VerifyProgress(
                        scenario.name.clone(),
                        scenario.passed,
                        scenario.message.clone(),
                    ));
                }
                on_event(GenEvent::VerifyResult(result));
            }
            Err(e) => {
                tracing::warn!("Verification failed: {}", e);
                // Verification failure is non-fatal; emit a result with error
                on_event(GenEvent::VerifyResult(VerificationResult {
                    success: false,
                    total_scenarios: 0,
                    passed: 0,
                    failed: 0,
                    duration_ms: 0,
                    scenarios: vec![],
                }));
            }
        }
    }
}
