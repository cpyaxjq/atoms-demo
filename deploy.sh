#!/bin/bash
set -e
echo "=== Atoms-Demo Deploy (Rust Backend v3) ==="
cd /opt/atoms-demo 2>/dev/null || { git clone https://github.com/cpyaxjq/atoms-demo.git /opt/atoms-demo && cd /opt/atoms-demo; }
git fetch origin && git reset --hard origin/main
echo "Code: $(git log --oneline -1)"

# ---- Frontend ----
cd frontend && npm install && npm run build
echo "Frontend built"

# ---- Rust Backend ----
cd ../backend-rust
[ ! -f .env ] && cp .env.example .env 2>/dev/null; true
grep -q CORS_ORIGINS .env 2>/dev/null && sed -i 's|^CORS_ORIGINS=.*|CORS_ORIGINS=http://113.45.247.50|' .env || echo "CORS_ORIGINS=http://113.45.247.50" >> .env

# Install Rust if not present
if ! command -v cargo &>/dev/null; then
  echo "Installing Rust toolchain..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  source ~/.cargo/env
fi

# Install Chromium for sandbox verification
if ! command -v chromium &>/dev/null && ! command -v chromium-browser &>/dev/null; then
  echo "Installing Chromium for sandbox verification..."
  yum install -y chromium 2>/dev/null || apt-get install -y chromium 2>/dev/null || true
fi

echo "Building Rust backend (release)..."
cargo build --release
echo "Backend built"

# Stop old service
systemctl stop atoms-demo 2>/dev/null || pkill -f "atoms-demo" 2>/dev/null || true

# Start new service
nohup ./target/release/atoms-demo > /var/log/atoms-demo.log 2>&1 &
echo "Backend started (PID: $!)"

# ---- Nginx ----
nginx -t && systemctl reload nginx
echo "Services restarted"
sleep 3
echo "HTTP: $(curl -s -o /dev/null -w '%{http_code}' http://localhost/)"
echo "API: $(curl -s http://localhost/api/health)"
echo "=== Deploy Complete ==="
