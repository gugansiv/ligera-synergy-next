#!/usr/bin/env bash
set -euo pipefail
SERVICE_NAME="ligera-synergy-lan"
if [[ $EUID -ne 0 ]]; then echo "Run with sudo: sudo bash lan/uninstall-linux-service.sh"; exit 1; fi
systemctl disable --now "$SERVICE_NAME" 2>/dev/null || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
echo "Ligera Synergy service removed. Local media and state were not deleted."
