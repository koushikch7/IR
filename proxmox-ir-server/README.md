# IR Console · Python controller

This directory is the working service. The React/Express app at the repository root is the separate design studio/simulator, not the USB runtime.

- [Everyday guide](docs/USER-GUIDE.md): design a remote, learn the buttons, replay, export and use voice.
- [Technical operations](docs/OPERATIONS.md): architecture, data protection, service checks, limitations and roadmap.
- [Changelog](docs/CHANGELOG.md): prototype, hardware integration, capture fixes and editor release.

## Run without hardware
Install `requirements.txt` in a Python 3.11+ virtual environment. Use a fresh private data directory outside the repository. Set `IR_ADAPTER=mock`, `DB_PATH` to a database inside that directory, and `ADMIN_PASSWORD` and `JWT_SECRET` to independently generated secrets. Run `uvicorn app.main:app --host 127.0.0.1 --port 8080` from this directory. The tests use throwaway DBs and never send real IR.

## Hardware deployment
Use an unprivileged guest, Linux libusb and a restricted mapping for the one IR dongle. The current real adapter targets ELKSMART 045c:0131 and matches the serial in `config/usb_pids.yaml`. Upstream driver source is pinned to `deadboy18/Ocrustar-USB-IR` commit `97016e976c39a202b20aeac3e1a4bba22cce4bec`; see `app/adapters/LICENSE-ocrustar.txt`. Do not bind an entire USB bus into a guest. The included compose and host setup script were prototype examples, **not** the validated CT108 installation; do not apply them to the running server. See Operations for its topology.

Use HTTPS for browser sign-in, restrict the dashboard, and expose only the account-linking/fulfillment routes needed by Google. On a new deployment replace example secrets before starting it. Configure Gemini and Google Home separately in the UI. Do not copy `/var/lib/ircontrol` or a live `.env` into a checkout. The published source does not include personal remotes, passwords, tokens or API keys.
