use sqlx::SqlitePool;
use crate::error::AppResult;
use crate::models::Template;

pub struct TemplateService;

impl TemplateService {
    pub async fn list_all(pool: &SqlitePool) -> AppResult<Vec<Template>> {
        let templates: Vec<Template> = sqlx::query_as::<_, Template>(
            "SELECT * FROM templates ORDER BY id"
        )
        .fetch_all(pool)
        .await?;
        Ok(templates)
    }

    pub async fn get_by_id(pool: &SqlitePool, id: i64) -> AppResult<Option<Template>> {
        let template: Option<Template> = sqlx::query_as::<_, Template>(
            "SELECT * FROM templates WHERE id = ?"
        )
        .bind(id)
        .fetch_optional(pool)
        .await?;
        Ok(template)
    }

    pub async fn seed_defaults(pool: &SqlitePool) -> AppResult<()> {
        // Check if templates already exist
        let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM templates")
            .fetch_one(pool)
            .await?;

        if count.0 > 0 {
            return Ok(());
        }

        let defaults = vec![
            ("计算器", "功能完整的计算器应用", "tool", "🧮", "做一个计算器应用，支持加减乘除、正负切换、百分比等操作"),
            ("待办清单", "本地存储的待办事项管理", "tool", "📋", "做一个待办清单应用，支持添加、删除、标记完成、筛选"),
            ("贪吃蛇游戏", "经典贪吃蛇游戏", "game", "🐍", "做一个贪吃蛇游戏，用方向键控制"),
            ("2048游戏", "经典2048数字游戏", "game", "🔢", "做一个2048游戏，用方向键操作合并数字"),
            ("数字时钟", "实时显示时间的时钟", "tool", "🕐", "做一个数字时钟，显示时分秒和日期"),
            ("画板", "简易绘画工具", "creative", "🎨", "做一个画板应用，支持颜色选择、画笔大小、清空和保存"),
            ("记事本", "本地存储的笔记应用", "tool", "📝", "做一个记事本应用，支持新建、编辑、删除笔记"),
            ("知识问答", "趣味知识答题游戏", "game", "🧠", "做一个知识问答应用，多选题计分"),
            ("番茄钟", "番茄工作法计时器", "tool", "🍅", "做一个番茄钟应用，25分钟专注5分钟休息"),
            ("颜色选择器", "HEX/RGB/HSL颜色工具", "tool", "🎨", "做一个颜色选择器，显示HEX/RGB/HSL值"),
            ("用户反馈表单", "含验证的反馈表单", "form", "📝", "做一个用户反馈表单，包含姓名邮箱满意度等字段"),
            ("天气面板", "模拟天气展示", "dashboard", "🌦️", "做一个天气面板，展示当前天气和预报"),
        ];

        for (name, desc, cat, icon, prompt) in &defaults {
            sqlx::query(
                "INSERT INTO templates (name, description, category, icon, prompt_template, default_code) VALUES (?, ?, ?, ?, ?, '')"
            )
            .bind(name)
            .bind(desc)
            .bind(cat)
            .bind(icon)
            .bind(prompt)
            .execute(pool)
            .await?;
        }

        tracing::info!("Seeded {} default templates", defaults.len());
        Ok(())
    }
}
