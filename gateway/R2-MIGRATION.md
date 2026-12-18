# Cloudflare R2 media migration
This opt-in backend keeps the database, businesses, playlists, screens, IDs, and old Blob objects unchanged. New media bytes upload directly from Studio to a private R2 Standard bucket and screen downloads use short-lived signed S3 API URLs. The custom media DNS record is not needed for private S3 delivery. Do not enable a public bucket URL.

1. Activate R2 Standard and create the private bucket `ligera-media` (automatic location; use the default, non-jurisdictional S3 endpoint).
2. Create an Object Read & Write API token scoped only to this bucket. Set encrypted/sensitive deployment variables `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Never browser-bundle the secret or commit credentials.
3. Configure R2 CORS:
```json
[
  {
    "AllowedOrigins": ["https://signage.bonappetitcafe.co.uk", "https://ligera-synergy-next.vercel.app", "https://batv.vercel.app"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "If-None-Match", "Range"],
    "ExposeHeaders": ["Content-Length", "Content-Type", "Content-Range", "ETag"],
    "MaxAgeSeconds": 3600
  }
]
```
Add the exact approved preview host only for preview smoke testing. Verify presigned PUT creates a test object, a repeated PUT receives 412 (no overwrite), GET/HEAD return exact MIME and length, Range GET returns 206, and a private unsigned URL fails. Test authenticated user permissions and player caching.
4. Deploy and verify API health reports R2 configured. Leave `R2_MEDIA_WRITE` unset until the bucket and upload validation are confirmed. Existing Blob delivery continues until each copied asset is switched.
5. Copy-only: `python3 gateway/migrate-r2.py copy --account ACCOUNT_ID --bucket ligera-media`. This prompts for existing Studio administrator credentials. It reads one Blob source once, uploads only if absent, and requests independent R2 SHA-256 verification. Source Blob quota may prevent downloads. If any copy fails, retain source metadata, recover the original file from backup or wait for the original provider. Do not remove old Blob objects.
6. One pilot cutover: `python3 gateway/migrate-r2.py one --account ACCOUNT_ID --bucket ligera-media`. Confirm one player loads the expected media, then use `all`. Migration uses existing object IDs and metadata compare-and-swap; originals stay retained. The authenticated admin migration endpoint supports asset-level rollback for migrated assets. After successful tests, enable `R2_MEDIA_WRITE=1` in production and redeploy. Deploying before migration completion is intentionally safe: untouched assets continue using Blob.
7. Check Cloudflare monthly usage regularly (10 GB Standard storage, 1M Class A, 10M Class B free). R2 is usage-billed above these limits; there is no guarantee of zero charge. Keep a copy of originals and avoid polling or unnecessary object reads. No custom DNS changes are required for direct R2 endpoint.
