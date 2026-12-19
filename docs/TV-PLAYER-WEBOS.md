# Ligera Synergy — LG webOS TV Player Profile

## Target

This profile targets LG webOS televisions using the LG webOS TV web-application runtime. It is separate from Android TV, VIDAA and generic desktop-browser packaging.

**Hardware validation is mandatory.** A television's brand, operating-system family, firmware and browser/runtime capabilities must be verified on the actual device before claiming compatibility. A Hisense VIDAA television does not become a webOS device because the signage project targets webOS; this profile only applies to a TV that actually runs LG webOS.

## Delivery approach

1. Keep the signage player as HTML/CSS/JavaScript and serve it from the local LAN server.
2. Validate it first in the LG webOS TV Simulator and then on the physical target TV.
3. Package a dedicated webOS TV web app using the LG webOS TV SDK/CLI when a launcher-installed application is required.
4. The packaged app must open the assigned local player URL and retain a device/screen identity without exposing administrator credentials.
5. Keep the cloud dashboard and LAN API independent of webOS-specific UI code.

The browser URL mode is useful for initial compatibility checks. A dedicated launcher app is a separate packaging and device-installation deliverable; it must not be represented as complete until an installable package has been built and tested on the TV.

## Mandatory orientation for every screen

Every registered screen must have an explicit orientation setting. The screen-creation form must require the owner to choose exactly one:

- **Landscape (16:9)**
- **Portrait (9:16)**

There is no implicit default and the API rejects missing or invalid orientation values. The selected orientation is stored with the screen, shown in the screen list, included in the player feed and applied by the player. If the TV browser viewport does not match the configured orientation, the player rotates and sizes its playback stage to match the configured output. This setting is per screen, not a single global business setting. Changing orientation later must be an explicit screen configuration update and must not interrupt the currently playing item; apply it at a safe transition boundary.

## Player requirements

- Full-screen landscape (16:9) or portrait (9:16) layout, selected as a mandatory per-screen setting.
- Remote-control friendly startup and recovery.
- No dependence on mouse hover.
- No Android APK or webOS OSE package assumptions.
- HTML5 image and video playback using formats verified on the target TV.
- Muted autoplay for signage video, subject to device policy and physical validation.
- HTTP range requests for video seeking/streaming.
- Local LAN playback without a cloud round-trip.
- Reconnect to the same local server after temporary Wi-Fi loss.
- Continue the active item while polling for updates.
- Preload and validate the replacement media before changing the visible item.
- Switch content at an item boundary; never clear the active frame while downloading.
- Retain the last valid content if the new revision fails.
- Use revision polling as a fallback when push notifications are unavailable.

## Zero-interruption publishing contract

A dashboard publish creates a new immutable screen/playlist revision. The player receives the revision notification, downloads missing assets in the background, validates them, and marks the revision ready. It activates the new revision at a safe transition point. The old revision remains active until the new revision is ready.

A normal content publish must not reload the page, restart the app, or show a blank frame. Hardware faults, power loss, browser termination and unsupported media codecs are outside a literal zero-downtime guarantee; the player must recover from them using the last-known-good revision.

## Device capability validation

Record per TV model and firmware:

- webOS version and firmware.
- Supported video containers and codecs.
- Supported image formats.
- Browser/Web App runtime version.
- Autoplay behaviour.
- Full-screen behaviour.
- Local HTTP/HTTPS and certificate behaviour.
- Remote-control key events.
- Memory limits and maximum stable playback duration.
- Whether the app can be configured to relaunch after TV power cycles.

Do not assume support for newer JavaScript APIs, Media Source Extensions, service workers, IndexedDB quotas, WebSockets or hardware-accelerated codecs without checking the target model.

## Acceptance tests

1. Install/launch the webOS player and register a screen.
2. Play image and video playlists for at least 24 hours.
3. Replace an image while another item is visible; no blank frame.
4. Replace a video while another item is visible; no page refresh.
5. Publish a different playlist; switch only after assets are ready.
6. Disconnect Wi-Fi; cached content continues.
7. Restore Wi-Fi; the player catches up to the latest revision.
8. Restart the LAN server; the TV reconnects and resumes.
9. Reboot the TV; verify the supported relaunch workflow.
10. Test every approved codec on the exact TV model.\n11. Confirm every screen requires landscape or portrait selection; verify both orientations on the physical TV.\n12. Verify a viewport/orientation mismatch is corrected without blanking or restarting playback.

## Current implementation status

The LAN player is a generic HTML5 browser player and now uses a prepare-before-switch flow for content changes. This is not yet a certified LG webOS application package. LG webOS SDK packaging, physical TV installation, model/firmware compatibility tests and 24-hour soak tests remain outstanding.
