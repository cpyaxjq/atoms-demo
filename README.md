# Atoms-Demo

> AI Agent 驱动的代码生成平台 — 类似 atoms.dev 的全栈 Web 应用

## 项目简介

Atoms-Demo 是一个基于 AI Agent 驱动的代码/应用生成平台，通过可视化网页形式展示生成结果。用户通过自然语言对话描述需求，AI Agent 自动生成代码并实时预览效果。项目具备真实交互、数据持久化和完整的用户使用流程。

## 核心功能

- **AI 对话代码生成**: 通过自然语言对话，AI 自动生成 HTML/CSS/JS 代码
- **实时预览**: 生成的代码即时渲染预览，所见即所得
- **项目管理**: 创建、保存、切换多个项目，数据持久化存储
- **代码编辑器**: 内置 Monaco Editor，支持手动编辑和调整
- **模板画廊**: 预置多种页面模板，一键快速生成
- **主题切换**: 支持深色/浅色主题，个性化界面

## 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| **前端** | React 18 + Vite + TailwindCSS | 现代化 SPA 架构，Zustand 状态管理 |
| **后端** | Python + FastAPI + SQLAlchemy | 异步 API，SQLite 持久化 |
| **AI 引擎** | GLM-5.2 / DeepSeek-v4.1 | 智能代码生成，支持多模型切换 |
| **部署** | Docker + Nginx | 容器化部署，反向代理 |
| **基础设施** | 华为云 ECS (Rocky Linux 9.8) | 8vCPUs/16GiB, 4台集群 |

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
├── blog/                      # 技术博客
│   └── blog-01-架构设计.md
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
| POST | `/api/chat` | AI 对话代码生成 |
| GET | `/api/projects` | 获取项目列表 |
| POST | `/api/projects` | 创建新项目 |
| GET | `/api/templates` | 获取模板列表 |
| POST | `/api/preview` | 代码预览渲染 |
| GET | `/api/health` | 健康检查 |

## 在线访问

部署完成后将提供在线访问链接。

## 技术博客

详细的技术实施过程记录在 `blog/` 目录下：

- [博客01 - 项目概述与架构设计](blog/blog-01-架构设计.md)

## 开发团队

- **架构设计**: TeamLeader
- **前端开发**: Frontend Dev
- **后端开发**: Backend Dev
- **DevOps**: DevOps Engineer
- **技术博客**: Blog Writer
- **Git 仓库管理**: Git Ops

## License

MIT
