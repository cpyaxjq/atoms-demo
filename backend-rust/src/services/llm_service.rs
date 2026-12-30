use crate::config::Config;
use crate::error::{AppError, AppResult};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::sync::OnceCell;

const SYSTEM_PROMPT: &str = r#"You are an expert web developer AI assistant. Your task is to generate complete, runnable, self-contained HTML applications based on user descriptions.

## Critical Output Rules:
1. Output MUST be a single complete HTML file with embedded CSS and JavaScript
2. DO NOT wrap your output in markdown code fences (no ```html, no ```)
3. DO NOT include any explanation, commentary, or text before/after the HTML
4. Start with <!DOCTYPE html> and end with </html>
5. The HTML must be fully functional and runnable in any modern browser

## Design Rules:
1. Use modern, clean UI design with good UX
2. Use vanilla JavaScript (no external frameworks unless explicitly requested)
3. All styles should be in a <style> tag, all scripts in a <script> tag
4. Make the app responsive and visually appealing
5. Use CSS Grid or Flexbox for layout
6. Include smooth transitions and micro-interactions
7. If data persistence is needed, use localStorage
8. Add proper error handling and edge case handling
9. Use Chinese for UI text unless the user specifies otherwise
10. Make it look professional - use good color schemes, spacing, and typography

## Iterative Modification:
- If the user provides existing code and asks for changes, modify the existing code
- Keep the overall structure intact, only change/add what the user requests
- Preserve working functionality while adding/modifying requested features

## Quality Standards:
- The app should be immediately usable
- All buttons and interactions should work
- The design should be modern and polished
- Code should be clean and well-structured
- Add comments for complex logic sections

## Game / Interactive App Rules (CRITICAL — otherwise the page looks broken):
1. Canvas games MUST draw the initial frame immediately on page load (call draw() right after canvas setup, not only after the user presses a key). A blank canvas is reported as "display broken".
2. Games should auto-start their render loop (requestAnimationFrame or setInterval) on load so the screen is alive the moment it appears — do NOT wait for the "start" button before drawing anything.
3. Keyboard control must work out of the box: the game should be playable immediately after the page renders, arrow keys should move the character without needing an extra click.
4. Always render the starting scene (snake + food + score) before the user does anything.
5. If a start button exists, clicking it should restart/replay, not be the only way to begin.
"#;

const HISTORY_ASSISTANT_TRUNCATE: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryMsg {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
struct LlmChoice {
    message: Option<LlmMessage>,
}

#[derive(Debug, Deserialize)]
struct LlmMessage {
    content: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LlmResponse {
    choices: Option<Vec<LlmChoice>>,
}

#[derive(Debug, Deserialize)]
struct StreamChunk {
    choices: Option<Vec<StreamChoice>>,
}

#[derive(Debug, Deserialize)]
struct StreamChoice {
    delta: Option<StreamDelta>,
}

#[derive(Debug, Deserialize)]
struct StreamDelta {
    content: Option<String>,
    reasoning_content: Option<String>,
}

pub enum StreamEvent {
    Content(String),
    Think(String),
}

pub struct LlmService {
    config: Config,
    client: Client,
    stream_client: Client,
}

static LLM_INSTANCE: OnceCell<LlmService> = OnceCell::const_new();

impl LlmService {
    pub async fn init(config: &Config) -> anyhow::Result<()> {
        // For non-stream requests: full timeout applies.
        let client = Client::builder()
            .timeout(config.llm_timeout)
            .pool_max_idle_per_host(5)
            .build()?;

        // For streaming: do NOT apply a global timeout (it kills long streams
        // mid-generation). Only limit connection establishment. The SSE stream
        // itself can take as long as the model needs.
        let stream_client = Client::builder()
            .connect_timeout(std::time::Duration::from_secs(30))
            .pool_max_idle_per_host(5)
            .build()?;

        let svc = LlmService {
            config: config.clone(),
            client,
            stream_client,
        };
        LLM_INSTANCE
            .set(svc)
            .map_err(|_| anyhow::anyhow!("LLM service already initialized"))?;
        Ok(())
    }

    pub fn get() -> &'static LlmService {
        LLM_INSTANCE
            .get()
            .expect("LLM service not initialized")
    }

    fn base_url(&self) -> &str {
        self.config.llm_api_base_url.trim_end_matches('/')
    }

    fn endpoint(&self) -> String {
        format!("{}/chat/completions", self.base_url())
    }

    fn headers(&self) -> reqwest::header::HeaderMap {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::AUTHORIZATION,
            reqwest::header::HeaderValue::from_str(&format!("Bearer {}", self.config.llm_api_key))
                .unwrap_or_else(|_| reqwest::header::HeaderValue::from_static("Bearer ")),
        );
        headers.insert(
            reqwest::header::CONTENT_TYPE,
            reqwest::header::HeaderValue::from_static("application/json"),
        );
        headers
    }

    fn build_messages(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
    ) -> Vec<serde_json::Value> {
        let mut messages = vec![serde_json::json!({
            "role": "system",
            "content": SYSTEM_PROMPT,
        })];

        if let Some(hist) = history {
            for msg in hist {
                let content = if msg.role == "assistant" && msg.content.len() > HISTORY_ASSISTANT_TRUNCATE {
                    format!("{}...[truncated]", &msg.content[..HISTORY_ASSISTANT_TRUNCATE])
                } else {
                    msg.content.clone()
                };
                messages.push(serde_json::json!({
                    "role": msg.role,
                    "content": content,
                }));
            }
        }

        let user_content = if let Some(code) = current_code {
            format!(
                "Here is the current HTML code. Please modify it according to my request below.\n\n## Current Code:\n```html\n{}\n```\n\n## Modification Request:\n{}\n\nPlease output the COMPLETE modified HTML file.",
                code, prompt
            )
        } else {
            prompt.to_string()
        };
        messages.push(serde_json::json!({
            "role": "user",
            "content": user_content,
        }));
        messages
    }

    fn build_payload(
        &self,
        prompt: &str,
        stream: bool,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
    ) -> serde_json::Value {
        let messages = self.build_messages(prompt, current_code, history);
        let model_name = model.unwrap_or(&self.config.llm_model);

        let mut payload = serde_json::json!({
            "model": model_name,
            "messages": messages,
            "stream": stream,
            "temperature": 0.7,
            "max_tokens": self.config.llm_max_tokens,
        });

        if self.config.llm_thinking_disabled {
            payload["thinking"] = serde_json::json!({"type": "disabled"});
        }
        payload
    }

    pub async fn generate(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
    ) -> AppResult<String> {
        if !self.config.llm_enabled() {
            return Err(AppError::LlmNotConfigured);
        }

        let url = self.endpoint();
        let payload = self.build_payload(prompt, false, current_code, history, model);

        tracing::info!("LLM request (non-stream): url={} model={}", url, payload["model"]);

        let resp = self.client
            .post(&url)
            .headers(self.headers())
            .json(&payload)
            .send()
            .await?;

        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(AppError::LlmHttp(status.as_u16(), body.chars().take(500).collect()));
        }

        let data: LlmResponse = resp.json().await?;
        let choices = data.choices.unwrap_or_default();
        if choices.is_empty() {
            return Err(AppError::LlmEmptyResponse);
        }
        let content = choices[0]
            .message
            .as_ref()
            .and_then(|m| m.content.as_ref())
            .cloned()
            .unwrap_or_default();

        if content.is_empty() {
            return Err(AppError::LlmEmptyResponse);
        }
        Ok(content)
    }

    pub async fn generate_stream(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
    ) -> AppResult<Vec<StreamEvent>> {
        // Non-streaming fallback that collects all events
        let content = self.generate(prompt, current_code, history, model).await?;
        Ok(vec![StreamEvent::Content(content)])
    }

    pub async fn generate_stream_events(
        &self,
        prompt: &str,
        current_code: Option<&str>,
        history: Option<&Vec<HistoryMsg>>,
        model: Option<&str>,
        on_event: &mut (dyn FnMut(StreamEvent) + Send),
    ) -> AppResult<()> {
        // on_event is `+ Send` so the surrounding future (called from a
        // tokio::spawn'ed task in routers/chat.rs) stays Send.
        if !self.config.llm_enabled() {
            return Err(AppError::LlmNotConfigured);
        }

        let url = self.endpoint();
        let payload = self.build_payload(prompt, true, current_code, history, model);

        tracing::info!("LLM request (stream): url={} model={}", url, payload["model"]);

        let resp = self.stream_client
            .post(&url)
            .headers(self.headers())
            .json(&payload)
            .send()
            .await?;

        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(AppError::LlmHttp(status.as_u16(), body.chars().take(500).collect()));
        }

        use futures::StreamExt;

        let mut stream = resp.bytes_stream();
        let mut buffer = String::new();
        let mut chunk_count = 0;

        while let Some(chunk_result) = stream.next().await {
            let chunk = chunk_result.map_err(|e| AppError::Llm(e.to_string()))?;
            buffer.push_str(&String::from_utf8_lossy(&chunk));

            while let Some(pos) = buffer.find('\n') {
                let line = buffer[..pos].to_string();
                buffer = buffer[pos + 1..].to_string();

                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                if let Some(data_str) = line.strip_prefix("data: ") {
                    if data_str.trim() == "[DONE]" {
                        break;
                    }
                    if let Ok(data) = serde_json::from_str::<StreamChunk>(data_str) {
                        let choices = data.choices.unwrap_or_default();
                        if choices.is_empty() {
                            continue;
                        }
                        if let Some(delta) = &choices[0].delta {
                            if let Some(reasoning) = &delta.reasoning_content {
                                on_event(StreamEvent::Think(reasoning.clone()));
                            }
                            if let Some(content) = &delta.content {
                                if !content.is_empty() {
                                    chunk_count += 1;
                                    on_event(StreamEvent::Content(content.clone()));
                                }
                            }
                        }
                    }
                }
            }
        }

        if chunk_count == 0 {
            return Err(AppError::LlmEmptyResponse);
        }

        tracing::info!("LLM stream finished: chunks={}", chunk_count);
        Ok(())
    }
}
