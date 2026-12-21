#!/bin/bash
set -e
echo "=== Atoms-Demo Deploy ==="
cd /opt/atoms-demo 2>/dev/null || { git clone https://github.com/cpyaxjq/atoms-demo.git /opt/atoms-demo && cd /opt/atoms-demo; }
git fetch origin && git reset --hard origin/main
echo "Code: $(git log --oneline -1)"
cd frontend && npm install && npm run build
echo "Frontend built"
cd ../backend
[ ! -f .env ] && cp .env.example .env 2>/dev/null; true
grep -q CORS_ORIGINS .env 2>/dev/null && sed -i 's|^CORS_ORIGINS=.*|CORS_ORIGINS=http://113.45.247.50|' .env || echo "CORS_ORIGINS=http://113.45.247.50" >> .env
pip3 install -r requirements.txt 2>/dev/null
echo "Backend configured"
systemctl restart atoms-demo 2>/dev/null || (pkill -f uvicorn 2>/dev/null; nohup uvicorn app.main:app --host 0.0.0.0 --port 8000 > /var/log/atoms-demo.log 2>&1 &)
nginx -t && systemctl reload nginx
echo "Services restarted"
sleep 3
echo "HTTP: $(curl -s -o /dev/null -w '%{http_code}' http://localhost/)"
echo "API: $(curl -s http://localhost/api/health)"
echo "=== Deploy Complete ==="
