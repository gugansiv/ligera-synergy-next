#!/usr/bin/env bash
set -euo pipefail
LAN_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DATA_DIR="$LAN_DIR/data"
SERVICE_NAME="ligera-synergy-lan"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
RUN_USER="${SUDO_USER:-$(id -un)}"
NODE_BIN="$(command -v node || true)"
if [[ $EUID -ne 0 ]]; then echo "Run with sudo: sudo bash lan/install-linux-service.sh"; exit 1; fi
if [[ -z "$NODE_BIN" ]]; then echo "Node.js is not installed or not on PATH."; exit 1; fi
if ! "$NODE_BIN" -e "if(Number(process.versions.node.split('.')[0])<20)process.exit(1)"; then echo "Node.js 20 or newer is required."; exit 1; fi
mkdir -p "$DATA_DIR/media"
if [[ ! -f "$DATA_DIR/admin-key.txt" ]]; then
  openssl rand -hex 32 > "$DATA_DIR/admin-key.txt"
fi
chown -R "$RUN_USER":"$(id -gn "$RUN_USER")" "$DATA_DIR"
chmod 700 "$DATA_DIR" "$DATA_DIR/media"
chmod 600 "$DATA_DIR/admin-key.txt"
cat > "$SERVICE_FILE" <<UNIT
[Unit]
Description=Ligera Synergy LAN Signage Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$LAN_DIR
Environment=HOST=0.0.0.0
Environment=PORT=8787
Environment=LIGERA_LAN_DATA=$DATA_DIR
ExecStart=$NODE_BIN $LAN_DIR/server.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"
echo "Ligera Synergy LAN service installed and enabled at boot."
echo "Status: sudo systemctl status $SERVICE_NAME"
echo "Admin key: $DATA_DIR/admin-key.txt (read it securely; do not share it)."
