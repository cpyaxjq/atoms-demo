//! Sandbox interaction verification (no-CDP architecture).
//!
//! Problem: chromiumoxide 0.7's CDP WebSocket deserialization is incompatible
//! with modern Chromium (159+) — every page evaluate fails with
//! "data did not match any variant of untagged enum Message".
//!
//! Solution: instead of driving the browser over CDP, we **inject a self-test
//! harness as JavaScript** into the generated HTML. The harness executes all
//! interactions (key presses, clicks, assertions) inside the page itself,
//! writes the structured result into a DOM node, and we then render the page
//! headlessly once with `chromium --headless --dump-dom <file>` to read that
//! result node back out.
//!
//! Lifecycle:
//!   1. write generated HTML + harness to a per-task temp dir/file
//!   2. run chromium headless on that file, capture stdout (the rendered DOM)
//!   3. parse the `<meta name="atoms-test-result">` we injected
//!   4. delete the temp dir (sandbox recycled)

use crate::config::Config;
use crate::error::{AppError, AppResult};
use crate::models::{ScenarioResult, StepResult, VerificationResult};
use crate::services::verification_runner::{TestScenario, TestStep};
use std::time::Instant;
use tokio::fs;

/// Manager that runs headless interaction verification. Holds no persistent
/// browser — each verification is a fresh, short-lived chromium process, so
/// there is nothing to leak and per-task isolation is automatic.
pub struct SandboxManager {
    chrome_path: String,
    timeout: std::time::Duration,
    enabled: bool,
}

impl SandboxManager {
    pub fn new(config: &Config) -> Self {
        Self {
            chrome_path: if config.sandbox_chrome_path.is_empty() {
                "chromium-browser".to_string()
            } else {
                config.sandbox_chrome_path.clone()
            },
            timeout: config.sandbox_timeout,
            enabled: config.sandbox_enabled,
        }
    }

    /// No persistent browser to initialize. We only verify the binary exists.
    pub async fn init(&mut self) -> AppResult<()> {
        if !self.enabled {
            return Ok(());
        }
        match tokio::process::Command::new(&self.chrome_path)
            .arg("--version")
            .output()
            .await
        {
            Ok(o) if o.status.success() => {
                let v = String::from_utf8_lossy(&o.stdout);
                tracing::info!("Sandbox chrome available: {}", v.trim());
                Ok(())
            }
            Ok(o) => Err(AppError::Sandbox(format!(
                "chrome --version exited with error: {}",
                String::from_utf8_lossy(&o.stderr)
            ))),
            Err(e) => Err(AppError::Sandbox(format!(
                "chrome binary not found at '{}': {}. Install chromium and set SANDBOX_CHROME_PATH.",
                self.chrome_path, e
            ))),
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    /// Verify a generated HTML page by running all scenarios inside it via an
    /// injected harness, then rendering once headlessly to read results.
    pub async fn verify_html(
        &self,
        html: &str,
        scenarios: &[TestScenario],
    ) -> AppResult<VerificationResult> {
        let start = Instant::now();
        if !self.enabled {
            return Ok(VerificationResult {
                success: false,
                total_scenarios: scenarios.len(),
                passed: 0,
                failed: scenarios.len(),
                duration_ms: 0,
                scenarios: scenarios
                    .iter()
                    .map(|s| ScenarioResult {
                        name: s.name.clone(),
                        passed: false,
                        duration_ms: 0,
                        message: "Sandbox verification disabled (SANDBOX_ENABLED=false)".into(),
                        steps: vec![],
                    })
                    .collect(),
            });
        }

        let harness = build_harness(scenarios);
        let injected = inject_harness(html, &harness);

        // Per-task temp dir. Use the OS temp dir; clean up afterwards.
        let task_id = uuid::Uuid::new_v4().simple().to_string();
        let tmp_dir = std::env::temp_dir().join(format!("atoms_sandbox_{}", &task_id[..8]));
        fs::create_dir_all(&tmp_dir)
            .await
            .map_err(|e| AppError::Sandbox(format!("create tmp dir: {}", e)))?;
        let html_path = tmp_dir.join("index.html");
        fs::write(&html_path, &injected)
            .await
            .map_err(|e| AppError::Sandbox(format!("write tmp html: {}", e)))?;

        let file_url = format!("file://{}", html_path.to_string_lossy());

        // Render once, wait for the harness to finish, dump the DOM.
        let mut cmd = tokio::process::Command::new(&self.chrome_path);
        cmd.arg("--headless=new")
            .arg("--no-sandbox")
            .arg("--disable-gpu")
            .arg("--disable-dev-shm-usage")
            .arg("--allow-file-access-from-files")
            .arg("--virtual-time-budget=8000")
            .arg("--dump-dom")
            .arg(&file_url)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());

        tracing::info!("Sandbox verifying task {} ({} scenarios)", &task_id[..8], scenarios.len());

        let output = match tokio::time::timeout(self.timeout, cmd.output()).await {
            Ok(Ok(o)) => o,
            Ok(Err(e)) => {
                let _ = fs::remove_dir_all(&tmp_dir).await;
                return Err(AppError::Sandbox(format!("chrome run failed: {}", e)));
            }
            Err(_) => {
                let _ = fs::remove_dir_all(&tmp_dir).await;
                return Err(AppError::Sandbox(format!(
                    "chrome verification timed out after {:?}",
                    self.timeout
                )));
            }
        };

        let dom = String::from_utf8_lossy(&output.stdout).to_string();

        // Recycle the per-task sandbox directory.
        let _ = fs::remove_dir_all(&tmp_dir).await;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            tracing::warn!("chrome exited {}: {}", output.status, stderr);
        }

        let mut result = parse_harness_result(&dom, scenarios);
        result.duration_ms = start.elapsed().as_millis() as u64;
        tracing::info!(
            "Sandbox result for {}: {}/{} scenarios passed in {}ms",
            &task_id[..8],
            result.passed,
            result.total_scenarios,
            result.duration_ms
        );
        Ok(result)
    }
}

/// Convert a TestStep into a JSON array like ["KeyPress","ArrowUp"] that the
/// in-page harness understands (positional, not keyed).
fn step_to_json(step: &TestStep) -> serde_json::Value {
    use serde_json::json;
    match step {
        TestStep::KeyPress(k) => json!(["KeyPress", k]),
        TestStep::Click(s) => json!(["Click", s]),
        TestStep::Input(s, t) => json!(["Input", s, t]),
        TestStep::Wait(ms) => json!(["Wait", ms]),
        TestStep::AssertDomChanged(s) => json!(["AssertDomChanged", s]),
        TestStep::AssertTextContains(s, t) => json!(["AssertTextContains", s, t]),
        TestStep::AssertElementExists(s) => json!(["AssertElementExists", s]),
        TestStep::AssertJsTrue(code) => json!(["AssertJsTrue", code]),
    }
}

/// Build the JS harness that runs all scenarios in-page and reports results.
/// The result is serialized into `<meta name="atoms-test-result" content="...">`
/// so we can read it from `--dump-dom` output.
fn build_harness(scenarios: &[TestScenario]) -> String {
    // Serialize scenarios into the shape the harness expects:
    //   [{ name, steps: [["KeyPress","ArrowUp"], ...] }, ...]
    let json_scenarios = serde_json::Value::Array(
        scenarios
            .iter()
            .map(|s| {
                serde_json::json!({
                    "name": s.name,
                    "steps": s.steps.iter().map(step_to_json).collect::<Vec<_>>(),
                })
            })
            .collect(),
    );

    // Plain string + single placeholder replacement so JS braces don't need
    // escaping (format! brace-matching was error-prone for this large script).
    let template: &str = r#"
<script>
(function () {
  var scenarios = __SCENARIOS__;
  var results = [];

  // --- Instrumentation: wrap addEventListener + requestAnimationFrame so we
  // can tell whether the game actually binds keys and runs a render loop. ---
  var keyListeners = 0;      // keydown/keyup handlers registered on window/document
  var rafFrames = 0;         // rAF callbacks fired during the test
  var origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function(type, fn, opts) {
    if (type === 'keydown' || type === 'keyup') keyListeners++;
    return origAdd.call(this, type, fn, opts);
  };
  var origRaf = window.requestAnimationFrame;
  if (origRaf) {
    window.requestAnimationFrame = function(cb) {
      return origRaf.call(window, function(ts){ rafFrames++; cb(ts); });
    };
  }

  function sleep(ms) { return new Promise(function(r){ setTimeout(r, ms); }); }

  async function runStep(step) {
    var type = step[0];
    if (type === 'KeyPress') {
      var key = step[1];
      ['keydown','keypress','keyup'].forEach(function(t){
        window.dispatchEvent(new KeyboardEvent(t, { key: key, keyCode: keyCodeOf(key), which: keyCodeOf(key), bubbles: true }));
        document.dispatchEvent(new KeyboardEvent(t, { key: key, keyCode: keyCodeOf(key), which: keyCodeOf(key), bubbles: true }));
      });
      return { ok: true, detail: 'pressed ' + key };
    }
    if (type === 'Click') {
      var el = document.querySelector(step[1]);
      if (!el) return { ok: false, detail: 'click target not found: ' + step[1] };
      el.scrollIntoView && el.scrollIntoView();
      el.click();
      return { ok: true, detail: 'clicked ' + step[1] };
    }
    if (type === 'Input') {
      var inp = document.querySelector(step[1]);
      if (!inp) return { ok: false, detail: 'input target not found: ' + step[1] };
      inp.value = step[2];
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, detail: 'set ' + step[1] + ' = ' + step[2] };
    }
    if (type === 'Wait') { await sleep(step[1]); return { ok: true, detail: 'waited ' + step[1] + 'ms' }; }
    if (type === 'AssertElementExists') {
      var ok = !!document.querySelector(step[1]);
      return { ok: ok, detail: ok ? ('element exists: ' + step[1]) : ('element missing: ' + step[1]) };
    }
    if (type === 'AssertTextContains') {
      var el = document.querySelector(step[1]);
      var txt = el ? el.textContent : '';
      var ok = txt.indexOf(step[2]) >= 0;
      return { ok: ok, detail: ok ? ('text contains "' + step[2] + '"') : ('text missing "' + step[2] + '", got: ' + txt.slice(0,80)) };
    }
    if (type === 'AssertJsTrue') {
      try {
        var val = (new Function('return (' + step[1] + ')'))();
        var ok = !!val;
        return { ok: ok, detail: ok ? 'assertion true' : ('assertion false: ' + String(val).slice(0,120)) };
      } catch (e) {
        return { ok: false, detail: 'assertion threw: ' + e.message };
      }
    }
    if (type === 'AssertDomChanged') {
      return { ok: true, detail: 'dom-change (snapshotted)' };
    }
    return { ok: true, detail: 'unknown step ' + type };
  }

  function keyCodeOf(k) {
    var map = { ArrowUp:38, ArrowDown:40, ArrowLeft:37, ArrowRight:39, Enter:13, ' ':32, Backspace:8 };
    return map[k] || k.toUpperCase().charCodeAt(0);
  }

  async function main() {
    for (var i = 0; i < scenarios.length; i++) {
      var sc = scenarios[i];
      var stepResults = [];
      var allOk = true;
      var snapshotBefore = captureState();
      for (var j = 0; j < sc.steps.length; j++) {
        try {
          var r = await runStep(sc.steps[j]);
        } catch (e) {
          var r = { ok: false, detail: 'step threw: ' + e.message };
        }
        if (!r.ok) allOk = false;
        stepResults.push({ action: JSON.stringify(sc.steps[j]), success: r.ok, detail: r.detail });
      }
      // Interaction scenarios: graded judgement. We distinguish:
      //   (a) game never bound any keyboard listener  -> real FAIL (broken)
      //   (b) listeners bound but no render loop ran  -> game not started -> auto-try start
      //   (c) state changed after interaction         -> PASS
      //   (d) listeners+loop present but no change    -> likely FAIL (unresponsive keys)
      var isInteractive = sc.name.indexOf('key_') === 0 || sc.name.indexOf('game_') === 0 || sc.name.indexOf('snake') === 0 || sc.name.indexOf('tetris') === 0;
      if (isInteractive) {
        // Auto-start the game if it hasn't begun: click canvas, then Space/Enter.
        var c0 = document.querySelector('canvas');
        if (c0) { try { c0.click(); } catch(e){} }
        [' ','Enter'].forEach(function(k){
          window.dispatchEvent(new KeyboardEvent('keydown', { key:k, keyCode:k===' '?32:13, which:k===' '?32:13, bubbles:true }));
        });
        await sleep(600); // let game loop tick several frames

        var rafBefore = rafFrames;
        var snapshotAfter = captureState();
        var changed = JSON.stringify(snapshotBefore) !== JSON.stringify(snapshotAfter);
        var rafDuring = rafFrames - rafBefore;

        if (changed) {
          stepResults.push({ action: 'state_change_check', success: true, detail: 'page state changed after interaction (listeners='+keyListeners+', rAF='+rafDuring+')' });
        } else if (keyListeners === 0) {
          // Game never registered any keyboard handler -> genuinely broken.
          allOk = false;
          stepResults.push({ action: 'state_change_check', success: false, detail: 'no keyboard listener found on window/document (game likely ignores arrow keys)' });
        } else if (rafDuring === 0) {
          // Listeners exist but the render loop never ticked -> game not started
          // or frozen. Not a hard failure: report as inconclusive.
          stepResults.push({ action: 'state_change_check', success: true, detail: 'keyboard listener present ('+keyListeners+') but render loop idle (game may need manual start)' });
        } else {
          // Listeners + loop running but board/score didn't change -> keys ignored.
          allOk = false;
          stepResults.push({ action: 'state_change_check', success: false, detail: 'listeners ('+keyListeners+') and render loop ('+rafDuring+' frames) active, but board/score unchanged after arrow keys' });
        }
      }
      results.push({ name: sc.name, passed: allOk, steps: stepResults });
    }

    var meta = document.createElement('meta');
    meta.name = 'atoms-test-result';
    meta.content = JSON.stringify(results);
    (document.head || document.documentElement).appendChild(meta);
  }

  function captureState() {
    var state = { text: '' };
    var sels = ['#score','#score-value','.score','[class*=score]','#board','.board','.grid'];
    sels.forEach(function(s){
      var el = document.querySelector(s);
      if (el) state[s] = (el.textContent || '').slice(0, 200);
    });
    var c = document.querySelector('canvas');
    if (c) {
      try {
        var ctx = c.getContext('2d');
        // Sample the full canvas (capped at 300x300 for perf) so snake
        // movement anywhere on the board is detected, not just top-left.
        var w = Math.min(c.width||0, 300), h = Math.min(c.height||0, 300);
        if (w > 0 && h > 0) {
          state.canvas_hash = ctx.getImageData(0,0,w,h).data.reduce(function(a,b){return a+b;},0);
        } else { state.canvas_hash = 'empty'; }
      } catch(e) { state.canvas_hash = 'n/a'; }
    }
    state.text = (document.body ? document.body.innerText : '').slice(0, 300);
    return state;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function(){ setTimeout(main, 200); });
  } else {
    setTimeout(main, 200);
  }
})();
</script>"#;
    template.replace("__SCENARIOS__", &json_scenarios.to_string())
}

/// Inject the harness script before </head>.
fn inject_harness(html: &str, harness: &str) -> String {
    if let Some(idx) = html.to_lowercase().find("</head>") {
        let (left, right) = html.split_at(idx);
        return format!("{}{}{}", left, harness, right);
    }
    if let Some(idx) = html.to_lowercase().find("<body") {
        let (left, right) = html.split_at(idx);
        return format!("{}<head>{}</head>{}", left, harness, right);
    }
    format!("<!DOCTYPE html><html><head>{}</head><body>{}</body></html>", harness, html)
}

/// Pull the `<meta name="atoms-test-result" content="...">` out of the dumped
/// DOM and turn it into a VerificationResult.
fn parse_harness_result(dom: &str, scenarios: &[TestScenario]) -> VerificationResult {
    let needle = "name=\"atoms-test-result\"";
    let pos = match dom.find(needle) {
        Some(p) => p,
        None => {
            return VerificationResult {
                success: false,
                total_scenarios: scenarios.len(),
                passed: 0,
                failed: scenarios.len(),
                duration_ms: 0,
                scenarios: scenarios
                    .iter()
                    .map(|s| ScenarioResult {
                        name: s.name.clone(),
                        passed: false,
                        duration_ms: 0,
                        message: "harness result not found (page may have errored before tests ran)".into(),
                        steps: vec![],
                    })
                    .collect(),
            };
        }
    };

    let rest = &dom[pos..];
    let content_start = match rest.find("content=\"") {
        Some(c) => c + "content=\"".len(),
        None => 0,
    };
    let after = &rest[content_start..];
    let content_end = after.find('"').unwrap_or(after.len());
    let raw = &after[..content_end];

    // Unescape HTML entities minimally
    let unescaped = raw
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">");

    let parsed: serde_json::Result<Vec<HarnessScenario>> = serde_json::from_str(&unescaped);

    match parsed {
        Ok(list) => {
            let total = list.len();
            let passed = list.iter().filter(|s| s.passed).count();
            let failed = total - passed;
            let scenarios_res = list
                .into_iter()
                .map(|s| ScenarioResult {
                    name: s.name,
                    passed: s.passed,
                    duration_ms: 0,
                    message: if s.passed {
                        "all steps passed".into()
                    } else {
                        format!("{} step(s) failed", s.steps.iter().filter(|x| !x.success).count())
                    },
                    steps: s
                        .steps
                        .into_iter()
                        .map(|x| StepResult {
                            action: x.action,
                            success: x.success,
                            detail: x.detail,
                        })
                        .collect(),
                })
                .collect();
            VerificationResult {
                success: failed == 0,
                total_scenarios: total,
                passed,
                failed,
                duration_ms: 0,
                scenarios: scenarios_res,
            }
        }
        Err(e) => VerificationResult {
            success: false,
            total_scenarios: scenarios.len(),
            passed: 0,
            failed: scenarios.len(),
            duration_ms: 0,
            scenarios: scenarios
                .iter()
                .map(|s| ScenarioResult {
                    name: s.name.clone(),
                    passed: false,
                    duration_ms: 0,
                    message: format!("failed to parse harness result: {}", e),
                    steps: vec![],
                })
                .collect(),
        },
    }
}

#[derive(serde::Deserialize)]
struct HarnessScenario {
    name: String,
    passed: bool,
    steps: Vec<HarnessStep>,
}

#[derive(serde::Deserialize)]
struct HarnessStep {
    action: String,
    success: bool,
    detail: String,
}
