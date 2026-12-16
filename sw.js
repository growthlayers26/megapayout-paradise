// Mega Payout Paradise: service worker for the home-screen app.
// Pages: always try the network first (so players see the latest offers), fall back
// to the last copy if they're offline. Site images/icons: serve the saved copy and
// refresh it in the background. Chat, sign-in, payments and other sites are never touched.
var CACHE = "mpp-v40";
var PRECACHE = [
  "/",
  "/privacy.html",
  "/manifest.webmanifest",
  "/assets/logo.png",
  "/assets/hero.jpg",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PRECACHE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  var url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(url.href, { cache: "no-store", credentials: "same-origin" }).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(url.pathname === "/" ? "/" : req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) { return hit || caches.match("/"); });
      })
    );
    return;
  }

  if (url.pathname.indexOf("/assets/") === 0) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        var fresh = fetch(req).then(function (res) {
          if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
          return res;
        }).catch(function () { return hit; });
        return hit || fresh;
      })
    );
  }
});

// Phone notifications from our chat server: an agent's reply, a deposit that's in (tap: the chat), an offer (tap: the site).
self.addEventListener("push", function (event) {
  var d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.title || "Mega Payout Paradise", {
    body: d.body || "You have a new message.",
    icon: "/assets/icons/icon-192.png",
    badge: "/assets/icons/badge-96.png",
    tag: d.tag === "offer" ? "offer" : "chat",   // a new offer replaces an old one, not a chat message
    renotify: true,
    data: { url: d.url || "/?chat=1" }
  }));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url;
  try { url = new URL((event.notification.data && event.notification.data.url) || "/?chat=1", self.location.origin); } catch (e) { url = null; }
  if (!url || url.origin !== self.location.origin) url = new URL("/?chat=1", self.location.origin);
  var chat = url.searchParams.get("chat") === "1";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    var open = list.filter(function (c) { return new URL(c.url).origin === self.location.origin; });
    var home = open.filter(function (c) { return new URL(c.url).pathname === "/"; })[0];
    if (home) {   // the site is already open: bring it up and open the chat there
      if (chat) home.postMessage({ type: "open-chat" });
      return home.focus();
    }
    if (open[0] && open[0].navigate) return open[0].navigate(url.href).then(function (c) { return c && c.focus(); });
    return self.clients.openWindow(url.href);
  }));
});
