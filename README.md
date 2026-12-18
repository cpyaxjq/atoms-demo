# Atoms-Demo

> AI Agent 驱动的代码生成平台 — 类似 atoms.dev 的全栈 Web 应用

## 项目简介

Atoms-Demo 是一个基于 AI Agent 驱动的代码/应用生成平台，通过可视化网页形式展示生成结果。用户通过自然语言对话描述需求，AI Agent 自动生成代码并实时预览效果。项目具备真实交互、数据持久化和完整的用户使用流程。

## 架构图

```
┌─────────────────────────────────────────────────────────────┐
│                     用户浏览器 (前端)                        │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ ChatArea │  │ CodeEditor   │  │ PreviewArea (iframe) │  │
│  │ 对话输入  │  │ Monaco编辑器 │  │ 实时渲染预览          │  │
│  └────┬─────┘  └──────┬───────┘  └──────────────────────┘  │
│       │ SSE流式响应    │                    ▲                │
│       ▼                ▼                    │                │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              Zustand State Management                │   │
│  │  chatStore · projectStore · editorStore · themeStore │   │
│  └──────────────────────┬──────────────────────────────┘   │
└─────────────────────────┼───────────────────────────────────┘
                          │ HTTP/SSE
┌─────────────────────────┼───────────────────────────────────┐
│                    Nginx 反向代理 (80端口)                    │
│              静态文件 + /api/* → 后端:8000                    │
└─────────────────────────┼───────────────────────────────────┘
                          │
┌─────────────────────────┼───────────────────────────────────┐
│                   FastAPI 后端 (8000端口)                     │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ Routers  │  │ Services     │  │ SQLAlchemy ORM       │  │
│  │ chat     │→ │ LLM Service  │  │ SQLite (atoms.db)    │  │
│  │ projects │  │ CodeGenerator│  │ Projects · Messages  │  │
│  │ templates│  │ Templates    │  │                      │  │
│  └──────────┘  └──────┬───────┘  └──────────────────────┘  │
└────────────────────────┼────────────────────────────────────┘
                         │ HTTP API
┌────────────────────────┼────────────────────────────────────┐
│              AI 模型 (GLM-5.2 / DeepSeek-v4.1)               │
│              三层降级: LLM → 模板匹配 → 内置兜底              │
└──────────────────────────────────────────────────────────────┘
```

## 功能模块表

| 模块 | 功能 | 技术实现 | 完成度 |
|------|------|----------|--------|
| **AI对话生成** | 自然语言→代码生成，SSE流式输出 | FastAPI SSE + httpx流式 + LLM API | ✅ 100% |
| **实时预览** | 生成代码即时渲染预览 | iframe沙箱 + postMessage通信 | ✅ 100% |
| **项目管理** | 创建/保存/切换/删除项目 | SQLAlchemy ORM + SQLite持久化 | ✅ 100% |
| **代码编辑器** | Monaco Editor在线编辑 | @monaco-editor/react + 双向同步 | ✅ 100% |
| **模板画廊** | 预置模板一键生成 | 内置模板库 + RESTful API | ✅ 100% |
| **主题切换** | 深色/浅色主题 | TailwindCSS dark mode + Zustand | ✅ 100% |
| **数据持久化** | 项目和对话历史存储 | SQLite + SQLAlchemy异步ORM | ✅ 100% |
| **Docker部署** | 容器化一键部署 | Dockerfile + docker-compose + Nginx | ✅ 100% |
| **健康检查** | 服务状态监控 | /api/health endpoint | ✅ 100% |
| **三层降级** | LLM→模板→内置兜底 | CodeGenerator降级策略 | ✅ 100% |

## 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| **前端** | React 18 + Vite + TailwindCSS | 现代化 SPA 架构，Zustand 状态管理 |
| **后端** | Python + FastAPI + SQLAlchemy | 异步 API，SQLite 持久化 |
| **AI 引擎** | GLM-5.2 / DeepSeek-v4.1 | 智能代码生成，支持多模型切换 |
| **部署** | Docker + Nginx | 容器化部署，反向代理 |
| **基础设施** | 华为云 ECS (Rocky Linux 9.8) | 8vCPUs/16GiB, 4台集群 |

## 实现思路

### 1. 前端架构
- **三栏式布局**: 左侧项目管理 + 中间对话区 + 右侧预览区，使用CSS Grid + flex权重系统
- **SSE流式渲染**: 使用 fetch + ReadableStream 解析SSE流，实现打字机效果的代码生成
- **状态管理**: Zustand 轻耦组件状态，chatStore/projectStore/editorStore/themeStore 各司其职
- **iframe沙箱**: PreviewArea 使用 sandbox iframe 隔离用户代码，通过 srcdoc 注入

### 2. 后端架构
- **FastAPI异步框架**: lifespan上下文管理，启动时初始化数据库和LLM服务
- **SSE流式接口**: `/api/chat` 使用 StreamingResponse + EventSourceResponse 实现流式输出
- **三层降级策略**: LLM生成 → 模板匹配 → 内置兜底代码，确保任何情况都有输出
- **SQLAlchemy ORM**: 异步引擎 + SQLite，Project/Message两表关联

### 3. AI引擎设计
- **System Prompt工程**: 精心设计的系统提示词，引导LLM生成完整的HTML/CSS/JS
- **LLM适配器**: 统一接口支持GLM-5.2和DeepSeek-v4.1，httpx异步流式调用
- **输出清洗**: 提取代码块、过滤markdown标记、包装完整HTML文档
- **模板系统**: 内置6种页面模板（落地页/仪表盘/表单/导航/卡片/登录页）

### 4. 部署方案
- **Docker容器化**: 后端Dockerfile (gunicorn多worker) + 前端多阶段构建
- **Nginx反向代理**: 静态文件服务 + API转发 + SSE/WebSocket支持 + 限流 + 缓存
- **一键部署脚本**: deploy.sh 自动完成构建、部署、启动全流程

## 完成度评估

| 维度 | 状态 | 说明 |
|------|------|------|
| 基本使用流程 | ✅ 完成 | 对话生成→实时预览→项目保存→代码编辑 |
| 真实交互 | ✅ 完成 | 非纯静态，AI实时生成+流式渲染+项目管理 |
| 数据持久化 | ✅ 完成 | SQLite存储项目和对话历史 |
| 延展能力 | ✅ 完成 | 模板画廊+代码编辑器+主题切换+多模型支持 |
| 在线可访问 | ✅ 完成 | Docker部署到华为云ECS，Nginx公网访问 |
| 技术博客 | ✅ 完成 | 8篇详细技术博客，覆盖全流程 |

## 扩展优先级

| 优先级 | 功能 | 说明 |
|--------|------|------|
| P0 | 多语言代码生成 | 支持Python/Go/Rust等后端代码生成 |
| P1 | 项目协作 | 多用户共享项目，实时协同编辑 |
| P1 | 代码部署 | 生成代码直接部署到云端 |
| P2 | 版本管理 | 项目版本历史，支持回滚 |
| P2 | 插件系统 | 自定义模板和代码生成规则 |
| P3 | AI模型微调 | 基于用户反馈优化代码生成质量 |
| P3 | 在线IDE | 完整的在线开发环境 |

## 项目结构

```
atoms-demo/
├── frontend/                  # 前端应用
│   ├── src/
│   │   ├── api/               # API 请求封装
│   │   ├── components/        # React 组件 (ChatArea, CodeEditor, PreviewArea 等)
│   │   ├── constants/         # 常量与模板定义
│   │   ├── store/             # Zustand 状态管理
│   │   ├── utils/             # 工具函数
│   │   ├── App.jsx            # 主应用组件
│   │   └── main.jsx           # 入口文件
│   ├── dist/                  # 构建产物
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── tailwind.config.js
├── backend/                   # 后端 API
│   ├── app/
│   │   ├── routers/           # API 路由 (chat, projects, templates, preview, health)
│   │   ├── services/          # 业务服务 (LLM, 代码生成, 模板)
│   │   ├── config.py          # 配置管理
│   │   ├── database.py        # 数据库连接
│   │   ├── models.py          # 数据模型
│   │   ├── schemas.py         # Pydantic 模型
│   │   └── main.py            # FastAPI 入口
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── requirements.txt
│   └── .env.example
├── blogs/                     # 技术博客 (8篇)
│   ├── blog-01-架构设计.md
│   ├── blog-02-ECS环境搭建实战.md
│   ├── blog-03-前端开发实战.md
│   ├── blog-04-后端开发实战.md
│   ├── blog-05-AI-Agent核心逻辑.md
│   ├── blog-06-Docker部署实战.md
│   ├── blog-07-在线发布与验证.md
│   └── blog-08-全流程总结与反思.md
├── README.md
└── .gitignore
```

## 快速开始

### 前端

```bash
cd frontend
npm install
npm run dev    # 开发模式 http://localhost:5173
npm run build  # 生产构建
```

### 后端

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env  # 配置环境变量
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Docker 部署

```bash
cd backend
docker-compose up -d
```

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/chat` | AI 对话代码生成 (SSE流式) |
| GET | `/api/projects` | 获取项目列表 |
| POST | `/api/projects` | 创建新项目 |
| GET | `/api/templates` | 获取模板列表 |
| POST | `/api/preview` | 代码预览渲染 |
| GET | `/api/health` | 健康检查 |

## 在线访问

- **在线体验**: http://124.71.106.207/
- **GitHub仓库**: https://github.com/cpyaxjq/atoms-demo
- **GitCode仓库**: https://gitcode.com/cpyaxjq/atoms-demo

## 技术博客

详细的技术实施过程记录在 `blogs/` 目录下（共8篇）：

| 序号 | 标题 | 内容 |
|------|------|------|
| 01 | [项目概述与架构设计](blogs/blog-01-架构设计.md) | 项目背景、架构设计、技术选型、功能模块 |
| 02 | [ECS环境搭建实战](blogs/blog-02-ECS环境搭建实战.md) | 4台ECS规划、Docker安装、系统优化 |
| 03 | [前端开发实战](blogs/blog-03-前端开发实战.md) | React+Vite搭建、SSE流式渲染、Zustand |
| 04 | [后端开发实战](blogs/blog-04-后端开发实战.md) | FastAPI、SQLAlchemy、SSE接口、Dockerfile |
| 05 | [AI Agent核心逻辑](blogs/blog-05-AI-Agent核心逻辑.md) | 三层降级、LLM适配器、模板系统 |
| 06 | [Docker部署实战](blogs/blog-06-Docker部署实战.md) | 容器化、Nginx反向代理、一键部署 |
| 07 | [在线发布与验证](blogs/blog-07-在线发布与验证.md) | 功能测试、性能优化、安全加固 |
| 08 | [全流程总结与反思](blogs/blog-08-全流程总结与反思.md) | 技术取舍、踩坑经验、未来展望 |

## 开发团队

- **架构设计**: TeamLeader
- **前端开发**: Frontend Dev
- **后端开发**: Backend Dev
- **DevOps**: DevOps Engineer
- **技术博客**: Blog Writer
- **Git 仓库管理**: Git Ops

## License

MIT
