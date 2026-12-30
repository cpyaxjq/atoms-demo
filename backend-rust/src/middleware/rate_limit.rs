use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::Next;
use axum::response::Response;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

#[derive(Clone)]
pub struct RateLimitConfig {
    pub chat_limit: u32,
    pub global_limit: u32,
}

#[derive(Clone)]
pub struct RateLimiter {
    config: RateLimitConfig,
    // (ip, path_prefix) -> (count, window_start)
    counters: Arc<Mutex<HashMap<String, (u32, Instant)>>>,
}

impl RateLimiter {
    pub fn new(config: RateLimitConfig) -> Self {
        Self {
            config,
            counters: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn check(&self, ip: &str, is_chat: bool) -> bool {
        let key = if is_chat {
            format!("chat:{}", ip)
        } else {
            format!("global:{}", ip)
        };

        let limit = if is_chat { self.config.chat_limit } else { self.config.global_limit };
        let now = Instant::now();
        let window = Duration::from_secs(60);

        let mut counters = self.counters.lock().await;
        let entry = counters.entry(key).or_insert((0, now));

        if now.duration_since(entry.1) > window {
            *entry = (1, now);
            true
        } else if entry.0 < limit {
            entry.0 += 1;
            true
        } else {
            false
        }
    }
}

/// Extract client IP from request.
///
/// We trust X-Forwarded-For / X-Real-IP ONLY because nginx is the only
/// reverse proxy in front of this service and overwrites/sets these headers
/// (see deploy/nginx-atoms.conf). Without the proxy, a malicious client could
/// spoof these headers to bypass the limiter.
pub fn get_client_ip(req: &Request) -> String {
    if let Some(real_ip) = req.headers().get("x-real-ip") {
        if let Ok(s) = real_ip.to_str() {
            let s = s.trim();
            if !s.is_empty() {
                return s.to_string();
            }
        }
    }
    if let Some(forwarded) = req.headers().get("x-forwarded-for") {
        if let Ok(s) = forwarded.to_str() {
            if let Some(first) = s.split(',').next() {
                let first = first.trim();
                if !first.is_empty() {
                    return first.to_string();
                }
            }
        }
    }
    "unknown".to_string()
}

/// Axum middleware that enforces rate limits per client IP.
///
/// Mounted on the whole /api router. /api/chat gets the stricter chat_limit;
/// every other API path gets global_limit.
pub async fn rate_limit_middleware(
    State(limiter): State<Arc<RateLimiter>>,
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let ip = get_client_ip(&req);
    let path = req.uri().path().to_string();
    let is_chat = path.starts_with("/api/chat");

    if !limiter.check(&ip, is_chat).await {
        tracing::warn!(ip = %ip, path = %path, "rate limit exceeded");
        return Err(StatusCode::TOO_MANY_REQUESTS);
    }
    Ok(next.run(req).await)
}
