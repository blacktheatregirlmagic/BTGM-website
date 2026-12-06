// BTGM app service worker.
// It exists so Chrome, Edge and Samsung Internet offer "Install the BTGM app", and for alerts.
// It caches nothing: every page and posting always comes fresh from the site.
// Alerts arrive with no message inside; the app asks the site what's new, so member posts never
// pass through the phone companies' push services.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function () {});

self.addEventListener("push", function (e) {
  e.waitUntil(
    fetch("/api/community/alerts?latest=1", { credentials: "include" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (d) {
        var a = d && d.alert;
        return self.registration.showNotification("BTGM", {
          body: a ? a.text : "There's something new for you in BTGM.",
          icon: "/assets/app/icon-192.png",
          badge: "/assets/app/icon-192.png",
          tag: "btgm-" + (a ? a.url : "new"),
          data: { url: (a && a.url) || "/members/home#feed" },
        });
      })
  );
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || "/members/home#feed", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf("/members/home") > -1 && "focus" in list[i]) { list[i].navigate(url); return list[i].focus(); }
      }
      return self.clients.openWindow(url);
    })
  );
});
