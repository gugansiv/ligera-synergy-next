# Ligera Synergy — Offline LAN Signage

This is an isolated LAN runtime. It does not replace, rewrite, or deploy the existing Vercel application.

## Requirements

- Node.js 20 or newer
- Windows laptop for development / temporary hosting, or a dedicated always-on PC/mini-PC
- TVs connected to the same Wi-Fi or Ethernet LAN as the server
- TV browser with HTML5 image/video support

## Start on Windows

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\lan\start-windows.ps1
```

The script generates a temporary admin key each time it starts unless you set `LIGERA_LAN_ADMIN_KEY` yourself. Keep the terminal open. Open the printed LAN URL from a phone or laptop on the same Wi-Fi. Enter the admin key, upload media, create a playlist, add screens, and assign playlists.

## Automatic startup after reboot

Windows (run PowerShell as Administrator from the repository root):

```powershell
powershell -ExecutionPolicy Bypass -File .\lan\install-autostart.ps1
```

This registers a SYSTEM startup task, starts the Node server at boot before sign-in, and configures restart-on-failure. Remove only the startup task (preserving media and settings) with:

```powershell
powershell -ExecutionPolicy Bypass -File .\lan\uninstall-autostart.ps1
```

Ubuntu / Linux dedicated server:

```bash
sudo bash ./lan/install-linux-service.sh
```

This installs and enables a systemd service with automatic restart at boot. Check it with `sudo systemctl status ligera-synergy-lan`. Remove the service without deleting local media or settings with `sudo bash ./lan/uninstall-linux-service.sh`.

## TV setup

1. In the LAN dashboard, create a screen.
2. Copy its player URL.
3. Open that URL in the TV's browser.
4. Use the browser's full-screen control. Set the TV browser to reopen the same URL after power loss.

The TV URL is local, for example `http://192.168.1.20:8787/player.html?screen=<screen-id>`. Give the server a DHCP reservation in your router so its IP does not change.

## Data and security

- State is stored in `lan/data/state.json`; media is stored in `lan/data/media/`.
- Set `LIGERA_LAN_DATA` to move persistent data to a larger SSD.
- The Windows launcher stores a persistent administrator key in `lan/data/admin-key.txt`; the boot installer restricts that file to the current administrator, SYSTEM, and Administrators.
- Keep this service on a trusted private LAN. Do not port-forward it to the public internet.
- Back up the complete data directory.
- Uploads are limited to 250 MB each and validated by MIME type.
- The browser player polls the local server for playlist changes. Existing playback continues while the internet is disconnected, as long as the local server and Wi-Fi remain available.

## Hybrid operation

- Vercel remains the existing cloud dashboard and remote service.
- This LAN runtime is an independent local control plane and media store.
- The LAN runtime includes QR player-link generation and time/day-based schedules. Schedules use the server PC's local time zone. TVs refresh their feed and switch when the active schedule changes.
- The LAN runtime includes a versioned conflict-safe merge engine (`lan/sync.mjs`). Incoming records are applied only when their `baseVersion` matches the current local version; stale or concurrent edits are returned as conflicts and never overwrite local state.
- Automatic cloud-to-LAN sync is not yet connected. The Vercel application still needs a cloud-side change feed, secure device identity/registration, an outbound LAN-agent sync client, conflict acknowledgements, and media transfer. Until that is built, changes made in the online dashboard do not automatically appear on this LAN server.
- Uploading through this LAN dashboard writes the media bytes directly to `lan/data/media/` on this PC. It does not use Vercel Blob or Cloudflare R2. The existing online dashboard still uses its configured cloud media provider; do not use its upload control when you require PC-only storage. Remote uploads require a secure private route (such as a VPN) to the LAN server; the server must not be exposed with an unauthenticated public port-forward.
- The local server must remain powered on for TV playback. A Windows laptop is suitable for development/testing; use a dedicated mini-PC for 24/7 production.

## Current scope

Included: local media upload and serving, screen registration, QR player links, playlist creation and assignment, day/time schedules, browser playback, local health status, persistent local JSON state, Windows boot startup installer, and startup-task removal script.

Not yet included: cloud account/team authentication on LAN, secure cloud-to-LAN change feed, automatic cloud sync orchestration, remote media transfer to the PC, remote monitoring, video transcoding, and physical TV/24-7 validation. These remain required before treating this as a complete production replacement.
