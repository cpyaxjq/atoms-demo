use crate::config::Config;
use crate::error::{AppError, AppResult};
use chromiumoxide::browser::{Browser, BrowserConfig};
use chromiumoxide::page::Page;
use chromiumoxide::cdp::browser_protocol::page::CaptureScreenshotParams;
use futures::StreamExt;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Semaphore;
use uuid::Uuid;

/// A sandbox is an isolated browser page that can run generated HTML.
pub struct Sandbox {
    pub id: String,
    pub page: Page,
}

impl Sandbox {
    pub fn new(page: Page) -> Self {
        Self {
            id: Uuid::new_v4().to_string()[..8].to_string(),
            page,
        }
    }

    /// Load HTML content into the sandbox page.
    pub async fn load_html(&self, html: &str) -> AppResult<()> {
        self.page
            .set_content(html)
            .await
            .map_err(|e| AppError::Sandbox(format!("Failed to set content: {}", e)))?;
        Ok(())
    }

    /// Execute JavaScript and return the result as a string.
    pub async fn execute_js(&self, script: &str) -> AppResult<String> {
        let result = self
            .page
            .evaluate(script)
            .await
            .map_err(|e| AppError::Sandbox(format!("JS execution failed: {}", e)))?;
        Ok(result.into_value::<serde_json::Value>().ok().map(|v| v.to_string()).unwrap_or_default())
    }

    /// Simulate a key press.
    pub async fn keypress(&self, key: &str) -> AppResult<()> {
        // Use CDP Input.dispatchKeyEvent via evaluate
        let script = format!(
            r#"(() => {{
                const ev = new KeyboardEvent('keydown', {{ key: '{}' }});
                document.dispatchEvent(ev);
                const ev2 = new KeyboardEvent('keyup', {{ key: '{}' }});
                document.dispatchEvent(ev2);
                return true;
            }})()"#,
            key, key
        );
        self.execute_js(&script).await?;
        Ok(())
    }

    /// Simulate a click on an element matching the CSS selector.
    pub async fn click(&self, selector: &str) -> AppResult<()> {
        let element = self
            .page
            .find_element(selector)
            .await
            .map_err(|e| AppError::Sandbox(format!("Element not found: {} -> {}", selector, e)))?;
        element
            .click()
            .await
            .map_err(|e| AppError::Sandbox(format!("Click failed: {}", e)))?;
        Ok(())
    }

    /// Simulate typing text into an input element.
    pub async fn input_text(&self, selector: &str, text: &str) -> AppResult<()> {
        let element = self
            .page
            .find_element(selector)
            .await
            .map_err(|e| AppError::Sandbox(format!("Input element not found: {} -> {}", selector, e)))?;
        element
            .type_str(text)
            .await
            .map_err(|e| AppError::Sandbox(format!("Type failed: {}", e)))?;
        Ok(())
    }

    /// Get the text content of an element.
    pub async fn get_text(&self, selector: &str) -> AppResult<String> {
        let script = format!(
            r#"(() => {{
                const el = document.querySelector('{}');
                return el ? el.textContent : null;
            }})()"#,
            selector
        );
        self.execute_js(&script).await
    }

    /// Get the inner HTML of an element.
    pub async fn get_inner_html(&self, selector: &str) -> AppResult<String> {
        let script = format!(
            r#"(() => {{
                const el = document.querySelector('{}');
                return el ? el.innerHTML : null;
            }})()"#,
            selector
        );
        self.execute_js(&script).await
    }

    /// Check if an element exists.
    pub async fn element_exists(&self, selector: &str) -> AppResult<bool> {
        let script = format!(
            r#"(() => {{ return !!document.querySelector('{}'); }})()"#,
            selector
        );
        let result = self.execute_js(&script).await?;
        Ok(result == "true")
    }

    /// Capture a screenshot as base64 PNG.
    pub async fn screenshot(&self) -> AppResult<String> {
        let bytes = self
            .page
            .screenshot(CaptureScreenshotParams::builder().build())
            .await
            .map_err(|e| AppError::Sandbox(format!("Screenshot failed: {}", e)))?;
        Ok(base64_encode(&bytes))
    }

    /// Wait for a given duration.
    pub async fn wait(&self, ms: u64) {
        tokio::time::sleep(Duration::from_millis(ms)).await;
    }
}

/// Manages browser instances and sandbox lifecycle with concurrency limits.
pub struct SandboxManager {
    browser: Option<Browser>,
    semaphore: Arc<Semaphore>,
    timeout: Duration,
    headless: bool,
    chrome_path: String,
}

impl SandboxManager {
    pub fn new(config: &Config) -> Self {
        Self {
            browser: None,
            semaphore: Arc::new(Semaphore::new(config.sandbox_max_concurrent)),
            timeout: config.sandbox_timeout,
            headless: config.sandbox_headless,
            chrome_path: config.sandbox_chrome_path.clone(),
        }
    }

    /// Initialize the browser instance.
    pub async fn init(&mut self) -> AppResult<()> {
        let mut builder = BrowserConfig::builder().arg("--no-sandbox");
        if self.headless {
            builder = builder.arg("--headless=new");
        }
        // Rocky Linux installs the chromium binary as "chromium-browser" not
        // "chromium", so chromiumoxide's auto-detect (which looks for
        // "chromium") would miss it. chromiumoxide honors the CHROME env var
        // as the explicit binary path — set it once here before launch.
        if !self.chrome_path.is_empty() {
            tracing::info!("Sandbox using chrome binary: {}", self.chrome_path);
            // SAFETY: this runs single-threaded during startup before any
            // parallel browser launch; chromiumoxide reads CHROME at launch.
            unsafe {
                std::env::set_var("CHROME", &self.chrome_path);
            }
        }

        let config = builder
            .build()
            .map_err(|e| AppError::Sandbox(format!("Browser config error: {}", e)))?;

        let (browser, mut handler) = Browser::launch(config)
            .await
            .map_err(|e| AppError::Sandbox(format!("Browser launch failed: {}", e)))?;

        // Spawn the handler to process browser events
        tokio::spawn(async move {
            while let Some(_event) = handler.next().await {}
        });

        self.browser = Some(browser);
        tracing::info!("Sandbox browser initialized");
        Ok(())
    }

    /// Create a new sandbox (isolated browser page).
    pub async fn create_sandbox(&self) -> AppResult<Sandbox> {
        let browser = self
            .browser
            .as_ref()
            .ok_or_else(|| AppError::Sandbox("Browser not initialized".into()))?;

        let _permit = self
            .semaphore
            .acquire()
            .await
            .map_err(|e| AppError::Sandbox(format!("Semaphore error: {}", e)))?;

        let page = tokio::time::timeout(self.timeout, browser.new_page("about:blank"))
            .await
            .map_err(|_| AppError::Sandbox("Timeout creating sandbox page".into()))?
            .map_err(|e| AppError::Sandbox(format!("Failed to create page: {}", e)))?;

        let sandbox = Sandbox::new(page);
        tracing::info!("Created sandbox {}", sandbox.id);
        Ok(sandbox)
    }

    /// Destroy a sandbox (close the page).
    pub async fn destroy_sandbox(&self, sandbox: Sandbox) -> AppResult<()> {
        tracing::info!("Destroying sandbox {}", sandbox.id);
        // Page is dropped here, which closes it
        drop(sandbox);
        Ok(())
    }

    /// Run a closure with a sandbox, automatically cleaning up afterwards.
    pub async fn with_sandbox<F, R>(&self, f: F) -> AppResult<R>
    where
        F: std::future::Future<Output = AppResult<R>>,
    {
        let sandbox = self.create_sandbox().await?;
        let result = tokio::time::timeout(self.timeout, f).await;
        self.destroy_sandbox(sandbox).await?;

        match result {
            Ok(inner) => inner,
            Err(_) => Err(AppError::Sandbox("Sandbox operation timed out".into())),
        }
    }
}

/// Simple base64 encoding for screenshots.
fn base64_encode(data: &[u8]) -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        result.push(CHARS[((n >> 18) & 63) as usize] as char);
        result.push(CHARS[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            result.push(CHARS[((n >> 6) & 63) as usize] as char);
        } else {
            result.push('=');
        }
        if chunk.len() > 2 {
            result.push(CHARS[(n & 63) as usize] as char);
        } else {
            result.push('=');
        }
    }
    result
}
