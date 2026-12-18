# Docker 容器化部署实战：从 Dockerfile 到一键启动

> 本文是「Atoms-Demo 全栈实战」系列第六篇。从 Dockerfile 编写到 Docker Compose 编排，从 Nginx 反向代理到一键部署脚本，完整记录 Atoms-Demo 的容器化部署过程。

## 一、容器化架构设计

### 1.1 容器拓扑

```
┌─────────────────────────────────────────┐
│           ECS-0001 (1.92.86.255)         │
│                                         │
│  ┌──────────┐  ┌──────────────────────┐ │
│  │  Nginx   │  │  Docker Compose      │ │
│  │  :80     │  │                      │ │
│  │          │  │  ┌────────┐         │ │
│  │  /api/ → │──│  │Backend │ :8000   │ │
│  │  /     → │──│  │FastAPI │         │ │
│  │  /ws/  → │──│  └────────┘         │ │
│  │          │  │  ┌────────┐         │ │
│  │          │  │  │Frontend│ :3000   │ │
│  │          │  │  │React   │         │ │
│  │          │  │  └────────┘         │ │
│  └──────────┘  └──────────────────────┘ │
└─────────────────────────────────────────┘
```

### 1.2 服务划分

| 容器 | 基础镜像 | 端口 | 职责 |
|------|---------|------|------|
| frontend | node:20-alpine | 3000 | React 静态资源服务 |
| backend | python:3.11-slim | 8000 | FastAPI 应用 |
| nginx | nginx:alpine | 80 | 反向代理 + 静态资源 |

---

## 二、Dockerfile 编写

### 2.1 后端 Dockerfile

```dockerfile
FROM python:3.11-slim

WORKDIR /app

# 安装系统依赖
RUN apt-get update && apt-get install -y \
    gcc postgresql-client curl \
    && rm -rf /var/lib/apt/lists/*

# 安装 Python 依赖（分层缓存）
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 复制应用代码
COPY . .

EXPOSE 8000

# 健康检查
HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD curl -f http://localhost:8000/health || exit 1

# gunicorn + uvicorn workers 多进程启动
CMD ["gunicorn", "main:app", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "4", \
     "--worker-class", "uvicorn.workers.UvicornWorker", \
     "--timeout", "120", \
     "--keep-alive", "5"]
```

**设计要点：**

- `python:3.11-slim`：精简基础镜像，比 full 镜像小 80%
- 分层缓存：先 `COPY requirements.txt` 再 `COPY .`，修改代码不重装依赖
- `--no-cache-dir`：不保留 pip 缓存，减小镜像体积
- gunicorn 4 workers：充分利用多核 CPU
- `uvicorn.workers.UvicornWorker`：ASGI worker 支持 async

### 2.2 前端 Dockerfile（多阶段构建）

```dockerfile
# ============ 构建阶段 ============
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --prefer-offline

COPY . .
RUN npm run build

# ============ 运行阶段 ============
FROM node:20-alpine AS runner

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production --prefer-offline

# 只复制构建产物，不包含源码
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
    CMD wget -q --spider http://localhost:3000/ || exit 1

CMD ["npm", "start"]
```

**多阶段构建优势：**

- builder 阶段包含完整源码和 devDependencies，用于构建
- runner 阶段只包含构建产物和 production 依赖
- 最终镜像体积比单阶段构建小 60%+

---

## 三、Docker Compose 编排

### 3.1 完整编排文件

```yaml
version: '3.9'

services:
  # ===== 后端 API =====
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: atoms-backend
    restart: unless-stopped
    environment:
      - DATABASE_URL=sqlite:///./data/atoms.db
      - MODEL_API_URL=https://open.bigmodel.cn/api/paas/v4
      - MODEL_API_KEY=${MODEL_API_KEY}
      - DEBUG=false
    volumes:
      - ./backend:/app
      - backend_logs:/app/logs
    ports:
      - "8000:8000"
    networks:
      - atoms-network
    command: >
      gunicorn main:app
      --bind 0.0.0.0:8000
      --workers 4
      --worker-class uvicorn.workers.UvicornWorker
      --timeout 120

  # ===== 前端 =====
  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    container_name: atoms-frontend
    restart: unless-stopped
    environment:
      - NODE_ENV=production
    volumes:
      - ./frontend:/app
      - frontend_build:/app/dist
    ports:
      - "3000:3000"
    networks:
      - atoms-network
    depends_on:
      - backend

  # ===== Nginx 反向代理 =====
  nginx:
    image: nginx:alpine
    container_name: atoms-nginx
    restart: unless-stopped
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - nginx_logs:/var/log/nginx
    ports:
      - "80:80"
    networks:
      - atoms-network
    depends_on:
      - frontend
      - backend

# ===== 网络 =====
networks:
  atoms-network:
    driver: bridge
    name: atoms-demo-network

# ===== 持久化卷 =====
volumes:
  backend_logs:
  frontend_build:
  nginx_logs:
```

### 3.2 关键配置解析

**服务依赖：**

```yaml
nginx:
  depends_on:
    - frontend
    - backend
```

Nginx 依赖前端和后端先启动，但 `depends_on` 只控制启动顺序，不等待服务就绪。健康检查（HEALTHCHECK）负责就绪检测。

**自定义桥接网络：**

```yaml
networks:
  atoms-network:
    driver: bridge
```

容器间通过服务名通信（如 Nginx 配置中 `proxy_pass http://backend:8000`），Docker DNS 自动解析。

**持久化卷：**

```yaml
volumes:
  - backend_logs:/app/logs    # 日志持久化
  - ./backend:/app            # 代码挂载（开发模式）
```

命名卷（`backend_logs`）由 Docker 管理，绑定挂载（`./backend`）用于开发热更新。

---

## 四、Nginx 反向代理配置

### 4.1 完整配置

```nginx
user nginx;
worker_processes auto;
worker_rlimit_nofile 65535;

events {
    worker_connections 4096;
    use epoll;
    multi_accept on;
}

http {
    # 性能设置
    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout 65;
    client_max_body_size 100m;

    # Gzip 压缩
    gzip on;
    gzip_comp_level 6;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json
               application/javascript image/svg+xml;

    # 速率限制
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=general:10m rate=20r/s;

    # Upstream
    upstream frontend_upstream {
        server 127.0.0.1:3000;
        keepalive 32;
    }
    upstream backend_upstream {
        server 127.0.0.1:8000;
        keepalive 32;
    }

    server {
        listen 80;
        server_name _;

        # 前端
        location / {
            limit_req zone=general burst=40 nodelay;
            proxy_pass http://frontend_upstream;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection "upgrade";
            proxy_set_header Host $host;
        }

        # 后端 API（含 SSE 支持）
        location /api/ {
            limit_req zone=api burst=20 nodelay;
            proxy_pass http://backend_upstream;
            proxy_http_version 1.1;
            proxy_set_header Connection "upgrade";
            proxy_read_timeout 300s;
            proxy_send_timeout 300s;
        }

        # WebSocket
        location /ws/ {
            proxy_pass http://backend_upstream;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection "upgrade";
            proxy_read_timeout 86400s;
        }

        # 健康检查
        location /health {
            access_log off;
            return 200 "healthy\n";
        }

        # 静态资源缓存
        location /static/ {
            proxy_pass http://frontend_upstream;
            expires 30d;
            add_header Cache-Control "public, immutable";
        }
    }
}
```

### 4.2 关键配置详解

| 配置 | 值 | 作用 |
|------|-----|------|
| `worker_connections` | 4096 | 单 worker 最大连接数 |
| `keepalive 32` | 32 | 到上游的空闲连接池 |
| `proxy_read_timeout` | 300s | API 超时 5 分钟 |
| `gzip_comp_level` | 6 | 压缩级别（1-9） |
| `limit_req zone=api` | 10r/s | API 限流 10 请求/秒 |
| `expires 30d` | 30天 | 静态资源缓存 |

---

## 五、一键部署脚本

### 5.1 deploy.sh 设计

```bash
#!/bin/bash
set -e

# 服务器定义
MACHINES=(
    "ecs-0001|1.92.86.255|192.168.0.163|main"
    "ecs-0002|119.3.167.29|192.168.0.204|auxiliary"
    "ecs-0003|113.44.146.210|192.168.0.113|auxiliary"
    "ecs-0004|1.92.153.204|192.168.0.239|auxiliary"
)

# SSH 执行
ssh_exec() {
    local host=$1; shift
    ssh -o StrictHostKeyChecking=no -o ConnectTimeout=15 \
        root@${host} "$@"
}

# 文件上传
scp_file() {
    scp -o StrictHostKeyChecking=no \
        "$2" root@$1:"$3"
}

# Docker 安装
setup_docker() {
    scp_file $2 ${SCRIPT_DIR}/install-docker.sh /tmp/
    ssh_exec $2 "bash /tmp/install-docker.sh"
}

# 用法
# bash deploy.sh           # 全部部署
# bash deploy.sh --verify  # 仅验证连通性
# bash deploy.sh --main-only  # 仅部署主节点
```

### 5.2 部署流程

```bash
# 1. 验证连通性
bash deploy.sh --verify

# 2. 安装基础环境（Docker + Node.js + Python + 防火墙）
bash deploy.sh --main-only

# 3. 构建并启动应用
cd /opt/atoms-demo
docker compose build
docker compose up -d

# 4. 验证服务
curl http://localhost/health
curl http://localhost:8000/api/health
```

---

## 六、服务启动与验证

### 6.1 启动命令

```bash
# 构建镜像
docker compose build

# 后台启动
docker compose up -d

# 查看状态
docker compose ps

# 查看日志
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f nginx
```

### 6.2 验证检查

```bash
# 健康检查
curl http://1.92.86.255/health
# → healthy

# API 检查
curl http://1.92.86.255/api/health
# → {"status": "ok", "version": "1.0.0"}

# 前端检查
curl -s http://1.92.86.255/ | head -5
# → <!DOCTYPE html>...

# SSE 流式检查
curl -N http://1.92.86.255/api/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"hello","stream":true}'
# → data: {"type":"chunk","content":"..."}
```

---

## 七、常见问题与解决

| 问题 | 原因 | 解决方案 |
|------|------|---------|
| 容器间无法通信 | 不在同一网络 | 检查 networks 配置 |
| SSE 响应被缓冲 | Nginx 默认缓冲 | `proxy_buffering off` |
| 镜像构建慢 | 基础镜像拉取慢 | 配置镜像加速器 |
| 端口冲突 | 宿主机端口被占 | 检查 `ports` 映射 |
| 容器不停重启 | 应用启动失败 | `docker logs` 查看错误 |

---

## 八、总结

### 部署架构亮点

1. **多阶段构建**：前端 Dockerfile 分 builder/runner 两阶段，镜像体积减 60%
2. **Compose 编排**：一条命令启动全部服务，依赖关系自动管理
3. **Nginx 反向代理**：静态资源 + API 转发 + WebSocket + SSE 全支持
4. **健康检查**：每个容器配 HEALTHCHECK，自动检测服务就绪
5. **一键部署脚本**：14 个脚本覆盖从环境初始化到应用启动全流程

### 镜像优化清单

| 优化项 | 效果 |
|--------|------|
| slim/alpine 基础镜像 | 体积减小 80% |
| 多阶段构建 | 去除构建工具和源码 |
| --no-cache-dir | 去除 pip/npm 缓存 |
| 分层缓存 | 修改代码不重装依赖 |

---

> **系列导航**
>
> - [blog-01: 项目概述与架构设计](./blog-01-架构设计.md)
> - [blog-05: AI Agent 核心逻辑](./blog-05-AI-Agent核心逻辑.md)
> - [blog-06: Docker 部署实战](./blog-06-Docker部署实战.md) ← 当前
> - blog-07: 在线发布与验证（敬请期待）