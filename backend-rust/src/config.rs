use std::env;
use std::time::Duration;

#[derive(Clone, Debug)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub llm_api_base_url: String,
    pub llm_api_key: String,
    pub llm_model: String,
    pub llm_verify_ssl: bool,
    pub llm_max_tokens: u32,
    pub llm_timeout: Duration,
    pub llm_thinking_disabled: bool,
    pub extra_models: Vec<String>,
    pub cors_origins: String,
    pub rate_limit_chat: u32,
    pub rate_limit_global: u32,
    pub sandbox_enabled: bool,
    pub sandbox_timeout: Duration,
    pub sandbox_headless: bool,
    pub sandbox_max_concurrent: usize,
    // Explicit path to the chrome/chromium binary. Empty = let chromiumoxide
    // auto-detect (it looks for "chromium"). On Rocky Linux the package
    // installs as "chromium-browser", so set SANDBOX_CHROME_PATH=/usr/bin/chromium-browser.
    pub sandbox_chrome_path: String,
    pub app_name: String,
    pub app_version: String,
}

impl Config {
    pub fn from_env() -> Self {
        Self {
            host: env_or("HOST", "0.0.0.0"),
            port: env_or("PORT", "8000").parse().unwrap_or(8000),
            database_url: env_or("DATABASE_URL", "sqlite://./data/atoms.db"),
            llm_api_base_url: env_or("LLM_API_BASE_URL", ""),
            llm_api_key: env_or("LLM_API_KEY", ""),
            llm_model: env_or("LLM_MODEL", ""),
            llm_verify_ssl: env_or("LLM_VERIFY_SSL", "true").parse().unwrap_or(true),
            // 16384 is enough for a full single-file HTML app and keeps
            // generation latency reasonable (32768 made glm-5.4 non-streaming
            // requests take >150s). Tune via LLM_MAX_TOKENS if needed.
            llm_max_tokens: env_or("LLM_MAX_TOKENS", "16384").parse().unwrap_or(16384),
            llm_timeout: Duration::from_secs(
                env_or("LLM_TIMEOUT", "300").parse().unwrap_or(300),
            ),
            llm_thinking_disabled: env_or("LLM_THINKING_DISABLED", "true")
                .parse()
                .unwrap_or(true),
            extra_models: env_or("EXTRA_MODELS", "")
                .split(',')
                .filter(|s| !s.is_empty())
                .map(|s| s.trim().to_string())
                .collect(),
            cors_origins: env_or("CORS_ORIGINS", "*"),
            rate_limit_chat: env_or("RATE_LIMIT_CHAT", "10").parse().unwrap_or(10),
            rate_limit_global: env_or("RATE_LIMIT_GLOBAL", "60").parse().unwrap_or(60),
            sandbox_enabled: env_or("SANDBOX_ENABLED", "true")
                .parse()
                .unwrap_or(true),
            sandbox_timeout: Duration::from_secs(
                env_or("SANDBOX_TIMEOUT", "30").parse().unwrap_or(30),
            ),
            sandbox_headless: env_or("SANDBOX_HEADLESS", "true")
                .parse()
                .unwrap_or(true),
            sandbox_max_concurrent: env_or("SANDBOX_MAX_CONCURRENT", "3")
                .parse()
                .unwrap_or(3),
            sandbox_chrome_path: env_or("SANDBOX_CHROME_PATH", ""),
            app_name: env_or("APP_NAME", "Atoms-Demo"),
            app_version: env_or("APP_VERSION", "3.0.0"),
        }
    }

    pub fn llm_enabled(&self) -> bool {
        !self.llm_api_key.is_empty()
    }

    pub fn cors_origin_list(&self) -> Vec<String> {
        if self.cors_origins == "*" {
            vec!["*".to_string()]
        } else {
            self.cors_origins
                .split(',')
                .map(|s| s.trim().to_string())
                .collect()
        }
    }

    pub fn all_models(&self) -> Vec<String> {
        let mut models = vec![self.llm_model.clone()];
        for m in &self.extra_models {
            if !models.contains(m) {
                models.push(m.clone());
            }
        }
        models
    }
}

fn env_or(key: &str, default: &str) -> String {
    env::var(key).unwrap_or_else(|_| default.to_string())
}
