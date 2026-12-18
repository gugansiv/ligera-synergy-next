# Windows media storage rollout (V2.3 companion)

Existing V2.3 heartbeat and watchdog remain untouched; this companion listens on localhost:18766, saves tenant-scoped media inside the existing ProgramData\LigeraGatewayV2\media folder, and uses Caddy HTTPS as in the original development plan. The browser uploads directly to Windows and TVs fetch directly from Windows. Vercel remains the control plane; PostgreSQL, user accounts, screen links, playlists and schedules are unchanged.

## 1. Install and verify HTTPS
Run the accompanying Windows setup CMD as administrator. Keep the V2.3 gateway paired. Choose a dedicated hostname (e.g. media.bonappetitcafe.co.uk), point DNS to the laptop network's public IP, and configure router TCP 80/443 forwarding to its reserved LAN IP. Caddy requires reachable ports and a publicly trusted certificate. If the ISP uses CGNAT, stop here; use the previously planned WireGuard public relay instead. Never expose the local gateway ports to the internet. Do not route heavy video through Cloudflare Tunnel or Tailscale Funnel. Do not enable the Windows writer until the external HTTPS endpoint is verified.

## 2. Control-plane configuration
In the correct signage Vercel project set these production-only environment variables:
- WINDOWS_MEDIA_URL=https://your-media-host (origin only)
- WINDOWS_MEDIA_KEY=the secret in protected C:\ProgramData\LigeraGatewayV2\media-delivery.json. Copy directly from the installer to Vercel's sensitive env field, never to chat or GitHub.
- WINDOWS_MEDIA_WRITE=0
Retain DATABASE_URL, SIGNAGE_SECRET, existing RSA/sign-in keys, and both Blob credentials. Build and deploy this branch to an isolated preview first using separate secrets/storage, then deploy to production only after review. Verify /api/health signals windowsMediaConfigured=true, and the Caddy external /delivery-health endpoint returns ready. No Blob data is deleted.

## 3. Copy-first migration
Run the migration CMD (admin password prompt is masked). Start with Copy only to verify SHA-256 and available disk; no asset URLs change. Next choose one asset cutover and test remote playback including range seek and thumbnails from a different internet connection. Then switch all existing referenced media. The server checks Windows file size and SHA-256 over HTTPS before updating metadata with a conditional write. The migration can resume; old Blob data remain as a backup. A failed item is not switched. Re-run after resolving issues. If Blob quota is already exceeded, some source downloads may be unavailable until quota recovers.

## 4. New uploads
Only after remote playback and all media checks succeed, set WINDOWS_MEDIA_WRITE=1 and redeploy. Verify one image and one video from the Studio, on multiple tenants. Test laptop restart and automatic scheduled task recovery. Verify external access, disk reserve, backup/restore and media availability while laptop is offline. New uploads fail instead of silently falling back to Blob. Existing Blob media may remain reachable until copied. A permanent business purge also requires the Windows gateway if its assets are on Windows.

## 5. Rollback and cleanup
For any migrated asset, admin POST /api/media-migration {action:"rollback",studio,id} restores its retained Blob metadata; Windows copy is retained. First set WINDOWS_MEDIA_WRITE=0 to stop new Windows uploads. Do not remove the URL/key while any Windows assets exist. Windows-native new assets need separately verified reverse-copy before a full rollback. Do not delete Blob stores or source media until all references, backups, and playback are verified and retention is approved. The utility migrates referenced image/video assets, not DB records or unreferenced/orphan files.

Public HTTPS and Windows Scheduled Task execution must be verified on the actual laptop; the Linux integration tests do not establish those conditions.
