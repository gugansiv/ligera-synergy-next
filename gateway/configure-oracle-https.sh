#!/usr/bin/env bash
set -euo pipefail
# Dedicated vhost only. Run "http" before issuing a trusted TLS certificate, "tls" afterward.
[[ $EUID -eq 0 ]] || { echo "Run with sudo."; exit 1; }
DOMAIN=media.bonappetitcafe.co.uk
CONF=/etc/nginx/conf.d/ligera-oracle-media.conf
ACME=/var/www/ligera-acme
mode="${1:-http}"
[[ "$mode" == http || "$mode" == tls ]] || { echo "Use http or tls."; exit 1; }
[[ "$(systemctl is-active ligera-oracle-media)" == active ]]
if [[ "$mode" == http ]]; then
  [[ ! -e "$CONF" ]] || { echo "Existing vhost present; refusing to overwrite."; exit 1; }
  dnf install -y nginx
  install -d -m 0755 "$ACME/.well-known/acme-challenge"
  cat > "$CONF" <<'NGINX'
server {
  listen 80;
  server_name media.bonappetitcafe.co.uk;
  location ^~ /.well-known/acme-challenge/ { root /var/www/ligera-acme; }
  location / { return 404; }
}
NGINX
else
  [[ -f "$CONF" && -r /etc/letsencrypt/live/$DOMAIN/fullchain.pem && -r /etc/letsencrypt/live/$DOMAIN/privkey.pem ]] || { echo "HTTP vhost or trusted certificate not ready."; exit 1; }
  cp -a "$CONF" "$CONF.bak"
  cat > "$CONF" <<'NGINX'
server {
  listen 80;
  server_name media.bonappetitcafe.co.uk;
  location ^~ /.well-known/acme-challenge/ { root /var/www/ligera-acme; }
  location / { return 301 https://media.bonappetitcafe.co.uk$request_uri; }
}
server {
  listen 443 ssl;
  server_name media.bonappetitcafe.co.uk;
  ssl_certificate /etc/letsencrypt/live/media.bonappetitcafe.co.uk/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/media.bonappetitcafe.co.uk/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  # Do not log signed request URLs.
  access_log off;
  client_max_body_size 250m;
  client_body_timeout 120s;
  location / {
    proxy_pass http://127.0.0.1:18766;
    proxy_http_version 1.1;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 120s;
    proxy_send_timeout 120s;
    proxy_set_header Host $host;
  }
}
NGINX
  # SELinux permits the named nginx proxy to connect to the loopback media origin.
  if command -v getenforce >/dev/null && [[ "$(getenforce)" == Enforcing ]]; then
    echo "SELinux enforcing: configure a scoped reverse-proxy policy for TCP 18766 before enabling TLS"
    echo "Inspect audit denials and apply your approved policy; this script will not weaken SELinux."
  fi
fi
if ! nginx -t; then
  [[ "$mode" == tls ]] && cp -a "$CONF.bak" "$CONF" || rm -f "$CONF"
  exit 1
fi
systemctl enable --now nginx
systemctl reload nginx
echo "Nginx stage $mode configured. Verify OCI ingress and host firewall rules for HTTPS."
