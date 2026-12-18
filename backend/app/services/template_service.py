"""Template service - manages predefined templates and database seeding."""
import logging
from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Template
from app.services import builtin_templates

logger = logging.getLogger(__name__)

# Template definitions for database seeding
SEED_TEMPLATES = [
    {
        "name": "计算器",
        "description": "功能完整的计算器应用，支持加减乘除、百分比、正负切换",
        "category": "工具",
        "icon": "🧮",
        "prompt_template": "创建一个计算器应用，支持加减乘除、百分比、正负切换等基本运算",
        "default_code_func": "calculator",
    },
    {
        "name": "待办清单",
        "description": "待办事项管理，支持添加、完成、删除、筛选，localStorage持久化",
        "category": "效率",
        "icon": "📋",
        "prompt_template": "创建一个待办清单应用，支持添加、完成、删除任务，按状态筛选，数据持久化",
        "default_code_func": "todo_list",
    },
    {
        "name": "贪吃蛇游戏",
        "description": "经典贪吃蛇游戏，键盘控制，得分系统",
        "category": "游戏",
        "icon": "🐍",
        "prompt_template": "创建一个贪吃蛇游戏，支持键盘控制、得分计算、游戏结束判定",
        "default_code_func": "snake_game",
    },
    {
        "name": "数字时钟",
        "description": "实时数字时钟，显示日期、星期和问候语",
        "category": "工具",
        "icon": "🕐",
        "prompt_template": "创建一个数字时钟应用，实时显示时间、日期和问候语",
        "default_code_func": "clock",
    },
    {
        "name": "画板",
        "description": "在线画板，支持颜色选择、画笔粗细、清空和保存",
        "category": "创意",
        "icon": "🎨",
        "prompt_template": "创建一个在线画板应用，支持颜色选择、画笔粗细调节、清空画布和保存图片",
        "default_code_func": "paint",
    },
    {
        "name": "记事本",
        "description": "多笔记管理，支持新建、编辑、删除，localStorage持久化",
        "category": "效率",
        "icon": "📝",
        "prompt_template": "创建一个记事本应用，支持多笔记管理、新建、编辑、删除，数据持久化",
        "default_code_func": "notes",
    },
    {
        "name": "知识问答",
        "description": "知识竞答应用，多题目、进度条、计分系统",
        "category": "游戏",
        "icon": "🧠",
        "prompt_template": "创建一个知识问答应用，包含多道选择题、进度显示和计分功能",
        "default_code_func": "quiz",
    },
    {
        "name": "番茄钟",
        "description": "番茄工作法计时器，专注/休息模式切换，统计完成数",
        "category": "效率",
        "icon": "🍅",
        "prompt_template": "创建一个番茄钟计时器，支持专注和休息模式切换，统计完成的番茄数",
        "default_code_func": "pomodoro",
    },
    {
        "name": "颜色选择器",
        "description": "颜色选择工具，显示HEX/RGB/HSL多种格式，预设色板",
        "category": "工具",
        "icon": "🎨",
        "prompt_template": "创建一个颜色选择器应用，支持HEX/RGB/HSL格式显示和预设色板",
        "default_code_func": "color_picker",
    },
    {
        "name": "用户反馈表单",
        "description": "完整的反馈表单，含验证、星级评分、提交流程",
        "category": "表单",
        "icon": "📝",
        "prompt_template": "创建一个用户反馈表单，包含姓名、邮箱、评分、反馈内容和提交流程",
        "default_code_func": "form_builder",
    },
    {
        "name": "天气面板",
        "description": "天气信息展示面板，含搜索、详情和5日预报",
        "category": "工具",
        "icon": "\U0001f325\ufe0f",
        "prompt_template": "创建一个天气信息面板，支持城市搜索、天气详情展示和5日预报",
        "default_code_func": "weather_dashboard",
    },
    {
        "name": "2048游戏",
        "description": "经典2048数字益智游戏，滑动合并相同数字",
        "category": "游戏",
        "icon": "\U0001f9e0",
        "prompt_template": "创建一个2048游戏，支持键盘和触屏操作，分数记录",
        "default_code_func": "game_2048",
    },
]


class TemplateService:
    """Service for template management."""

    @staticmethod
    async def seed_templates(session: AsyncSession):
        """Seed initial templates into the database if empty."""
        result = await session.execute(select(Template).limit(1))
        if result.scalars().first():
            logger.info("Templates already seeded, skipping")
            return

        for tmpl in SEED_TEMPLATES:
            func_name = tmpl.pop("default_code_func")
            func = getattr(builtin_templates, func_name, None)
            default_code = func() if func else ""

            db_tmpl = Template(
                **tmpl,
                default_code=default_code,
            )
            session.add(db_tmpl)

        await session.commit()
        logger.info(f"Seeded {len(SEED_TEMPLATES)} templates")

    @staticmethod
    async def get_all_templates(session: AsyncSession) -> List[Template]:
        result = await session.execute(select(Template).order_by(Template.id))
        return list(result.scalars().all())

    @staticmethod
    async def get_template_by_id(session: AsyncSession, template_id: int) -> Optional[Template]:
        result = await session.execute(select(Template).where(Template.id == template_id))
        return result.scalars().first()
