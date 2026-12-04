/* Offline reload support. Network first, so edits to config.js appear as soon as you are online. */
var CACHE = "eternal-nikah-v3";
var FILES = ["./", "index.html", "style.css", "script.js", "config.js", "ornament.svg", "pattern.svg", "favicon.svg",
  "font-amiri.woff2", "font-bangla-400.woff2", "font-bangla-600.woff2", "font-cinzel.woff2", "font-cormorant-500.woff2", "font-cormorant-700.woff2"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(function (res) {
      if (res.ok) {
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(e.request, copy); }));
      }
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || Response.error(); });
    })
  );
});
