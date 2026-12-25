# Deployment history · 25 December 2026

- **Prototype → private controller:** separated the simulator from the Python service; integrated pinned `OcrustarDevice` instead of incompatible driver class names. Verified D552 handshake. Added authenticated UI, persisted settings and optional Gemini layout suggestions, Google OAuth configuration, and learned-only scenes.
- **Learning and preservation:** added grid layout drafts, custom labels, per-button voice eligibility, bulk learning and repair queues. Verified snapshot backups and introduced browser-independent remote listings. Exported original data separately from mobile-ready Flipper/LIRC/IRPLUS files.
- **Hardware and session fixes:** replaced a stale numbered USB bind with serial-specific hotplug passthrough. Removed inode timestamp from device identity to stop false restarts. Made sessions survive legitimate reconnects. Password changes invalidate older sessions.
- **Capture fixes:** zero-length pulses no longer replace good captures. Invalid controls are marked for repair, and a full relearn requires confirmation. No IR transmissions were used to validate the editor release.
- **Editor release:** redesigned navigation and layout canvas with a local vector illustration, high-contrast controls, drag/swap, tap-to-move and numeric positioning. Added device rename, device and button deletion, and placement/removal that preserves signals. Prevented deleted default devices from reappearing on restart. Lowered the Google OAuth client-secret minimum to eight on both form and API; long generated secrets remain recommended.

See USER-GUIDE.md for everyday operation and OPERATIONS.md for storage, recovery, known limitations, verification and the enhancement backlog.
