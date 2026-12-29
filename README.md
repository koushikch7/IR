# IR Console
Learn buttons from physical remotes, arrange their controls, and use eligible infrared commands from Google Home. The USB service and optional web simulator are distinct applications.

| Start here | Purpose |
|---|---|
| [Controller README](proxmox-ir-server/README.md) | Run the Python service, choose mock or real IR, and understand deployment boundaries |
| [User guide](proxmox-ir-server/docs/USER-GUIDE.md) | Learn, repair, arrange, export and voice-control remotes; troubleshoot missing Google Home devices |
| [Operations guide](proxmox-ir-server/docs/OPERATIONS.md) | Architecture, authentication, storage, backup and recovery, verification and limitations |
| [Changelog](proxmox-ir-server/docs/CHANGELOG.md) | Release and compatibility history |

The React/Express project at the repository root is the design studio/simulator. For the working USB controller, use [`proxmox-ir-server/`](proxmox-ir-server/). Credentials, production databases and personal learned signals are not included.

## Site and access management
The controller includes public Home, Privacy and Accessibility pages; authenticated handset and management views; optional AI-assisted setup; and group-scoped sharing. See the [account and device-sharing guide](proxmox-ir-server/docs/ACCESS-CONTROL.md), [public site and certification checklist](proxmox-ir-server/docs/PUBLIC-SITE.md) and [responsive test scope](proxmox-ir-server/docs/RESPONSIVE-TESTS.md). The proxy access list is configured separately from the application's own login.
