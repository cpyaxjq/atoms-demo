use axum::extract::{ConnectInfo, Request};
use axum::middleware::Next;
use axum::response::Response;
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use tower_http::services::fs::ServeDir;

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
pub fn get_client_ip(req: &Request) -> String {
    // Try X-Forwarded-For first (behind proxy)
    if let Some(forwarded) = req.headers().get("x-forwarded-for") {
        if let Ok(s) = forwarded.to_str() {
            if let Some(first) = s.split(',').next() {
                return first.trim().to_string();
            }
        }
    }
    // Try X-Real-IP
    if let Some(real_ip) = req.headers().get("x-real-ip") {
        if let Ok(s) = real_ip.to_str() {
            return s.to_string();
        }
    }
    // Fallback
    "unknown".to_string()
}
