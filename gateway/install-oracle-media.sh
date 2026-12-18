#!/usr/bin/env bash
set -euo pipefail
# First stage: dedicated, local-only service. No existing services, DNS, firewall, or media touched.
[[ $EUID -eq 0 ]] || { echo "Run with sudo from your Oracle terminal."; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
[[ ! -e /etc/systemd/system/ligera-oracle-media.service ]] || { echo "Service already installed; refusing to overwrite."; exit 1; }
[[ ! -e /etc/ligera-media/key ]] || { echo "Signing key already exists; refusing to overwrite."; exit 1; }
[[ -z "$(ss -H -ltn 'sport = :18766')" ]] || { echo "Port 18766 occupied."; exit 1; }
command -v python3 >/dev/null
if ! getent passwd ligera-media >/dev/null; then useradd --system --no-create-home --shell /sbin/nologin ligera-media; fi
install -d -o root -g root -m 0755 /opt/ligera-oracle-media
install -d -o root -g ligera-media -m 0750 /etc/ligera-media
install -d -o ligera-media -g ligera-media -m 0750 /var/lib/ligera-media
install -o root -g root -m 0755 "$HERE/oracle-media.py" /opt/ligera-oracle-media/
install -o root -g root -m 0755 "$HERE/migrate-oracle.py" /opt/ligera-oracle-media/
umask 077
python3 -c 'import secrets;print(secrets.token_hex(32))' > /etc/ligera-media/key
chown root:ligera-media /etc/ligera-media/key
chmod 0640 /etc/ligera-media/key
cat > /etc/systemd/system/ligera-oracle-media.service <<'UNIT'
[Unit]
Description=Ligera Synergy authenticated Oracle media origin
After=network.target

[Service]
User=ligera-media
Group=ligera-media
Type=simple
ExecStart=/usr/bin/python3 /opt/ligera-oracle-media/oracle-media.py --root /var/lib/ligera-media --key-file /etc/ligera-media/key --port 18766
Restart=on-failure
RestartSec=5
UMask=0027
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=/var/lib/ligera-media
RestrictAddressFamilies=AF_INET AF_UNIX
MemoryMax=180M
TasksMax=32

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now ligera-oracle-media
curl --fail --silent --show-error --retry 8 --retry-connrefused http://127.0.0.1:18766/delivery-health
echo
systemctl is-active ligera-oracle-media
echo "Local authenticated media origin installed. Next: public HTTPS, environment keys and copy-first migration."
