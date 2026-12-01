#!/usr/bin/env bash
# ==============================================================================
# ClipStudio — Ubuntu 22.04 / 24.04 Production Setup & Update Script
# Domain: clipperbalkan.com
# Usage:
#   First install:  sudo bash deploy-ubuntu.sh
#   After git pull: npm install && npm run build && pm2 restart clipstudio
# ==============================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-clipperbalkan.com}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK_DIR="/var/lib/klipstudio"
PORT=3000

echo "==> [1/6] Installing Ubuntu system dependencies (FFmpeg, Fontconfig, DejaVu fonts, Nginx, Certbot, Python3)..."
apt-get update -y
apt-get install -y curl git ffmpeg fontconfig fonts-dejavu-core nginx certbot python3-certbot-nginx ca-certificates

# Install Node.js 22 LTS if not present
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]]; then
  echo "==> Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Install latest yt-dlp binary for reliable YouTube audio extraction on Ubuntu VPS
echo "==> [2/6] Installing latest yt-dlp binary..."
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
chmod a+rx /usr/local/bin/yt-dlp
chmod a+rx "${APP_DIR}/bin/yt-dlp" 2>/dev/null || true

# Create persistent working directory so Google Device Link OAuth & Whisper ONNX models persist across reboots
echo "==> [3/6] Preparing persistent storage at ${WORK_DIR}..."
mkdir -p "${WORK_DIR}"
chmod 755 "${WORK_DIR}"

if [[ ! -f "${APP_DIR}/.env" ]]; then
  cat > "${APP_DIR}/.env" <<EOF
PORT=${PORT}
NODE_ENV=production
APP_URL=https://${DOMAIN}
KLIPSTUDIO_WORK_DIR=${WORK_DIR}
GROQ_API_KEY=
EOF
  echo "Created ${APP_DIR}/.env"
fi

# Ensure at least 2 GB Swap on 1 GB RAM micro instances so Linux OOM killer never kills Node/FFmpeg
SWAP_MB="$(free -m | awk '/^Swap:/ {print $2}')"
if [[ "${SWAP_MB:-0}" -lt 1024 && ! -f /swapfile ]]; then
  echo "==> Creating 2 GB swapfile for low-RAM VPS stability..."
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=20 >/dev/null 2>&1 || true
fi

echo "==> [4/6] Installing Node packages & building production frontend (dist/)..."
cd "${APP_DIR}"
npm install
npm run build

echo "==> [5/6] Starting ClipStudio Node.js server with PM2..."
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

pm2 delete clipstudio >/dev/null 2>&1 || true
NODE_ENV=production NODE_OPTIONS="--max-old-space-size=384 --max-http-header-size=524288" PORT=${PORT} KLIPSTUDIO_WORK_DIR="${WORK_DIR}" pm2 start npm --name "clipstudio" -- start
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "==> [6/6] Configuring Nginx reverse proxy for ${DOMAIN} and www.${DOMAIN}..."
mkdir -p /etc/nginx/conf.d
cat > "/etc/nginx/conf.d/clipstudio-limits.conf" <<EOF
client_max_body_size 350M;
proxy_read_timeout 600s;
proxy_connect_timeout 300s;
proxy_send_timeout 600s;
EOF

cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} www.${DOMAIN};

    # Allow large video uploads & canvas exports up to 350MB
    client_max_body_size 350M;
    proxy_read_timeout 600s;
    proxy_connect_timeout 300s;
    proxy_send_timeout 600s;

    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;
        proxy_request_buffering off;
    }
}
EOF

ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo ""
echo "=============================================================================="
echo " ClipStudio is running on port ${PORT} and proxied via Nginx for ${DOMAIN}!"
echo " Next step — enable HTTPS SSL certificate (required for browser capture):"
echo "   sudo certbot --nginx -d ${DOMAIN} -d www.${DOMAIN}"
echo ""
echo " Future GitHub updates:"
echo "   git pull && npm install && npm run build && pm2 restart clipstudio"
echo "=============================================================================="
