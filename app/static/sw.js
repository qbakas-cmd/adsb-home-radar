const version="adsb-console-0.10.0-beta1-audit";
const shell=["/","/manifest.webmanifest","/static/radar-icon.svg","/static/console.css",
    "/static/console.js","/static/ui.js","/static/plots.js","/static/screens.js","/static/audio-alerts.js",
    "/static/visual.css","/static/airframes.js","/static/visual-views.js","/static/history-map.js",
    "/static/experience.css","/static/collector-views.js","/static/presentation.js",
    "/static/command.css","/static/command-center.js","/static/command-geography.js",
    "/static/command-map.js","/static/beskidy-masthead.jpg","/static/beskidy-winter.jpg",
    "/static/intelligence-views.js","/static/flight-route.js","/static/screensaver.css","/static/screensaver.js","/static/i18n.js","/static/saver-locales.js","/static/ui-locales.js",
    "/static/ranking-flags.svg","/static/country-flag.js","/static/flight-telemetry.js","/static/flight-telemetry.css",
    "/static/night.css","/static/type-manufacturers.js","/static/setup.css","/static/setup-wizard.js","/static/setup-copy.js","/static/units.js","/static/ikar.css","/static/daylight.css","/static/radar-motion.js","/static/airline-lot.svg","/static/airline-ryr.svg","/static/airline-ezy.svg"];
self.addEventListener("install",event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(shell))));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
    for(const key of await caches.keys()){
        if(key!==version&&(key.startsWith("adsb-console-")||key.startsWith("adsb-shell-")))await caches.delete(key);
    }
    await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
    const url=new URL(event.request.url);
    if(event.request.method!=="GET"||url.origin!==self.location.origin||!shell.includes(url.pathname))return;
    event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname)));
});
