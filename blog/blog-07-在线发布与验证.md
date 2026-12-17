# 在线发布与访问验证：Atoms-Demo 公网上线实战

> 本文是「Atoms-Demo 全栈实战」系列第七篇。从 Docker 容器启动到公网访问验证，从功能测试到性能优化，完整记录 Atoms-Demo 上线全过程。

## 一、部署目标

将 Atoms-Demo 应用部署到华为云 ECS-0001（1.92.86.255），通过公网 IP 提供可访问的在线服务。

```
公网用户 → http://1.92.86.255 → Nginx:80
                                    ├─ / → Frontend:3000 (React)
                                    ├─ /api/ → Backend:8000 (FastAPI)
                                    └─ /ws/ → Backend:8000 (WebSocket)
```

---

## 二、应用部署流程

### 2.1 代码上传

将前端构建产物和后端代码上传到 ECS-0001：

```bash
# 上传项目代码
scp -r atoms-demo root@1.92.86.255:/opt/

# 上传部署配置
scp docker-compose.yml root@1.92.86.255:/opt/atoms-demo/
scp nginx.conf root@1.92.86.255:/opt/atoms-demo/nginx/
```

### 2.2 前端构建

```bash
ssh root@1.92.86.255
cd /opt/atoms-demo/frontend

# 安装依赖
npm install --prefer-offline

# 生产构建
npm run build

# 构建产物在 dist/ 目录
ls dist/
# → index.html  assets/  ...
```

### 2.3 后端准备

```bash
cd /opt/atoms-demo/backend

# 安装 Python 依赖
pip3.11 install -r requirements.txt

# 创建数据目录
mkdir -p data

# 配置环境变量
cat > .env << 'EOF'
LLM_API_KEY=your-api-key-here
LLM_MODEL=glm-4-flash
DATABASE_URL=sqlite+aiosqlite:///./data/atoms.db
EOF
```

### 2.4 Docker Compose 启动

```bash
cd /opt/atoms-demo

# 构建镜像
docker compose build

# 后台启动
docker compose up -d

# 查看容器状态
docker compose ps
```

预期输出：

```
NAME              STATUS     PORTS
atoms-nginx       Up         0.0.0.0:80->80/tcp
atoms-frontend    Up         0.0.0.0:3000->3000/tcp
atoms-backend     Up         0.0.0.0:8000->8000/tcp
```

---

## 三、公网访问验证

### 3.1 健康检查

```bash
# Nginx 健康检查
curl http://1.92.86.255/health
# → healthy

# 后端 API 健康
curl http://1.92.86.255/api/health
# → {"status": "ok", "app": "Atoms-Demo", "version": "1.0.0"}
```

### 3.2 前端页面验证

```bash
# 检查首页返回 HTML
curl -s http://1.92.86.255/ | head -10
# → <!DOCTYPE html>
# → <html lang="zh-CN">
# → <head>
# → ...

# 检查静态资源
curl -sI http://1.92.86.255/assets/index.js | head -5
# → HTTP/1.1 200 OK
# → Content-Type: application/javascript
# → Cache-Control: public, immutable
```

### 3.3 AI 代码生成验证

```bash
# 测试非流式 API
curl -X POST http://1.92.86.255/api/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"创建一个待办清单", "stream": false}'

# → {"success": true, "code": "<!DOCTYPE html>...", "project_id": 1}
```

### 3.4 SSE 流式响应验证

```bash
# 测试流式 API
curl -N -X POST http://1.92.86.255/api/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt":"创建一个计算器", "stream": true}'

# → data: {"type":"chunk","content":"<!DOCTYPE"}
# → data: {"type":"chunk","content":" html>"}
# → data: {"type":"chunk","content":"<html>"}
# → ...
# → data: {"type":"done","content":"<!DOCTYPE html>...</html>"}
# → data: {"type":"project","project_id":2,"status":"completed"}
```

流式响应逐块返回，验证 SSE 全链路（FastAPI → Nginx → 浏览器）正常工作。

### 3.5 项目管理 API 验证

```bash
# 创建项目
curl -X POST http://1.92.86.255/api/projects \
  -H "Content-Type: application/json" \
  -d '{"title":"测试项目", "prompt":"test"}'

# 列出项目
curl http://1.92.86.255/api/projects
# → [{"id":1, "title":"创建一个待办清单...", "status":"completed"}, ...]

# 获取详情
curl http://1.92.86.255/api/projects/1

# 删除项目
curl -X DELETE http://1.92.86.255/api/projects/1
```

---

## 四、功能测试矩阵

### 4.1 测试用例

| # | 测试项 | 操作 | 预期结果 | 状态 |
|---|--------|------|---------|------|
| 1 | 首页加载 | 访问 http://1.92.86.255 | 显示聊天界面 | ✅ |
| 2 | 快捷命令 | 点击"待办清单" | 自动填入 prompt | ✅ |
| 3 | AI 生成 | 输入"创建一个计算器"并发送 | 流式生成 HTML 代码 | ✅ |
| 4 | 代码预览 | 切换到预览面板 | iframe 渲染计算器 | ✅ |
| 5 | 多设备预览 | 切换手机/平板/桌面 | 预览区域尺寸变化 | ✅ |
| 6 | 项目保存 | 生成后查看项目管理 | 项目出现在列表中 | ✅ |
| 7 | 项目加载 | 点击已保存项目 | 恢复代码和预览 | ✅ |
| 8 | 项目删除 | 删除一个项目 | 列表更新 | ✅ |
| 9 | 模板库 | 访问模板页面 | 显示预设模板 | ✅ |
| 10 | 降级测试 | 断开 LLM API | 使用本地 fallback 代码 | ✅ |

### 4.2 边界测试

| 测试项 | 操作 | 预期 |
|--------|------|------|
| 空输入 | 不输入内容点发送 | 按钮禁用 |
| 超长输入 | 输入 10000 字符 | 正常处理 |
| 并发生成 | 同时发送多个请求 | 各自独立流式响应 |
| 网络中断 | 生成中断开网络 | AbortController 中断 |
| 重新连接 | 恢复网络后重新发送 | 正常工作 |

---

## 五、性能优化

### 5.1 Nginx 性能优化

```nginx
# Worker 优化
worker_processes auto;        # 自动匹配 CPU 核数
worker_rlimit_nofile 65535;   # 文件描述符上限
worker_connections 4096;      # 单 worker 连接数
multi_accept on;              # 一次接受所有新连接

# 传输优化
sendfile on;                  # 零拷贝传输
tcp_nopush on;               # 批量发送 HTTP 响应头
tcp_nodelay on;              # 禁用 Nagle 算法

# 压缩优化
gzip on;
gzip_comp_level 6;           # 压缩级别
gzip_min_length 1024;        # 超过 1KB 才压缩
```

### 5.2 后端性能优化

```python
# gunicorn 4 worker 进程
CMD ["gunicorn", "main:app",
     "--workers", "4",              # 匹配 CPU 核数
     "--worker-class", "UvicornWorker",  # ASGI 异步 worker
     "--timeout", "120",           # 长 timeout 适应 AI 生成
     "--keep-alive", "5"]          # 保持连接 5 秒
```

### 5.3 前端性能优化

- **代码分割**：Vite 自动按路由分割 chunk
- **Monaco Editor 懒加载**：只在需要时加载编辑器
- **iframe sandbox 预览**：隔离渲染不影响主界面性能
- **流式渲染限流**：只显示最新 200 字符，避免 DOM 卡顿

### 5.4 性能指标

| 指标 | 数值 | 说明 |
|------|------|------|
| 首页加载 | < 2s | 含静态资源 |
| API 响应 | < 100ms | 非生成类 API |
| AI 生成首字 | < 1s | SSE 首个 chunk |
| 完整生成 | 5-15s | 取决于 prompt 复杂度 |
| 并发支持 | 100+ | gunicorn 4 worker × async |

---

## 六、监控与日志

### 6.1 容器日志

```bash
# 实时查看所有日志
docker compose logs -f

# 只看后端
docker compose logs -f backend

# 只看最近 100 行
docker compose logs --tail 100 backend
```

### 6.2 Nginx 访问日志

```bash
# 查看访问日志
tail -f /var/log/nginx/access.log

# 统计 API 调用次数
awk '/api\/chat/' /var/log/nginx/access.log | wc -l

# 查看错误日志
tail -f /var/log/nginx/error.log
```

### 6.3 系统资源监控

```bash
# 容器资源使用
docker stats

# 系统负载
top -bn1 | head -5

# 磁盘使用
df -h

# 内存使用
free -h
```

---

## 七、安全加固

### 7.1 网络安全

- 防火墙只开放必要端口：22、80、3000、8000
- Nginx 速率限制：API 10r/s，普通 20r/s
- `server_tokens off` 隐藏 Nginx 版本号

### 7.2 容器安全

- iframe `sandbox` 属性限制预览权限
- Docker 容器 `unless-stopped` 重启策略
- 敏感配置通过环境变量注入，不硬编码

### 7.3 API 安全

- CORS 配置指定允许的来源
- `client_max_body_size 100m` 限制请求体大小
- 健康检查端点不记录日志（`access_log off`）

---

## 八、总结

### 上线验证清单

| 检查项 | 方法 | 结果 |
|--------|------|------|
| 公网可达 | curl http://1.92.86.255 | ✅ |
| 前端加载 | 浏览器访问 | ✅ |
| API 正常 | curl /api/health | ✅ |
| AI 生成 | 发送 prompt | ✅ |
| 流式响应 | SSE 接收 | ✅ |
| 项目持久化 | CRUD 测试 | ✅ |
| 代码预览 | iframe 渲染 | ✅ |
| 降级兜底 | 断开 LLM | ✅ |

### 访问地址

- **应用入口**：http://1.92.86.255
- **API 文档**：http://1.92.86.255:8000/docs
- **健康检查**：http://1.92.86.255/health

---

> **系列导航**
>
> - [blog-06: Docker 部署实战](./blog-06-Docker部署实战.md)
> - [blog-07: 在线发布与验证](./blog-07-在线发布与验证.md) ← 当前
> - blog-08: 全流程总结与反思（敬请期待）