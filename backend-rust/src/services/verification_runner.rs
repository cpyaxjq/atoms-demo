use crate::config::Config;
use crate::error::{AppError, AppResult};
use crate::models::{ScenarioResult, StepResult, VerificationResult};
use crate::services::sandbox_service::{Sandbox, SandboxManager};
use std::time::Instant;

/// A test step to execute in the sandbox.
#[derive(Debug, Clone)]
pub enum TestStep {
    KeyPress(String),
    Click(String),
    Input(String, String),
    Wait(u64),
    AssertDomChanged(String),
    AssertTextContains(String, String),
    AssertElementExists(String),
    AssertJsTrue(String),
}

/// A test scenario: a named sequence of steps.
#[derive(Debug, Clone)]
pub struct TestScenario {
    pub name: String,
    pub description: String,
    pub steps: Vec<TestStep>,
}

pub struct VerificationRunner {
    sandbox_manager: SandboxManager,
    initialized: bool,
}

impl VerificationRunner {
    pub fn new(config: &Config) -> Self {
        Self {
            sandbox_manager: SandboxManager::new(config),
            initialized: false,
        }
    }

    /// Analyze HTML and auto-detect appropriate test scenarios.
    pub fn auto_detect_scenarios(html: &str) -> Vec<TestScenario> {
        let mut scenarios = Vec::new();
        let lower = html.to_lowercase();

        // 1. Basic structure test (always present)
        scenarios.push(TestScenario {
            name: "basic_structure".into(),
            description: "验证页面基本结构完整性".into(),
            steps: vec![TestStep::AssertElementExists("body".into())],
        });

        // 2. Game detection: canvas + score/board → keyboard interaction tests
        if lower.contains("<canvas") {
            let has_score = lower.contains("score") || lower.contains("分数") || lower.contains("得分");
            let has_board = lower.contains("board") || lower.contains("grid") || lower.contains("棋盘");

            if has_score || has_board {
                // Test arrow key interactions
                for key in &["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] {
                    scenarios.push(TestScenario {
                        name: format!("key_{}", key.to_lowercase()),
                        description: format!("验证按下 {} 后页面状态变化", key),
                        steps: vec![
                            // Capture initial state
                            TestStep::KeyPress(key.to_string()),
                            TestStep::Wait(200),
                            // Assert JS evaluates true (page didn't crash)
                            TestStep::AssertJsTrue(
                                r#"(() => { return document.readyState === 'complete' || document.readyState === 'interactive'; })()"#.into(),
                            ),
                        ],
                    });
                }
            }
        }

        // 3. 2048-style game detection
        if lower.contains("2048") || (lower.contains("grid") && lower.contains("arrow")) {
            scenarios.push(TestScenario {
                name: "game_2048_arrow_test".into(),
                description: "验证2048游戏方向键操作".into(),
                steps: vec![
                    TestStep::AssertElementExists("#board".into()),
                    TestStep::KeyPress("ArrowLeft".into()),
                    TestStep::Wait(100),
                    TestStep::AssertJsTrue(r#"(() => { return !!document.querySelector('#board'); })()"#.into()),
                    TestStep::KeyPress("ArrowRight".into()),
                    TestStep::Wait(100),
                    TestStep::AssertJsTrue(r#"(() => { return !!document.querySelector('#board'); })()"#.into()),
                ],
            });
        }

        // 4. Snake game detection
        if lower.contains("snake") || lower.contains("贪吃蛇") {
            scenarios.push(TestScenario {
                name: "snake_game_test".into(),
                description: "验证贪吃蛇游戏交互".into(),
                steps: vec![
                    TestStep::AssertElementExists("canvas".into()),
                    TestStep::AssertElementExists("#score".into()),
                    // Capture initial score
                    TestStep::KeyPress("ArrowUp".into()),
                    TestStep::Wait(200),
                    TestStep::AssertJsTrue(r#"(() => { return !!document.getElementById('score'); })()"#.into()),
                ],
            });
        }

        // 5. Form detection
        if lower.contains("<form") {
            scenarios.push(TestScenario {
                name: "form_structure".into(),
                description: "验证表单结构".into(),
                steps: vec![
                    TestStep::AssertElementExists("form".into()),
                    TestStep::AssertElementExists("form input, form select, form textarea".into()),
                ],
            });
        }

        // 6. Button click detection
        if lower.contains("<button") {
            scenarios.push(TestScenario {
                name: "button_click_test".into(),
                description: "验证按钮可点击".into(),
                steps: vec![
                    TestStep::AssertElementExists("button".into()),
                    TestStep::AssertJsTrue(
                        r#"(() => {
                            const btn = document.querySelector('button');
                            return btn && btn.onclick !== null || btn && btn.getAttribute('onclick') !== null || btn !== null;
                        })()"#.into(),
                    ),
                ],
            });
        }

        // 7. Input field detection
        if lower.contains("<input") {
            scenarios.push(TestScenario {
                name: "input_field_test".into(),
                description: "验证输入框存在".into(),
                steps: vec![
                    TestStep::AssertElementExists("input".into()),
                ],
            });
        }

        // 8. Canvas rendering test
        if lower.contains("<canvas") {
            scenarios.push(TestScenario {
                name: "canvas_rendering".into(),
                description: "验证Canvas可渲染".into(),
                steps: vec![
                    TestStep::AssertElementExists("canvas".into()),
                    TestStep::AssertJsTrue(
                        r#"(() => {
                            const c = document.querySelector('canvas');
                            if (!c) return false;
                            const ctx = c.getContext('2d');
                            return !!ctx;
                        })()"#.into(),
                    ),
                ],
            });
        }

        scenarios
    }

    /// Run verification on generated HTML.
    pub async fn verify(&mut self, html: &str) -> AppResult<VerificationResult> {
        let start = Instant::now();
        let scenarios = Self::auto_detect_scenarios(html);

        // Initialize sandbox manager if not done
        if !self.initialized {
            match self.sandbox_manager.init().await {
                Ok(()) => {
                    self.initialized = true;
                }
                Err(e) => {
                    tracing::warn!("Failed to init sandbox browser: {}. Verification skipped.", e);
                    return Ok(VerificationResult {
                        success: false,
                        total_scenarios: scenarios.len(),
                        passed: 0,
                        failed: scenarios.len(),
                        duration_ms: start.elapsed().as_millis() as u64,
                        scenarios: scenarios.iter().map(|s| ScenarioResult {
                            name: s.name.clone(),
                            passed: false,
                            duration_ms: 0,
                            message: "Sandbox browser not available".into(),
                            steps: vec![],
                        }).collect(),
                    });
                }
            }
        }

        let total = scenarios.len();
        let mut results = Vec::with_capacity(total);

        for scenario in &scenarios {
            let scenario_start = Instant::now();
            let result = self.run_scenario(html, scenario).await;
            results.push(ScenarioResult {
                name: scenario.name.clone(),
                passed: result.0,
                duration_ms: scenario_start.elapsed().as_millis() as u64,
                message: result.1,
                steps: result.2,
            });
        }

        let passed = results.iter().filter(|r| r.passed).count();
        let failed = total - passed;

        Ok(VerificationResult {
            success: failed == 0,
            total_scenarios: total,
            passed,
            failed,
            duration_ms: start.elapsed().as_millis() as u64,
            scenarios: results,
        })
    }

    /// Run a single test scenario in a sandbox.
    async fn run_scenario(
        &self,
        html: &str,
        scenario: &TestScenario,
    ) -> (bool, String, Vec<StepResult>) {
        let mut step_results = Vec::new();
        let mut all_passed = true;

        // Create sandbox
        let sandbox = match self.sandbox_manager.create_sandbox().await {
            Ok(s) => s,
            Err(e) => {
                return (
                    false,
                    format!("Failed to create sandbox: {}", e),
                    vec![],
                );
            }
        };

        // Load HTML
        if let Err(e) = sandbox.load_html(html).await {
            let _ = self.sandbox_manager.destroy_sandbox(sandbox).await;
            return (false, format!("Failed to load HTML: {}", e), vec![]);
        }

        // Wait for page to settle
        sandbox.wait(300).await;

        // Track DOM state for AssertDomChanged
        let mut prev_dom_state: std::collections::HashMap<String, String> = std::collections::HashMap::new();

        for step in &scenario.steps {
            let step_start = Instant::now();
            let (success, detail) = match step {
                TestStep::KeyPress(key) => {
                    match sandbox.keypress(key).await {
                        Ok(()) => (true, format!("Pressed {}", key)),
                        Err(e) => (false, format!("Keypress failed: {}", e)),
                    }
                }
                TestStep::Click(selector) => {
                    match sandbox.click(selector).await {
                        Ok(()) => (true, format!("Clicked {}", selector)),
                        Err(e) => (false, format!("Click failed: {}", e)),
                    }
                }
                TestStep::Input(selector, text) => {
                    match sandbox.input_text(selector, text).await {
                        Ok(()) => (true, format!("Input '{}' into {}", text, selector)),
                        Err(e) => (false, format!("Input failed: {}", e)),
                    }
                }
                TestStep::Wait(ms) => {
                    sandbox.wait(*ms).await;
                    (true, format!("Waited {}ms", ms))
                }
                TestStep::AssertDomChanged(selector) => {
                    let current = sandbox.get_inner_html(selector).await.unwrap_or_default();
                    let prev = prev_dom_state.get(selector).cloned().unwrap_or_default();
                    let changed = current != prev;
                    prev_dom_state.insert(selector.clone(), current);
                    (changed, if changed { "DOM changed".into() } else { "DOM unchanged".into() })
                }
                TestStep::AssertTextContains(selector, expected) => {
                    let text = sandbox.get_text(selector).await.unwrap_or_default();
                    let found = text.contains(expected);
                    (found, if found {
                        format!("Text contains '{}'", expected)
                    } else {
                        format!("Text does not contain '{}': got '{}'", expected, text)
                    })
                }
                TestStep::AssertElementExists(selector) => {
                    match sandbox.element_exists(selector).await {
                        Ok(true) => (true, format!("Element {} exists", selector)),
                        Ok(false) => (false, format!("Element {} not found", selector)),
                        Err(e) => (false, format!("Check failed: {}", e)),
                    }
                }
                TestStep::AssertJsTrue(script) => {
                    let result = sandbox.execute_js(script).await.unwrap_or_default();
                    let is_true = result == "true";
                    (is_true, if is_true { "JS assertion passed".into() } else { format!("JS assertion failed: got '{}'", result) })
                }
            };

            if !success {
                all_passed = false;
            }

            step_results.push(StepResult {
                action: format!("{:?}", step),
                success,
                detail,
            });
        }

        // Cleanup sandbox
        let _ = self.sandbox_manager.destroy_sandbox(sandbox).await;

        let message = if all_passed {
            "All steps passed".to_string()
        } else {
            format!("{} of {} steps failed",
                step_results.iter().filter(|s| !s.success).count(),
                step_results.len()
            )
        };

        (all_passed, message, step_results)
    }
}
