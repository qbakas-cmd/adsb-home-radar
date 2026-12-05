/* Cache the interface only. Receiver data, audio and photos stay on the network. */
const version = "adsb-shell-0.9.0-beta";
const shell = ["/", "/manifest.webmanifest", "/static/radar-icon.svg",
    "/static/frame.css", "/static/beta.css", "/static/receiver.js", "/static/radar.js",
    "/static/history-settings.js", "/static/alerts-collection.js",
    "/static/planespotter.js", "/static/observation.js", "/static/kiosk.js", "/static/beta.js"];
self.addEventListener("install", event => event.waitUntil(caches.open(version).then(cache => cache.addAll(shell))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => key.startsWith("adsb-shell-") && key !== version).map(key => caches.delete(key))))));
self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    if (event.request.method !== "GET" || url.origin !== self.location.origin || !shell.includes(url.pathname)) return;
    event.respondWith(fetch(event.request).catch(() => caches.match(url.pathname)));
});
