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

## TV setup

1. In the LAN dashboard, create a screen.
2. Copy its player URL.
3. Open that URL in the TV's browser.
4. Use the browser's full-screen control. Set the TV browser to reopen the same URL after power loss.

The TV URL is local, for example `http://192.168.1.20:8787/player.html?screen=<screen-id>`. Give the server a DHCP reservation in your router so its IP does not change.

## Data and security

- State is stored in `lan/data/state.json`; media is stored in `lan/data/media/`.
- Set `LIGERA_LAN_DATA` to move persistent data to a larger SSD.
- Set a fixed `LIGERA_LAN_ADMIN_KEY` for a persistent key.
- Keep this service on a trusted private LAN. Do not port-forward it to the public internet.
- Back up the complete data directory.
- Uploads are limited to 250 MB each and validated by MIME type.
- The browser player polls the local server for playlist changes. Existing playback continues while the internet is disconnected, as long as the local server and Wi-Fi remain available.

## Hybrid operation

- Vercel remains the existing cloud dashboard and remote service.
- This LAN runtime is an independent local control plane and media store.
- The LAN runtime now includes a versioned conflict-safe merge engine (`lan/sync.mjs`). Incoming records are applied only when their `baseVersion` matches the current local version; stale or concurrent edits are returned as conflicts and never overwrite local state.
- This is the merge protocol foundation, not a live cloud connector. The existing Vercel application still needs a cloud-side adapter, identity mapping, authenticated transport, and media transfer before automatic two-way synchronisation can be enabled. Until then, do not assume changes made in one environment appear in the other.
- The local server must remain powered on for TV playback. A Windows laptop is suitable for development/testing; use a dedicated mini-PC for 24/7 production.

## Current scope

Included: local media upload, local media serving, screen registration, playlist creation, screen-to-playlist assignment, browser playback, local health status, and persistent local JSON state.

Not yet included: cloud account/team authentication, QR pairing, remote monitoring, automatic cloud sync, schedule/calendar rules, video transcoding, and a Windows service installer. Those must be added and tested before treating this as a full production replacement.
