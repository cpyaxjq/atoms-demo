#!/bin/bash
# Atoms-Demo 一键部署脚本 (Rust 后端 + 前端静态 + Nginx)
# 在服务器上以 root 运行: bash /opt/atoms-demo/deploy.sh
set -e

REPO_DIR=/opt/atoms-demo
SERVER_IP=113.45.247.50

echo "=== [1/6] 拉取最新代码 ==="
cd $REPO_DIR
git fetch origin && git reset --hard origin/main
echo "Code: $(git log --oneline -1)"

echo "=== [2/6] 构建前端 ==="
cd $REPO_DIR/frontend
npm install --no-audit --no-fund
npm run build
echo "Frontend dist: $(ls dist | head -5)"

echo "=== [3/6] 配置 .env ==="
cd $REPO_DIR/backend-rust
cat > .env <<EOF
HOST=0.0.0.0
PORT=8000
DATABASE_URL=sqlite://./data/atoms.db
LLM_API_BASE_URL=https://vista.techstar.com.cn:30096/v1
LLM_API_KEY=sk-D9m24RqVLp3Pyr5AMlmRt1Fjz0Slshv5pxxScgznJiaTQF4y
LLM_MODEL=glm-5.4
LLM_VERIFY_SSL=true
LLM_MAX_TOKENS=16384
LLM_TIMEOUT=300
LLM_THINKING_DISABLED=true
EXTRA_MODELS=glm-5.3-flash,deepseek-flash
CORS_ORIGINS=http://$SERVER_IP
RATE_LIMIT_CHAT=10
RATE_LIMIT_GLOBAL=60
# Sandbox disabled by default: chromiumoxide 0.7 is incompatible with the
# CDP protocol of modern Chromium (159+), so headless verification would
# fail to deserialize WS messages. Code path is ready for a future upgrade.
SANDBOX_ENABLED=false
SANDBOX_CHROME_PATH=/usr/bin/chromium-browser
APP_NAME=Atoms-Demo
APP_VERSION=3.0.0
EOF
mkdir -p data
echo ".env written (sandbox disabled: no chromium on this box)"

echo "=== [4/6] 构建 Rust 后端 ==="
if ! command -v cargo &>/dev/null; then
  echo "Installing Rust toolchain..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  source ~/.cargo/env
fi
source ~/.cargo/env
cargo build --release
echo "Backend binary: $(ls -lh target/release/atoms-demo | awk '{print $5}')"

echo "=== [5/6] 安装 systemd 服务与 nginx 配置 ==="
cp $REPO_DIR/deploy/atoms-backend.service /etc/systemd/system/atoms-backend.service
systemctl daemon-reload
systemctl enable --now atoms-backend
systemctl restart atoms-backend

# nginx: 用 atoms.conf 覆盖默认 server（避免 80 端口冲突）
cp $REPO_DIR/deploy/nginx-atoms.conf /etc/nginx/conf.d/atoms.conf
# 去掉 nginx.conf 里内嵌的默认 80 server（若存在）
if grep -q "listen       80;" /etc/nginx/nginx.conf; then
  sed -i '/server {/,/^}/d' /etc/nginx/nginx.conf || true
fi
nginx -t
systemctl reload nginx

echo "=== [6/6] 健康检查 ==="
sleep 3
echo "Backend log tail:"
tail -n 5 /var/log/atoms-demo.log || true
echo "API health: $(curl -s http://127.0.0.1:8000/api/health)"
echo "Frontend HTTP: $(curl -s -o /dev/null -w '%{http_code}' http://$SERVER_IP/)"
echo "=== Deploy Complete: http://$SERVER_IP/ ==="
