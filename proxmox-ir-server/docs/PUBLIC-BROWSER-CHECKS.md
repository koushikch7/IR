# Integrated `/home` and `/privacy` checks (CT108 preview)

**Browser result: not tested at any width.** No installed Chromium, Firefox or WebKitGTK MiniBrowser, or cached Debian browser package, was found in CT108. No engine was downloaded or installed. Overflow, wrapping, navigation target sizes and logo rendering remain unverified at phone, tablet and desktop widths.

**Offline check that passed:** Called the preview’s `public_page` for both routes with default public settings, without starting the app service. Each produced a 200 HTML response with an H1 and only its own navigation link marked current. Both linked `public.css` followed by `responsive.css`. Every linked stylesheet, icon and image resolved through the preview asset map to a nonempty file, including `logo.svg`. The privacy page contains the footer link’s `contact` target. This checks generated markup and local files, not HTTP delivery or browser layout.

`RESPONSIVE-TESTS.md` records 48 passing Chromium fixture cases. Its public-navigation case used sample anchors; those results do not cover these integrated pages. The earlier Firefox attempt returned no matrix.

## Final integrated Chromium run (supersedes the earlier markup-only result)
Chromium headless shell 156.0.8078.159 ran the actual preview application and full scripts using a temporary mock database, private network namespace, non-root UID and resource limits. At 320, 375, 768, 1024, 1440 and 1920 CSS px: `/home`, `/privacy`, `/about` and authenticated `/` with each of the three application tabs selected. **36/36 cases passed** (viewport width, no page-wide horizontal overflow, visible images loaded, stylesheets loaded, selected tab visible). These checks are not a design review or exhaustive interaction test. The separate Chromium fixture matrix in RESPONSIVE-TESTS.md covers tables, long labels, native dialog and grid scrolling.

Firefox ESR 153.9.0 started its headless BiDi listener but did not return completed viewport results under the isolated test limits. Do not count it as passing. WebKit/Safari, physical touch devices, screen readers, browser extensions, native packaged desktop apps and Google certification were not tested. QuickJS unit checks covered fallback prompt confirmation and local image decoding when showModal or createImageBitmap is unavailable. No real IR or Google account was used.
