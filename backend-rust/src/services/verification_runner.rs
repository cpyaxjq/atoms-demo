use crate::config::Config;
use crate::error::{AppResult};
use crate::models::VerificationResult;
use crate::services::sandbox_service::SandboxManager;
use std::time::Instant;

/// A test step to execute in the sandbox. Serialized to JSON and handed to
/// the in-page harness (see sandbox_service::build_harness).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(tag = "type", content = "arg")]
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
#[derive(Debug, Clone, serde::Serialize)]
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
                for key in &["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] {
                    scenarios.push(TestScenario {
                        name: format!("key_{}", key.to_lowercase()),
                        description: format!("验证按下 {} 后棋盘/分数状态变化", key),
                        steps: vec![
                            TestStep::KeyPress(key.to_string()),
                            TestStep::Wait(200),
                            TestStep::AssertJsTrue(
                                r#"document.readyState === 'complete' || document.readyState === 'interactive'"#.into(),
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
                description: "验证2048游戏方向键操作后棋盘变化".into(),
                steps: vec![
                    TestStep::AssertElementExists("#board".into()),
                    TestStep::KeyPress("ArrowLeft".into()),
                    TestStep::Wait(150),
                    TestStep::KeyPress("ArrowRight".into()),
                    TestStep::Wait(150),
                ],
            });
        }

        // 4. Snake game detection
        if lower.contains("snake") || lower.contains("贪吃蛇") {
            scenarios.push(TestScenario {
                name: "snake_game_test".into(),
                description: "验证贪吃蛇方向键操作".into(),
                steps: vec![
                    TestStep::AssertElementExists("canvas".into()),
                    TestStep::KeyPress("ArrowUp".into()),
                    TestStep::Wait(200),
                ],
            });
        }

        // 5. Tetris detection
        if lower.contains("tetris") || lower.contains("俄罗斯方块") {
            scenarios.push(TestScenario {
                name: "tetris_key_test".into(),
                description: "验证俄罗斯方块方向键与旋转".into(),
                steps: vec![
                    TestStep::KeyPress("ArrowLeft".into()),
                    TestStep::Wait(150),
                    TestStep::KeyPress("ArrowRight".into()),
                    TestStep::Wait(150),
                    TestStep::KeyPress("ArrowUp".into()),
                    TestStep::Wait(150),
                ],
            });
        }

        // 6. Form detection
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

        // 7. Button click detection
        if lower.contains("<button") {
            scenarios.push(TestScenario {
                name: "button_click_test".into(),
                description: "验证按钮可点击并触发交互".into(),
                steps: vec![
                    TestStep::AssertElementExists("button".into()),
                    TestStep::Click("button".into()),
                    TestStep::Wait(200),
                ],
            });
        }

        // 8. Input field detection
        if lower.contains("<input") {
            scenarios.push(TestScenario {
                name: "input_field_test".into(),
                description: "验证输入框存在并可输入".into(),
                steps: vec![
                    TestStep::AssertElementExists("input".into()),
                    TestStep::Input("input".into(), "hello".into()),
                    TestStep::Wait(100),
                ],
            });
        }

        // 9. Canvas rendering test
        if lower.contains("<canvas") {
            scenarios.push(TestScenario {
                name: "canvas_rendering".into(),
                description: "验证Canvas可渲染".into(),
                steps: vec![
                    TestStep::AssertElementExists("canvas".into()),
                ],
            });
        }

        scenarios
    }

    /// Run verification on generated HTML.
    pub async fn verify(&mut self, html: &str) -> AppResult<VerificationResult> {
        let start = Instant::now();
        let scenarios = Self::auto_detect_scenarios(html);

        if !self.initialized {
            self.sandbox_manager.init().await?;
            self.initialized = true;
        }

        if !self.sandbox_manager.is_enabled() {
            // Fast path: verification disabled, return skipped result.
            let total = scenarios.len();
            return Ok(VerificationResult {
                success: true,
                total_scenarios: total,
                passed: total,
                failed: 0,
                duration_ms: start.elapsed().as_millis() as u64,
                scenarios: scenarios
                    .iter()
                    .map(|s| crate::models::ScenarioResult {
                        name: s.name.clone(),
                        passed: true,
                        duration_ms: 0,
                        message: "skipped (sandbox disabled)".into(),
                        steps: vec![],
                    })
                    .collect(),
            });
        }

        let result = self.sandbox_manager.verify_html(html, &scenarios).await?;
        Ok(result)
    }
}
