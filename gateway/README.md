# Oracle media gateway (staged, not production enabled)

This branch keeps PostgreSQL and existing Blob assets unchanged. Once the gateway is deployed and the two ORACLE_MEDIA variables are configured, new uploads go straight from Studio to the Oracle host, without a Vercel Blob write or HEAD request. Existing assets continue using their original provider; no bulk migration or deletion occurs.

## Server
Clone this private repository using your existing authorised GitHub credentials. Check out feature/oracle-media-gateway. From the repository root run:

    sudo bash gateway/install-oracle.sh

The systemd service binds only to 127.0.0.1:8766. Place a trusted HTTPS reverse proxy in front of it (e.g. existing Caddy/Nginx). Configure a dedicated DNS hostname, TLS certificate, OCI security list and OS firewall to allow HTTPS; never expose 8766 publicly. Do not log signed query strings. Configure request size to at least 250 MiB, streaming uploads and responses, and sufficiently long timeouts. Caddy example for an existing Caddy installation:

    media.example.com {
        reverse_proxy 127.0.0.1:8766
    }

Replace media.example.com with the actual hostname. Verify HTTPS /health returns 200 before enabling Studio.

## Studio
In the existing Vercel project, add production ORACLE_MEDIA_URL (HTTPS origin only) and ORACLE_MEDIA_KEY (the 64-character hex GATEWAY_KEY generated in /etc/ligera-media/gateway.env). Enter the key directly as a sensitive environment variable; do not paste into chat or GitHub. Never reuse the existing application signing key. Keep both Blob credentials for legacy media. Redeploy after build limit clears. A preview should use separate storage and credentials, never the production gateway.

## Safety checks before cutover
Run npm ci, npm test and npm run build with Node 22.12+. Check two different business accounts, session revocation, private preview, upload progress, video range requests, offline player caching and playback after signed URL expiry. Test a small image first. Configure disk monitoring, off-host backups and a reviewed orphan cleanup policy. The new gateway is not yet integrated with permanent business purge; do not enable production uploads until deletion lifecycle is covered. Existing data migration and full production verification remain outstanding.

Oracle server smoke test on 16 December 2026 passed health, signed upload, metadata, playback, range, expired/unsigned rejection, overwrite prevention, origin checks and deletion using temporary test files. It did not exercise the full Studio or public HTTPS. Installation as root is blocked by the existing SentinelX NoNewPrivileges policy; run the installer through the operator's authorised terminal rather than weakening the agent.

## Rollback
Keep the previous deployment and Blob stores. Remove ORACLE_MEDIA_URL only after ensuring all new Oracle assets remain reachable or are migrated back; assets tagged oracle require the gateway for playback.
