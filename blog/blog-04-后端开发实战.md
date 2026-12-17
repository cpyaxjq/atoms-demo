# FastAPI + SQLAlchemy 后端实战：构建 AI 代码生成引擎

> 本文是「Atoms-Demo 全栈实战」系列第四篇。从 FastAPI 应用搭建到 SQLAlchemy 异步 ORM，从 Pydantic 配置管理到 RESTful API 设计，完整拆解后端实现。

## 一、FastAPI 应用搭建

### 1.1 应用入口

```python
"""Atoms-Demo Backend - Main FastAPI Application."""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import init_db
from app.routers import health, chat, projects, preview, templates

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan: init DB on startup."""
    logger.info(f"Starting {settings.app_name} v{settings.app_version}")
    await init_db()
    logger.info("Database initialized")
    yield
    logger.info("Shutting down")

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="AI Agent driven code generation platform",
    lifespan=lifespan,
)

# CORS 中间件
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 路由注册（统一 /api 前缀）
app.include_router(health.router, prefix="/api", tags=["health"])
app.include_router(chat.router, prefix="/api", tags=["chat"])
app.include_router(projects.router, prefix="/api", tags=["projects"])
app.include_router(preview.router, prefix="/api", tags=["preview"])
app.include_router(templates.router, prefix="/api", tags=["templates"])
```

### 1.2 设计要点

- **lifespan 上下文管理器**：替代废弃的 `@app.on_event("startup")`，启动时自动初始化数据库
- **统一 /api 前缀**：所有路由挂载在 `/api` 下，Nginx 按 `/api/` 转发到后端
- **CORS 全放通**：开发阶段允许所有来源，生产环境通过环境变量配置

### 1.3 配置管理（Pydantic Settings）

```python
"""Application configuration using pydantic-settings."""
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # Server
    host: str = "0.0.0.0"
    port: int = 8000

    # Database
    database_url: str = "sqlite+aiosqlite:///./data/atoms.db"

    # LLM API (OpenAI-compatible)
    llm_api_base_url: str = "https://open.bigmodel.cn/api/paas/v4"
    llm_api_key: str = ""
    llm_model: str = "glm-4-flash"

    # CORS
    cors_origins: str = "*"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)

settings = Settings()
```

使用 Pydantic Settings 的好处：类型安全 + 环境变量自动加载 + 默认值 + 计算属性（如 `llm_enabled` 根据 key 是否存在自动判断）。

---

## 二、数据库层（SQLAlchemy 异步 ORM）

### 2.1 引擎与会话管理

```python
"""Database engine and session management."""
from sqlalchemy.ext.asyncio import (
    AsyncSession, create_async_engine, async_sessionmaker
)
from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    pass

engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
)

async_session = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)

async def get_db() -> AsyncSession:
    """Dependency: yield an async DB session."""
    async with async_session() as session:
        try:
            yield session
        finally:
            await session.close()

async def init_db():
    """Create all tables and seed initial data."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    # Seed templates
    async with async_session() as session:
        await TemplateService.seed_templates(session)
```

**关键技术点：**

- `pool_pre_ping=True`：连接池自动检测断连并重建
- `expire_on_commit=False`：commit 后对象仍可用，避免 DetachedInstanceError
- `get_db()` 作为 FastAPI 依赖注入，自动管理会话生命周期

### 2.2 数据模型

```python
class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(255), nullable=False, default="Untitled Project")
    description = Column(Text, default="")
    prompt = Column(Text, default="")
    generated_code = Column(Text, default="")
    html_content = Column(Text, default="")
    status = Column(String(50), default="draft")  # draft/generating/completed/error
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

class Template(Base):
    __tablename__ = "templates"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    category = Column(String(100), default="general")
    icon = Column(String(50), default="📄")
    prompt_template = Column(Text, default="")
    default_code = Column(Text, default="")
    created_at = Column(DateTime, default=_utcnow)
```

两张表：`projects` 存储用户生成的代码项目，`templates` 存储预设模板。状态字段 `status` 支持四种状态流转：`draft → generating → completed/error`。

---

## 三、AI 对话接口（SSE 流式）

### 3.1 路由定义

```python
"""Chat router - AI code generation with SSE streaming."""
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

router = APIRouter()

@router.post("/chat")
async def chat(request: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Send a prompt and get AI-generated code."""
    prompt = request.prompt

    # 创建或更新项目
    project = Project(
        title=prompt[:50] + ("..." if len(prompt) > 50 else ""),
        prompt=prompt,
        status="generating",
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    project_id = project.id

    if request.stream:
        return StreamingResponse(
            _stream_generator(prompt, project_id),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",  # 关键：禁止 Nginx 缓冲
            },
        )
    else:
        code = await code_generator.generate(prompt)
        return ChatResponse(success=True, code=code, project_id=project.id)
```

### 3.2 SSE 流式生成器

```python
async def _stream_generator(prompt: str, project_id: int):
    """SSE stream generator. Uses its own DB session."""
    full_code = ""
    try:
        async for chunk in code_generator.generate_stream(prompt):
            yield f"data: {chunk}\n\n"
            # 累积代码
            try:
                data = json.loads(chunk)
                if data.get("type") == "done":
                    full_code = data.get("content", "")
                elif data.get("type") == "chunk":
                    full_code += data.get("content", "")
            except json.JSONDecodeError:
                pass

        # 生成完成后保存到数据库
        html_content = code_generator.wrap_preview(full_code)
        async with async_session() as session:
            result = await session.execute(
                select(Project).where(Project.id == project_id)
            )
            project = result.scalars().first()
            if project:
                project.generated_code = full_code
                project.html_content = html_content
                project.status = "completed"
                await session.commit()

        yield f"data: {json.dumps({'type': 'project', 'project_id': project_id})}\n\n"

    except Exception as e:
        logger.error(f"Stream error: {e}")
        yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
```

**关键设计：**

- `X-Accel-Buffering: no` 响应头禁止 Nginx 缓冲，确保 SSE 实时推送
- 流式生成器使用独立 DB 会话（`async_session()`），避免与请求级会话冲突
- 错误处理：异常时更新项目状态为 `error`，前端可感知

---

## 四、项目管理 RESTful API

```python
# GET    /api/projects       - 列出所有项目
# GET    /api/projects/{id}  - 获取项目详情
# POST   /api/projects       - 创建新项目
# PUT    /api/projects/{id}  - 更新项目
# DELETE /api/projects/{id}  - 删除项目

@router.get("/projects")
async def list_projects(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Project).order_by(Project.updated_at.desc()))
    projects = result.scalars().all()
    return [p.to_dict() for p in projects]

@router.post("/projects")
async def create_project(
    project: ProjectCreate, db: AsyncSession = Depends(get_db)
):
    new_project = Project(
        title=project.title,
        prompt=project.prompt,
        generated_code=project.generated_code,
        html_content=project.html_content,
        status="completed",
    )
    db.add(new_project)
    await db.commit()
    await db.refresh(new_project)
    return new_project.to_dict()

@router.delete("/projects/{project_id}")
async def delete_project(project_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await db.delete(project)
    await db.commit()
    return {"success": True, "message": "Project deleted"}
```

---

## 五、Dockerfile 容器化

```dockerfile
FROM rockylinux:9

# 安装 Python 3.11
RUN dnf update -y && \
    dnf install -y python3.11 python3.11-pip python3.11-devel gcc make && \
    dnf clean all

WORKDIR /app

# 安装依赖
COPY requirements.txt .
RUN pip3.11 install --no-cache-dir -r requirements.txt

# 复制代码
COPY . .

# 创建数据目录
RUN mkdir -p /app/data

EXPOSE 8000

# 健康检查
HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD python3.11 -c "import urllib.request; \
    urllib.request.urlopen('http://localhost:8000/api/health')" || exit 1

# 启动命令
CMD ["python3.11", "-m", "uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8000"]
```

**镜像设计要点：**

- 基础镜像 `rockylinux:9` 与 ECS 系统一致
- 分层缓存：先 COPY requirements.txt 安装依赖，再 COPY 代码，修改代码不需重装依赖
- `HEALTHCHECK` 每 30 秒检查 API 健康
- `--no-cache-dir` 减少 pip 缓存，缩小镜像体积

---

## 六、API 总览

| 接口 | 方法 | 用途 | 响应类型 |
|------|------|------|---------|
| `/api/chat` | POST | AI 代码生成 | SSE 流式 / JSON |
| `/api/projects` | GET | 项目列表 | JSON |
| `/api/projects` | POST | 创建项目 | JSON |
| `/api/projects/{id}` | GET | 项目详情 | JSON |
| `/api/projects/{id}` | PUT | 更新项目 | JSON |
| `/api/projects/{id}` | DELETE | 删除项目 | JSON |
| `/api/preview` | POST | 生成预览 | JSON |
| `/api/templates` | GET | 模板列表 | JSON |
| `/api/health` | GET | 健康检查 | JSON |

FastAPI 自动生成 OpenAPI 文档，访问 `/docs` 即可查看交互式 API 文档。

---

## 七、总结

### 技术亮点

1. **全异步架构**：FastAPI + SQLAlchemy 2.0 async + aiosqlite，I/O 密集场景性能优异
2. **SSE 流式响应**：StreamingResponse + X-Accel-Buffering 禁缓冲，全链路实时推送
3. **Pydantic 配置**：类型安全 + 环境变量自动加载 + 计算属性
4. **依赖注入**：get_db() 自动管理会话生命周期
5. **Docker 容器化**：分层缓存 + 健康检查 + 与 ECS 系统一致

### 后端文件结构

```
backend/
├── Dockerfile
├── requirements.txt
├── run.sh
└── app/
    ├── main.py              # FastAPI 入口
    ├── config.py            # Pydantic 配置
    ├── database.py          # 引擎与会话
    ├── models.py            # ORM 模型
    ├── schemas.py           # Pydantic 模型
    ├── routers/
    │   ├── chat.py          # AI 对话 (SSE)
    │   ├── projects.py      # 项目 CRUD
    │   ├── preview.py       # 代码预览
    │   ├── templates.py     # 模板管理
    │   └── health.py        # 健康检查
    └── services/
        ├── llm_service.py       # LLM 适配器
        ├── code_generator.py    # 代码生成引擎
        ├── template_service.py  # 模板服务
        └── builtin_templates.py # 内置模板
```

---

> **系列导航**
>
> - [blog-01: 项目概述与架构设计](./blog-01-架构设计.md)
> - [blog-02: ECS 服务器环境搭建实战](./blog-02-ECS环境搭建实战.md)
> - [blog-03: 前端开发实战](./blog-03-前端开发实战.md)
> - [blog-04: 后端开发实战](./blog-04-后端开发实战.md) ← 当前
> - blog-05: AI Agent 核心逻辑（敬请期待）