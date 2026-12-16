# Preferred rollout: fresh Windows storage (no Blob migration)

Gugan requested a fresh media library instead of copying any old Blob files.
Keep Vercel as the control plane and PostgreSQL as the data store. Keep existing
business accounts, credentials, screen registrations/pairing, groups, playlists
and schedule definitions.

1. Run the already supplied Ligera-Windows-V2.3-Media-Delivery.cmd on the
   Windows laptop. It adds signed local media delivery and the planned Caddy
   HTTPS setup without reinstalling the gateway or changing heartbeat pairing.
   Check the dedicated media hostname, DNS, router forwarding, HTTPS certificate
   and external playback connectivity. Keep ports 18765/18766 loopback only.
2. Deploy this tested code after the public HTTPS endpoint is confirmed. Set
   WINDOWS_MEDIA_URL to the dedicated HTTPS origin and WINDOWS_MEDIA_KEY to the
   protected companion key, directly in the project's sensitive env variables.
   Leave WINDOWS_MEDIA_WRITE=0 and WINDOWS_MEDIA_FRESH=0 while testing.
3. Set WINDOWS_MEDIA_FRESH=1 (this enables Windows-only uploads) and redeploy.
   The live library and screen feeds exclude all previous Blob image/video
   files. Legacy file references and playlist slots are archived in workspace
   metadata at the next successful edit; the original Blob bytes are not copied,
   deleted or used for playback. Text/web content remains because it isn't Blob
   media; playlist names, screen assignments and schedules remain in place.
   Old media-only playlists will have no items until new files are uploaded.
   Old cached TV media may play while a screen is offline; reconnect it to
   receive the refreshed feed.
4. Upload a small new image/video in Studio and test a remote TV, including
   video range requests. No migration CMD is required, and the migration API
   is disabled in fresh mode. Then upload the remaining new media.

Do not delete Blob stores, credentials or source files automatically. They may
be shared with other applications and are kept as a rollback safety net. Review
them separately if physical deletion is desired. Disabling fresh mode does not
automatically restore archived metadata after a workspace edit. Before any
rollback, preserve or export the active workspace and retained legacy metadata.

The Windows companion, Caddy public TLS and production deployment must still be
verified on the laptop and cloud project. The original WINDOWS-MIGRATION.md
describes copy-first migration only; it is no longer the preferred rollout.
