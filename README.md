# Atoms-Demo

> AI Agent 驱动的代码生成平台 — 类似 atoms.dev 的全栈 Web 应用

## 项目简介

Atoms-Demo 是一个基于 AI Agent 驱动的代码/应用生成平台，通过可视化网页形式展示生成结果。项目具备真实交互、数据持久化和完整的用户使用流程。

## 技术栈

- **前端**: React + Vite + TailwindCSS
- **后端**: Python + FastAPI + SQLAlchemy
- **AI 模型**: GLM-5.2 / DeepSeek-v4.1
- **部署**: Docker + Nginx
- **基础设施**: 华为云 ECS (Rocky Linux 9.8)

## 项目结构

```
atoms-demo/
├── frontend/          # 前端应用 (React + Vite)
├── backend/           # 后端 API (FastAPI)
├── blog/              # 技术博客文档
├── deploy/            # 部署配置 (Docker + Nginx)
├── README.md          # 项目说明
└── .gitignore         # Git 忽略规则
```

## 快速开始

### 前端

```bash
cd frontend
npm install
npm run dev
```

### 后端

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

## 在线访问

部署完成后将提供在线访问链接。

## 技术博客

详细的技术实施过程记录在 `blog/` 目录下的多个 Markdown 文件中。

## License

MIT
