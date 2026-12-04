# Eternal Nikah

Mama & Mami — Nikah completed Friday, 4 December 2026, 6:18:50 PM (Asia/Dhaka).

## Publish on GitHub Pages
1. Upload every file to the root of a repository.
2. Settings → Pages → Deploy from a branch → `main` / root.
3. Open the published `https://` address. Opening `index.html` straight from disk or a phone's file manager can stop YouTube from playing and disables offline mode.

## Check after publishing
- The video plays (autoplay is muted and may be blocked by the browser).
- The map shows the right spot and the navigation button opens Google Maps.

## How time is calculated
- Everything is recalculated from `startISO` in `config.js`. Nothing is incremented.
- It uses the device clock. When online, the page compares it with the web server's time and warns if it is more than 2 minutes off.
- Nothing runs while a device is off or the browser is closed; the page catches up when opened.
- Microseconds and nanoseconds are simulated digits.
- Calendar months: if a month has no matching day, its last day is used.

## Offline
After one visit over https, the page and timer reload offline (`sw.js`). YouTube and Google Maps need internet.

## Privacy
A GitHub Pages site can be opened by anyone with the link. This page shows exact GPS coordinates and the video.

## Location
Only the coordinates are shown. No place name or address is looked up.
