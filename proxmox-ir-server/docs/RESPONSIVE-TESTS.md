# Responsive stylesheet: pre-integration test results (CT108)

**Chromium headless shell 156.0.8078.159: 48/48 fixture cases passed.** Each row below ran at 320, 375, 768, 1024, 1440 and 1920 CSS px. Each case checked document width. The fixture loaded the preview HTML and its styles, with `responsive.css` last, removed app scripts, and used synthetic content. These are layout checks, not live route or interaction tests.

| Fixture | Additional checks or setup |
| --- | --- |
| Automatic handset | Long unbroken name and key label; key at least 44 × 44 CSS px and label fits |
| Saved handset | Explicit eighth-column key; target size and label fit; wide layout scrolls locally |
| Manage remotes | Open disclosures, synthetic editor row and eight-column layout; grid scrolls locally at phone widths |
| Settings | Open disclosures and unbroken endpoint; discovery table scrolls locally at phone widths |
| Handbook | Existing handbook content and table |
| Login | Existing login markup, no credentials entered |
| Dialog | Native showModal(), long message, 320 px viewport height; dialog rectangle fits |
| Public navigation | Sample `.site-tabs` anchors, one `aria-current="page"`; each target at least 44 px high and within viewport |

**Firefox ESR 153.9.0:** attempted in a separate network namespace. It requested the loopback fixture but returned no matrix. Sandbox/user-namespace and software framebuffer errors appeared; cause not established. Do not count as a pass. Safari/WebKit, Edge, physical devices, zoom/text scaling, screen readers, touch/keyboard workflows, dark/forced-color and reduced-motion appearance were not tested. Final integrated `/home` and `/privacy`, authenticated flows and hardware actions were not tested.

Tools ran temporarily in CT108 under a 220 MiB memory cap and 50% of one CPU, without external browser connectivity. No app service or database was used. Temporary browser packages, profiles and fixtures were removed. No global packages installed.
