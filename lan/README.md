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
powershell -ExecutionPolicy Bypass -File .\\lan\\start-windows.ps1
```

Keep the terminal open for foreground operation. Open the printed LAN URL from a phone or laptop on the same Wi-Fi. Enter the persistent local admin key, upload media, create a playlist, add screens, and assign playlists.

## Automatic startup after reboot

Windows (run PowerShell as Administrator from the repository root):

```powershell
powershell -ExecutionPolicy Bypass -File .\\lan\\install-autostart.ps1
```

This registers a SYSTEM startup task, starts the Node server at boot before sign-in, and configures restart-on-failure. Remove only the startup task (preserving media and settings) with:

```powershell
powershell -ExecutionPolicy Bypass -File .\\lan\\uninstall-autostart.ps1
```

Ubuntu / Linux dedicated server:

```bash
sudo bash ./lan/install-linux-service.sh
```

This installs and enables a systemd service with automatic restart at boot. Check it with `sudo systemctl status ligera-synergy-lan`. Remove the service without deleting local media or settings with `sudo bash ./lan/uninstall-linux-service.sh`.

## Mandatory screen orientation

Every screen must be created with an explicit orientation: **Landscape (16:9)** or **Portrait (9:16)**. The screen form requires this selection and the API rejects a missing or invalid value. The selected orientation is stored per screen, displayed in the screen list and passed to the TV player, which applies the matching playback layout. Orientation is not an optional preference and is not a global setting.

## TV player

The LAN player is a browser-based HTML5 player at `/player.html?screen=<screen-id>`. It is designed to run against the local server, not Vercel, during playback.

For LG webOS TV development, see [TV Player — LG webOS profile](../docs/TV-PLAYER-WEBOS.md). The current player uses prepare-before-switch logic: it keeps the active item visible while the next revision's media loads, then switches at a safe item boundary. It does not require a page reload for normal content changes.

A dedicated, installable LG webOS launcher package is a separate deliverable. It requires the LG webOS TV SDK/CLI, simulator checks and physical-TV validation; this repository change does not claim that an installable package has already been built or certified.

Give the server a DHCP reservation in your router so its IP does not change. Confirm that the actual TV model and firmware support the browser/app runtime and the media codecs you plan to use.

## Data and security

- State is stored in `lan/data/state.json`; media is stored in `lan/data/media/`.
- Set `LIGERA_LAN_DATA` to move persistent data to a larger SSD.
- The Windows launcher stores a persistent administrator key in `lan/data/admin-key.txt`; the boot installer restricts that file to the current administrator, SYSTEM, and Administrators.
- Keep this service on a trusted private LAN. Do not port-forward it to the public internet.
- Back up the complete data directory.
- Uploads are limited to 250 MB each and validated by MIME type.
- The player polls the local server for playlist changes. Internet outages do not stop local playback while the LAN server and local network remain available.

## Hybrid operation

- Vercel remains the existing cloud dashboard and remote service.
- This LAN runtime is an independent local control plane and media store.
- The LAN runtime includes QR player-link generation and time/day-based schedules. Schedules use the server PC's local time zone.
- The LAN runtime includes a versioned conflict-safe merge engine (`lan/sync.mjs`). Incoming records are applied only when their `baseVersion` matches the current local version; stale or concurrent edits are returned as conflicts and never overwrite local state.
- Automatic cloud-to-LAN sync is not yet connected. The Vercel application still needs a cloud-side change feed, secure device identity/registration, an outbound LAN-agent sync client, conflict acknowledgements, and media transfer. Until that is built, changes made in the online dashboard do not automatically appear on this LAN server.
- Uploading through this LAN dashboard writes media directly to `lan/data/media/` on this PC. It does not use Vercel Blob or Cloudflare R2. The existing online dashboard still uses its configured cloud media provider; do not use its upload control when you require PC-only storage.
- Remote uploads require a secure private route (such as a VPN) to the LAN server; the server must not be exposed with an unauthenticated public port-forward.
- The local server must remain powered on for TV playback. A Windows laptop is suitable for development/testing; use a dedicated always-on PC for 24/7 production.

## Current scope

Included: local media upload and serving, screen registration with mandatory per-screen landscape/portrait selection, orientation-aware browser playback, QR player links, playlist creation and assignment, day/time schedules, prepare-before-switch player updates, local health status, persistent local JSON state, Windows boot startup installer, and startup-task removal script.

Not yet included: cloud account/team authentication on LAN, secure cloud-to-LAN change feed, automatic cloud sync orchestration, remote media transfer to the PC, remote monitoring, video transcoding, LG webOS SDK packaging, physical TV/24-7 validation and device certification. These remain required before treating this as a complete production replacement.
