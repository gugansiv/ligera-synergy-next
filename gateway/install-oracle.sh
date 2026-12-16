#!/usr/bin/env bash
set -euo pipefail
# Run as root from the checked-out repository on Oracle Linux.
[[ ${EUID} -eq 0 ]] || { echo "Run with sudo."; exit 1; }
here="$(cd "$(dirname "$0")" && pwd)"
getent passwd ligera-media >/dev/null || useradd --system --no-create-home --shell /sbin/nologin ligera-media
install -d -o root -g root -m 0755 /opt/ligera-media
install -d -o ligera-media -g ligera-media -m 0700 /var/lib/ligera-media
install -d -o root -g root -m 0700 /etc/ligera-media
install -o root -g root -m 0644 "$here/oracle_media.py" /opt/ligera-media/oracle_media.py
if [[ ! -f /etc/ligera-media/gateway.env ]]; then
  umask 077
  printf 'GATEWAY_KEY=%s\nGATEWAY_DATA=/var/lib/ligera-media\nGATEWAY_PORT=8766\nGATEWAY_ORIGINS=https://signage.bonappetitcafe.co.uk,https://ligera-synergy-next.vercel.app\n' "$(python3 -c 'import secrets;print(secrets.token_hex(32))')" > /etc/ligera-media/gateway.env
fi
cat > /etc/systemd/system/ligera-media.service <<'UNIT'
[Unit]
Description=Ligera Synergy Oracle media gateway
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
User=ligera-media
Group=ligera-media
EnvironmentFile=/etc/ligera-media/gateway.env
ExecStart=/usr/bin/python3 /opt/ligera-media/oracle_media.py
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/ligera-media
UMask=0077
MemoryMax=180M
TasksMax=32
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now ligera-media
systemctl restart ligera-media
for i in {1..15}; do
  if curl -fsS http://127.0.0.1:8766/health >/dev/null; then echo "Gateway is ready on loopback port 8766."; exit 0; fi
  sleep 1
done
systemctl status ligera-media --no-pager
exit 1
