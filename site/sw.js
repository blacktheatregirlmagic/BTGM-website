// BTGM app service worker.
// It exists so Chrome, Edge and Samsung Internet offer "Install the BTGM app".
// It caches nothing: every page and posting always comes fresh from the site.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function () {});
