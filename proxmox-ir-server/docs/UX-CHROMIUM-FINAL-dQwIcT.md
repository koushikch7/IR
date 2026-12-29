# CT108 offline Chromium verification

Staged candidate only. PrivateNetwork=yes, User=nobody, MemoryMax=245M, CPUQuota=60%. Isolated loopback, temporary DB and credentials, mock IR.
CDP sampled animation frames with cache disabled and logo response delayed 650 ms. ROW shows requested viewport and [innerWidth, root scrollWidth]; RGB order: body, masthead, selected surface. moved and earlyColorMismatch compare pre-load samples against settled geometry and colors.
AXE: axe-core 4.10.3 at 768 CSS px; WCAG 2.0/2.1/2.2 A and AA tags. Incomplete results require manual review. NET is the socket interface list; BROWSER lists sysfs entries, not available network interfaces.
```text
BROWSER HeadlessChrome/156.0.8078.159 interfaces ['eth0', 'bonding_masters', 'lo']
INITIAL ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']
FIRST FOCUS ['shell-skip', 0, 'solid']
SKIP TARGET ['#main', 'main']
SWITCH FOCUS ['siteTheme', True, 'solid']
SPACE ['dark', 'true']
ROW guest /home 320 intro dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin', 'Open controller', 'How setup works']
ROW guest /privacy 320 policy dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin']
ROW guest / 320 auth-card dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark mode', 'About & guide', 'Accessibility', 'siteTheme', 'submit-btn']
ROW guest /home 375 intro dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin', 'Open controller', 'How setup works']
ROW guest /privacy 375 policy dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin']
ROW guest / 375 auth-card dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark mode', 'About & guide', 'Accessibility', 'siteTheme', 'submit-btn']
ROW guest /home 768 intro dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin', 'Open controller', 'How setup works']
LIGHT intro ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']]
ROW guest /privacy 768 policy dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin']
LIGHT policy ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']]
ROW guest / 768 auth-card dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark mode', 'About & guide', 'Accessibility', 'siteTheme', 'submit-btn']
LIGHT auth-card ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']]
ROW guest /home 1440 intro dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 41 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin', 'Open controller', 'How setup works']
ROW guest /privacy 1440 policy dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeSign in', 'About & guide', 'Accessibility', 'siteTheme', 'siteLogin']
ROW guest / 1440 auth-card dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark mode', 'About & guide', 'Accessibility', 'siteTheme', 'submit-btn']
LOGIN 200
ROW owner /home 320 intro dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 38 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout', 'Open controller', 'How setup works']
ROW owner /privacy 320 policy dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
ROW owner / 320 handset dark [320, 305] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgba(0, 0, 0, 0)'] preFrames 32 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
ROW owner /home 375 intro dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout', 'Open controller', 'How setup works']
ROW owner /privacy 375 policy dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 41 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
ROW owner / 375 handset dark [375, 360] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgba(0, 0, 0, 0)'] preFrames 35 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
ROW owner /home 768 intro dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout', 'Open controller', 'How setup works']
LIGHT intro ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']]
ROW owner /privacy 768 policy dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 40 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
LIGHT policy ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgb(255, 255, 255)']]
ROW owner / 768 handset dark [768, 753] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgba(0, 0, 0, 0)'] preFrames 35 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
LIGHT handset ['light', ['rgb(244, 247, 246)', 'rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)']]
ROW owner /home 1440 intro dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 40 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout', 'Open controller', 'How setup works']
ROW owner /privacy 1440 policy dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgb(18, 35, 43)'] preFrames 39 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
ROW owner / 1440 handset dark [1440, 1425] ['rgb(11, 22, 27)', 'rgb(18, 35, 43)', 'rgba(0, 0, 0, 0)'] preFrames 34 moved [] earlyColorMismatch set() controls ['About & guideAccessibilityDark modeadminSign out', 'About & guide', 'Accessibility', 'siteTheme', 'siteIdentity', 'siteLogout']
LOGOUT True
AFTER LOGOUT guest
BROWSER HeadlessChrome/156.0.8078.159 interfaces ['eth0', 'bonding_masters', 'lo']
NET [(1, 'lo')] UID 65534
AXE Home light {'violations': [], 'incomplete': ['color-contrast']}
AXE Home dark {'violations': [], 'incomplete': ['color-contrast']}
AXE Privacy light {'violations': [], 'incomplete': []}
AXE Privacy dark {'violations': [], 'incomplete': []}
AXE Login light {'violations': [], 'incomplete': []}
AXE Login dark {'violations': [], 'incomplete': []}
LOGIN 200
SURFACES light [['', 'rgb(205, 221, 217)', 'none'], ['device-inspector', 'rgb(237, 242, 240)', 'none'], ['manager-only', 'rgb(227, 229, 230)', 'none'], ['handset', 'rgba(0, 0, 0, 0)', 'linear-gradient(155deg, rgb(53, 71, 84), rgb(23, 38, 47) 70%)']]
AXE Controller light {'violations': [], 'incomplete': ['color-contrast']}
SURFACES dark [['', 'rgb(69, 99, 96)', 'none'], ['device-inspector', 'rgb(24, 46, 56)', 'none'], ['manager-only', 'rgb(71, 84, 90)', 'none'], ['handset', 'rgba(0, 0, 0, 0)', 'linear-gradient(155deg, rgb(53, 71, 84), rgb(23, 38, 47) 70%)']]
AXE Controller dark {'violations': [], 'incomplete': ['color-contrast']}
```
