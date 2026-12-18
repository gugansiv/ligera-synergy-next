# Ligera Oracle media migration (copy-first)

This change keeps the existing PostgreSQL data, businesses, accounts, media IDs, playlists, campaigns, and player pairings. The new provider is **disabled for writes by default**, and existing Blob sources remain untouched until an individual copy passes verification. No fresh mode or automatic Blob deletion is added.

## Oracle server setup

The lightweight Python origin listens only on 127.0.0.1:18766 and uses a dedicated systemd service account. Direct access requires a short-lived HMAC capability tied to the object path, MIME type, method, byte length and expiry. It verifies uploads with SHA-256, rejects overwrites, confines tenants to UUID paths, restricts browser origins, limits concurrent traffic and keeps 5 GiB free. HTTPS must be terminated by a trusted proxy.

1. Put `oracle-media.py`, `migrate-oracle.py`, `install-oracle-media.sh` and `configure-oracle-https.sh` together on Oracle and run:
   ```sh
   sudo bash install-oracle-media.sh
   ```
2. In the authoritative domain DNS, create an A record `media.bonappetitcafe.co.uk` pointing to the verified Oracle public IP; verify the IP is reserved or stable.
3. Allow incoming TCP 80 and 443 only for the media host's public interface in the OCI network and local firewall; do not open 18766.
4. Run `sudo bash configure-oracle-https.sh http`. Use your approved ACME/Certbot installation to issue a certificate with webroot `/var/www/ligera-acme` for the media hostname. Arrange renewal and nginx reload. Run `sudo bash configure-oracle-https.sh tls`; verify the host SELinux policy allows the scoped nginx loopback connection, without disabling SELinux or other protections.
5. Verify `https://media.bonappetitcafe.co.uk/delivery-health` returns 200 with the expected TLS certificate. An unsigned media URL must return 403.

## Vercel configuration

In **ligera-synergy-next** production environment variables, set:

- `ORACLE_MEDIA_URL=https://media.bonappetitcafe.co.uk`
- `ORACLE_MEDIA_KEY`: copy the signing key from the server securely into an encrypted environment variable. Never paste it in chat, source control, logs or shell history.
- `ORACLE_MEDIA_WRITE=0` (initially).

Deploy the branch in a preview or controlled test. Check health, then test one asset. Do not remove the original Blob settings. The GitHub branch does not set any secret or deploy itself to production.

## Preserve and migrate existing assets

Once the integration and HTTPS endpoint are verified on production, use the root terminal of the Oracle server:

```sh
sudo python3 /opt/ligera-oracle-media/migrate-oracle.py copy
sudo python3 /opt/ligera-oracle-media/migrate-oracle.py one
# Verify the migrated asset in Studio and on a paired screen first.
sudo python3 /opt/ligera-oracle-media/migrate-oracle.py all
```

The CLI prompts for the existing Studio administrator password using a no-echo prompt. The session token is held in memory, never written to disk. It refuses unexpected source/target hosts, copies media to temporary files, verifies checksums and size against Oracle, and uses the authenticated admin-only migration endpoint and conditional workspace update. A failed source read **does not** mark or remove media; a quota-blocked original may need the original media re-uploaded or Blob access restored. A migrated media pointer can be rolled back with the admin-only migration endpoint after confirming the original is still available. Existing IDs and playlists are unchanged.

After validating direct uploads and player playback, set `ORACLE_MEDIA_WRITE=1` and redeploy. New media then uploads directly from the browser to Oracle over HTTPS, bypassing Blob.

Do not delete Vercel source files or clear TV caches during recovery. Confirm production playback, media count, checksums, backups, capacity, and certificate renewal before considering removal of legacy storage. The existing application UI and operational database remain on Vercel/Neon; only large media storage and delivery switch.
