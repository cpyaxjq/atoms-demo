use axum::extract::Request;
use axum::middleware::Next;
use axum::response::Response;
use axum::http::HeaderValue;
use uuid::Uuid;

/// Add a unique request ID to each request for tracing.
pub async fn request_id(mut req: Request, next: Next) -> Response {
    let id = Uuid::now_v4().to_string()[..8].to_string();

    // Store in request extensions for handlers to access
    req.extensions_mut().insert(RequestId(id.clone()));

    let mut response = next.run(req).await;

    // Add to response headers
    if let Ok(val) = HeaderValue::from_str(&id) {
        response.headers_mut().insert("X-Request-ID", val);
    }

    response
}

#[derive(Clone, Debug)]
pub struct RequestId(pub String);

impl std::fmt::Display for RequestId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}
