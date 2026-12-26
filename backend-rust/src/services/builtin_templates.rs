/// Built-in template generators for offline/fallback mode.
/// Template HTML is stored as separate files and loaded via include_str!.

// Template HTML content (loaded at compile time)
const CALCULATOR: &str = include_str!("../../templates/calculator.html");
const TODO_LIST: &str = include_str!("../../templates/todo_list.html");
const SNAKE_GAME: &str = include_str!("../../templates/snake_game.html");
const CLOCK: &str = include_str!("../../templates/clock.html");
const PAINT: &str = include_str!("../../templates/paint.html");
const NOTES: &str = include_str!("../../templates/notes.html");
const QUIZ: &str = include_str!("../../templates/quiz.html");
const POMODORO: &str = include_str!("../../templates/pomodoro.html");
const COLOR_PICKER: &str = include_str!("../../templates/color_picker.html");
const FORM_BUILDER: &str = include_str!("../../templates/form_builder.html");
const WEATHER_DASHBOARD: &str = include_str!("../../templates/weather_dashboard.html");
const GAME_2048: &str = include_str!("../../templates/game_2048.html");

/// Match a prompt to a built-in template. Returns HTML or empty string.
pub fn match_builtin(prompt: &str) -> String {
    let p = prompt.to_lowercase();

    let templates: &[(&str, &str, &[&str])] = &[
        ("calculator", CALCULATOR, &["计算器", "calculator", "计算"]),
        ("todo_list", TODO_LIST, &["待办", "todo", "任务清单", "todolist"]),
        ("snake_game", SNAKE_GAME, &["贪吃蛇", "snake", "蛇"]),
        ("game_2048", GAME_2048, &["2048", "二零四八"]),
        ("clock", CLOCK, &["时钟", "clock", "时间", "实时时钟"]),
        ("paint", PAINT, &["画板", "paint", "画图", "绘画", "drawing"]),
        ("notes", NOTES, &["记事本", "notes", "笔记", "note", "备忘录"]),
        ("quiz", QUIZ, &["问答", "quiz", "测试", "题", "知识"]),
        ("pomodoro", POMODORO, &["番茄", "pomodoro", "计时器", "timer"]),
        ("color_picker", COLOR_PICKER, &["颜色", "color", "色彩", "palette"]),
        ("form_builder", FORM_BUILDER, &["表单", "form", "反馈", "问卷", "survey"]),
        ("weather_dashboard", WEATHER_DASHBOARD, &["天气", "weather", "气象"]),
    ];

    for (_, html, keywords) in templates {
        for kw in *keywords {
            if p.contains(&kw.to_lowercase()) {
                return html.to_string();
            }
        }
    }
    String::new()
}

/// List all builtin template names and their keywords (for template API).
pub fn builtin_list() -> Vec<(String, Vec<String>)> {
    vec![
        ("calculator".into(), vec!["计算器".into(), "calculator".into()]),
        ("todo_list".into(), vec!["待办".into(), "todo".into()]),
        ("snake_game".into(), vec!["贪吃蛇".into(), "snake".into()]),
        ("game_2048".into(), vec!["2048".into()]),
        ("clock".into(), vec!["时钟".into(), "clock".into()]),
        ("paint".into(), vec!["画板".into(), "paint".into()]),
        ("notes".into(), vec!["记事本".into(), "notes".into()]),
        ("quiz".into(), vec!["问答".into(), "quiz".into()]),
        ("pomodoro".into(), vec!["番茄".into(), "pomodoro".into()]),
        ("color_picker".into(), vec!["颜色".into(), "color".into()]),
        ("form_builder".into(), vec!["表单".into(), "form".into()]),
        ("weather_dashboard".into(), vec!["天气".into(), "weather".into()]),
    ]
}

/// Get a specific builtin template by name.
pub fn get_builtin(name: &str) -> Option<String> {
    match name {
        "calculator" => Some(CALCULATOR.to_string()),
        "todo_list" => Some(TODO_LIST.to_string()),
        "snake_game" => Some(SNAKE_GAME.to_string()),
        "game_2048" => Some(GAME_2048.to_string()),
        "clock" => Some(CLOCK.to_string()),
        "paint" => Some(PAINT.to_string()),
        "notes" => Some(NOTES.to_string()),
        "quiz" => Some(QUIZ.to_string()),
        "pomodoro" => Some(POMODORO.to_string()),
        "color_picker" => Some(COLOR_PICKER.to_string()),
        "form_builder" => Some(FORM_BUILDER.to_string()),
        "weather_dashboard" => Some(WEATHER_DASHBOARD.to_string()),
        _ => None,
    }
}
