// ====== USTAWIENIA ======
// Public demo position; personal settings stay in this browser.
var SETTINGS_KEY="adsbHomeRadarSettingsV1", USER_CONFIG={};
try { USER_CONFIG=JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")||{}; } catch(e){}
function settingNumber(key,fallback,min,max){var v=USER_CONFIG[key];return typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max?v:fallback;}
var HOME_LAT = settingNumber("homeLat",50.2649,-90,90);
var HOME_LON = settingNumber("homeLon",19.0238,-180,180);
var HOME_ALT_M = settingNumber("homeAltM",250,-500,9000);     // wysokość Twojego miejsca n.p.m. w metrach (do kąta nad horyzontem)
var RADIUS_KM = 20;
var ALERT_RANGES = [5,10,15,20,30,50,75,100,150,200];
try { var savedAlert = Number(localStorage.getItem("adsbAlertRange")); if (ALERT_RANGES.indexOf(savedAlert)>=0) RADIUS_KM=savedAlert; } catch(e) {}       // promień alertu
var DEBUG = false;        // pasek diagnostyczny na dole karty (zdjęcia); po naprawie ustaw false
var CHIME = true;         // sygnał dźwiękowy przy nowym samolocie w zasięgu
var CHIME_VOLUME = settingNumber("chimeVolume",0.35,0,1);  // głośność sygnału (0.05 - 1)
var RADAR_UP_DEG = settingNumber("radarUpDeg",0,0,359);     // co jest u góry radaru: 0 = północ (np. 273 = zachód, jeśli chcesz widzieć radar jak przez okno)
var NIGHT_FROM = 20;          // tryb nocny od tej godziny (0-23)
var NIGHT_TO = 6;             // ... do tej godziny
var NIGHT_DIM = 0.45;         // jasność obrazu w nocy (0.2 - 1)
var NIGHT_CHIME_VOLUME = 0.1; // głośność sygnału w nocy (0 = cisza)
var REALERT_MS = 300000;  // po ilu ms od zniknięcia ten sam samolot może zapiszczeć ponownie
var POLL_MS = 5000;       // jak często pytać tar1090
var HOLD_MS = 30000;      // ile trzymać kartę po odlocie samolotu
var RETRY_MS = 60000;     // po ilu ms ponowić nieudane zapytanie o trasę
var AUTO_OPEN_ALERT = false; // true = automatyczna karta samolotu w promieniu alertu
var BIGRADAR_KM = 100;    // domyślny zasięg dużego radaru, km (do wyboru: 20, 50, 100, 200)
var DATA_URL = "/api/feed";

// Miejscowości na dużym radarze: [nazwa, szerokość, długość, ranga] (ranga 1 = duże miasto, 3 = mała miejscowość)
var TOWNS = [
  ["Katowice", 50.2649, 19.0238, 1], ["Ostrawa", 49.8209, 18.2625, 1], ["Bielsko-Biała", 49.8224, 19.0584, 1],
  ["Rybnik", 50.0971, 18.5463, 1], ["Gliwice", 50.2945, 18.6714, 1], ["Kraków", 50.0647, 19.9450, 1],
  ["Opole", 50.6751, 17.9213, 1], ["Częstochowa", 50.8118, 19.1203, 1], ["Brno", 49.1951, 16.6068, 1],
  ["Jastrzębie-Zdrój", 49.9576, 18.5954, 2], ["Cieszyn", 49.7494, 18.6325, 2], ["Żory", 50.0449, 18.6999, 2],
  ["Pszczyna", 49.9794, 18.9420, 2], ["Czechowice-Dziedzice", 49.9115, 19.0070, 2], ["Wodzisław Śl.", 50.0020, 18.4631, 2],
  ["Racibórz", 50.0914, 18.2190, 2], ["Frýdek-Místek", 49.6851, 18.3499, 2], ["Havířov", 49.7798, 18.4369, 2],
  ["Karviná", 49.8541, 18.5417, 2], ["Opava", 49.9387, 17.9026, 2], ["Třinec", 49.6775, 18.6708, 2],
  ["Žilina", 49.2231, 18.7394, 2], ["Olomouc", 49.5938, 17.2509, 2], ["Oświęcim", 50.0344, 19.2098, 2],
  ["Żywiec", 49.6853, 19.1931, 2], ["Tychy", 50.1218, 18.9993, 2], ["Nový Jičín", 49.5942, 18.0103, 2],
  ["Čadca", 49.4383, 18.7886, 2],
  ["Skoczów", 49.8000, 18.7833, 3], ["Ustroń", 49.7203, 18.8120, 3], ["Wisła", 49.6560, 18.8590, 3],
  ["Strumień", 49.9110, 18.8420, 3], ["Český Těšín", 49.7460, 18.6240, 3], ["Orlová", 49.8450, 18.4300, 3],
  ["Bohumín", 49.9040, 18.3570, 3], ["Frenštát p. R.", 49.5480, 18.2060, 3], ["Kęty", 49.8830, 19.2230, 3],
  ["Szczyrk", 49.7180, 19.0310, 3], ["Pawłowice", 49.9170, 18.7430, 3]
];
// Lotniska na dużym radarze: [kod IATA, szerokość, długość]
var AIRPORTS = [
  ["KTW", 50.4743, 19.0800], ["OSR", 49.6963, 18.1111], ["KRK", 50.0777, 19.7848],
  ["ILZ", 49.2315, 18.6135], ["BRQ", 49.1513, 16.6944], ["TAT", 49.0736, 20.2411]
];
// ========================

var cache = {};
var imgState = "-";
var alerted = {};
var audioCtx = null;

function getCtx() {
  if (!audioCtx) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  return audioCtx;
}
function note(freq, start, dur, vol) {
  var c = getCtx();
  var o = c.createOscillator(), g = c.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}
// dwutonowy sygnał "ding-dong" jak przy zapalaniu się znaku zapięcia pasów
function quietHours(){var h=new Date().getHours();return h>=19||h<6;}
function chime() {
  if (quietHours() || !CHIME) return;
  var vol = isNight() ? NIGHT_CHIME_VOLUME : CHIME_VOLUME;
  if (vol <= 0) return;
  var c = getCtx();
  if (!c) return;
  if (c.state === "suspended") c.resume();
  var t = c.currentTime + 0.05;
  note(880, t, 0.9, vol);
  note(1174.7, t + 0.45, 1.3, vol);
}
document.addEventListener("pointerdown", function () {
  var c = getCtx();
  if (c && c.state === "suspended") c.resume();
});
var lastShown = 0;

// Tryb nocny: przyciemnia cały obraz i ścisza sygnał. Do testów: adres z ?night=1 (wymusza noc) lub ?night=0 (wymusza dzień)
function isNight() {
  var q = location.search;
  if (q.indexOf("night=1") >= 0) return true;
  if (q.indexOf("night=0") >= 0) return false;
  var h = new Date().getHours();
  return NIGHT_FROM > NIGHT_TO ? (h >= NIGHT_FROM || h < NIGHT_TO) : (h >= NIGHT_FROM && h < NIGHT_TO);
}
var nightNow = null;
function applyNight() { if(typeof themeNames!=="undefined"&&themeNames)themeApply();
  var n = isNight();
  document.body.classList.toggle("mobileNight",n);
  if (n === nightNow) return;
  nightNow = n;
  document.body.style.filter = n ? "brightness(" + NIGHT_DIM + ")" : "none";
}
var selectedHex = null;   // samolot wybrany ręcznie z listy (null = najbliższy)
var dismissed = {};       // samoloty odrzucone przyciskiem "Mapa" (do czasu odlotu)
var lastInRange = [];
var lastAll = [];

// ikony: Material Icons (Apache 2.0)
var ICONS = {
  climb: "M2.5 19h19v2h-19zm19.57-9.36c-.21-.8-1.04-1.28-1.84-1.06L14.92 10l-6.9-6.43-1.93.51 4.14 7.17-4.97 1.33-1.97-1.54-1.45.39 1.82 3.16.77 1.33 1.6-.43 5.31-1.42 4.35-1.16L21 11.49c.81-.23 1.28-1.05 1.07-1.85z",
  desc: "M2.5 19h19v2h-19zm7.18-5.73l4.35 1.16 5.31 1.42c.8.21 1.62-.26 1.84-1.06.21-.8-.26-1.62-1.06-1.84l-5.31-1.42-2.76-9.02L10.12 2v8.28L5.15 8.95l-.93-2.32-1.45-.39v5.17l1.6.43 5.31 1.43z",
  level: "M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
};
var ICON_COLORS = { climb: "#6fe08c", desc: "#ffb04d", level: "#9ec5e8" };

function makeIcon(kind) {
  var ns = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  var path = document.createElementNS(ns, "path");
  path.setAttribute("d", ICONS[kind]);
  path.setAttribute("fill", ICON_COLORS[kind]);
  if (kind === "level") path.setAttribute("transform", "rotate(90 12 12)");
  svg.appendChild(path);
  return svg;
}

// wznoszenie / zniżanie / lot poziomy na podstawie tempa zmiany wysokości (stopy na minutę)
function phaseOf(ac) {
  if (ac.alt_baro === "ground") return { kind: "ground", text: "na ziemi" };
  var r = ac.baro_rate !== undefined ? ac.baro_rate : ac.geom_rate;
  if (r === undefined) return null;
  var ms = Math.abs(r) * 0.00508;
  var txt = ms.toFixed(1).replace(".", ",") + " m/s";
  if (r > 300) return { kind: "climb", text: "+" + txt };
  if (r < -300) return { kind: "desc", text: "\u2212" + txt };
  return { kind: "level", text: "poziomo" };
}

// Najbliższe zbliżenie do Twojego domu przy założeniu lotu po prostej z obecną prędkością i kursem
function cpaOf(ac) {
  if (!ac.gs || ac.track === undefined) return null;
  var kx = 111.2 * Math.cos(HOME_LAT * Math.PI / 180), ky = 111.2;
  var px = (ac.lon - HOME_LON) * kx, py = (ac.lat - HOME_LAT) * ky;
  var v = ac.gs * 1.852, a = ac.track * Math.PI / 180;
  var vx = v * Math.sin(a), vy = v * Math.cos(a), vv = vx * vx + vy * vy;
  if (vv < 1) return null;
  var t = -(px * vx + py * vy) / vv;
  if (t <= 0) return { away: true };
  var cx = px + vx * t, cy = py + vy * t;
  return { min: t * 60, dist: Math.sqrt(cx * cx + cy * cy), cx: cx, cy: cy };
}
function cpaText(c) {
  if (!c) return "-";
  if (c.away) return "oddala się";
  var d = (Math.round(c.dist * 10) / 10).toString().replace(".", ",") + " km";
  return (c.min < 0.5 ? "właśnie teraz, " : "za " + Math.max(1, Math.round(c.min)) + " min, ") + d;
}

// Gdzie patrzeć na niebie: kierunek świata i kąt nad horyzontem
var COMPASS = ["północ", "północny wschód", "wschód", "południowy wschód", "południe", "południowy zachód", "zachód", "północny zachód"];
function lookAt(ac, dKm) {
  var az = bearing(HOME_LAT, HOME_LON, ac.lat, ac.lon);
  var h = typeof ac.alt_geom === "number" ? ac.alt_geom : (typeof ac.alt_baro === "number" ? ac.alt_baro : null);
  var el = h === null ? null : Math.atan2(h * 0.3048 - HOME_ALT_M, dKm * 1000) * 180 / Math.PI;
  return { az: az, name: COMPASS[Math.round(az / 45) % 8], el: el };
}
function makeArrow(az) {
  var ns = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  var path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M12 2l7 19-7-4-7 4z");
  path.setAttribute("fill", "#ffd24d");
  path.setAttribute("transform", "rotate(" + Math.round(az) + " 12 12)");
  svg.appendChild(path);
  return svg;
}

// ---- Statystyki dnia (zapisywane w przeglądarce, zerują się o północy) ----
var STATS_KEY = "adsbFrameStats";
function pad2(n) { return (n < 10 ? "0" : "") + n; }
function dayKey() { var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
function freshStats() { return { day: dayKey(), seen: {}, n: 0, top: { alt: [], low: [], spd: [], slow: [], dist: [] }, last: [] }; }
function loadStats() {
  try {
    var st = JSON.parse(localStorage.getItem(STATS_KEY));
    if (st && st.day === dayKey() && st.seen) {
      if (!st.top) {   // przejście ze starego formatu (pojedyncze rekordy)
        st.top = { alt: [], spd: [], dist: [] };
        if (st.maxAlt) st.top.alt.push({ hex: "old1", cs: st.maxAlt.cs, v: st.maxAlt.v });
        if (st.maxSpd) st.top.spd.push({ hex: "old2", cs: st.maxSpd.cs, v: st.maxSpd.v });
        if (st.minDist) st.top.dist.push({ hex: "old3", cs: st.minDist.cs, v: st.minDist.v });
      }
      ["alt", "low", "spd", "slow", "dist"].forEach(function (k) { st.top[k] = st.top[k] || []; });
      return st;
    }
  } catch (e) {}
  return freshStats();
}
var stats = loadStats();
function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {} }

function routeIfCached(ac) {
  var info = cache[ac.hex + "|" + (ac.flight || "").trim()];
  return info ? pickRoute(ac, info) : null;
}

// Ranking top 3: każdy samolot raz, z najlepszą wartością (lower = mniejsza jest lepsza)
function pushTop(list, hex, cs, v, lower) {
  var found = null, i;
  for (i = 0; i < list.length; i++) if (list[i].hex === hex) found = list[i];
  var better = function (a, b) { return lower ? a < b : a > b; };
  if (found) {
    if (!better(v, found.v)) return false;
    found.v = v; found.cs = cs;
  } else {
    if (list.length >= 3 && !better(v, list[list.length - 1].v)) return false;
    list.push({ hex: hex, cs: cs, v: v });
  }
  list.sort(function (a, b) { return lower ? a.v - b.v : b.v - a.v; });
  if (list.length > 3) list.length = 3;
  return true;
}

function updateStats(inRange, now) {
  if (stats.day !== dayKey()) { archiveDay(); stats = freshStats(); }
  var changed = false;
  inRange.forEach(function (x) {
    var ac = x.ac, cs = (ac.flight || "").trim() || ac.hex.toUpperCase();
    if (!stats.seen[ac.hex]) {
      stats.seen[ac.hex] = 1;
      stats.n++;
      stats.last.unshift({ hex: ac.hex, cs: cs, t: now, type: ac.t || "", from: null, to: null });
      if (stats.last.length > 5) stats.last.length = 5;
      changed = true;
    }
    if (typeof ac.alt_baro === "number") {
      var altM = Math.round(ac.alt_baro * 0.3048);
      if (pushTop(stats.top.alt, ac.hex, cs, altM, false)) changed = true;
      if (altM > -150 && pushTop(stats.top.low, ac.hex, cs, Math.max(0, altM), true)) changed = true;
    }
    if (ac.gs && ac.gs * 1.852 < 1300) {
      var spdKmh = Math.round(ac.gs * 1.852);
      if (pushTop(stats.top.spd, ac.hex, cs, spdKmh, false)) changed = true;
      // najwolniej: pomijamy prawie nieruchome obiekty (np. pojazdy naziemne) i samoloty bez wysokości
      if (ac.gs >= 20 && typeof ac.alt_baro === "number" && pushTop(stats.top.slow, ac.hex, cs, spdKmh, true)) changed = true;
    }
    if (pushTop(stats.top.dist, ac.hex, cs, Math.round(x.d * 10) / 10, true)) changed = true;
    for (var i = 0; i < stats.last.length; i++) {
      var e = stats.last[i];
      if (e.hex === ac.hex && !e.from) {
        var r = routeIfCached(ac);
        if (r) { e.from = shortPlace(r.origin); e.to = shortPlace(r.destination); changed = true; }
      }
    }
  });
  if (changed) saveStats();
  recordHistory(inRange, now);
  $("sbn").textContent = stats.n;
  if ($("stats").style.display === "block") renderStats();
}

function fmtNum(n) { return Math.round(n).toLocaleString("pl-PL"); }

var MEDAL = ["#ffd24d", "#c9d3dc", "#d9915a"];
function renderRank(id, list, fmt) {
  var el = $(id);
  while (el.firstChild) el.removeChild(el.firstChild);
  if (!list.length) {
    var none = document.createElement("div");
    none.textContent = "-";
    el.appendChild(none);
    return;
  }
  list.forEach(function (e, i) {
    var row = document.createElement("div");
    var badge = document.createElement("i");
    badge.textContent = String(i + 1);
    badge.style.background = MEDAL[i];
    row.appendChild(badge);
    var cs = document.createElement("strong");
    cs.textContent = e.cs;
    row.appendChild(cs);
    var val = document.createElement("em");
    val.textContent = fmt(e.v);
    row.appendChild(val);
    el.appendChild(row);
  });
}

function renderStats() {
  var d = new Date();
  $("sdate").textContent = d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
  $("sn").textContent = stats.n;
  renderRank("rkAlt", stats.top.alt, function (v) { return fmtNum(v) + " m"; });
  renderRank("rkLow", stats.top.low, function (v) { return fmtNum(v) + " m"; });
  renderRank("rkSlow", stats.top.slow, function (v) { return fmtNum(v) + " km/h"; });
  renderRank("rkSpd", stats.top.spd, function (v) { return fmtNum(v) + " km/h"; });
  renderRank("rkDist", stats.top.dist, function (v) { return String(v).replace(".", ",") + " km"; });
  var el = $("slist");
  while (el.firstChild) el.removeChild(el.firstChild);
  stats.last.slice(0, 4).forEach(function (e) {
    var row = document.createElement("div");
    var t = new Date(e.t);
    var sp = document.createElement("span");
    sp.textContent = pad2(t.getHours()) + ":" + pad2(t.getMinutes()) + "  ";
    row.appendChild(sp);
    var b = document.createElement("b");
    b.textContent = e.cs;
    row.appendChild(b);
    var rest = [];
    if (e.from) rest.push(e.from + " \u2192 " + e.to);
    if (e.type) rest.push(e.type);
    row.appendChild(document.createTextNode("  " + rest.join(" \u00b7 ")));
    el.appendChild(row);
  });
}

$("statsbtn").onclick = function () { $("histPeriod").value="1"; $("history").style.display="block"; showHistory(); };
$("sclose").onclick = function () { $("stats").style.display = "none"; };

function altText(ac) {
  if (typeof ac.alt_baro === "number") return Math.round(ac.alt_baro * 0.3048) + " m";
  return ac.alt_baro === "ground" ? "ziemia" : "?";
}

function km(lat1, lon1, lat2, lon2) {
  var R = 6371, rad = Math.PI / 180;
  var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  var a = Math.sin(dLat/2)*Math.sin(dLat/2) +
          Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLon/2)*Math.sin(dLon/2);
  return 2 * R * Math.asin(Math.sqrt(a));
}
function $(id) { return document.getElementById(id); }

function lookup(ac) {
  var key = ac.hex + "|" + (ac.flight || "").trim();
  var old = cache[key];
  if (old && (old.route || old.vrs || old.plane || old.photo || Date.now() - old.t < RETRY_MS)) return old;
  var info = cache[key] = { route: null, plane: null, routeDone: false, vrs: null, vrsDone: false, t: Date.now(), dbg: [] };
  var cs = (ac.flight || "").trim();
  if (cs) {
    fetch("https://api.adsbdb.com/v0/callsign/" + encodeURIComponent(cs))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.response && j.response.flightroute) info.route = j.response.flightroute;
        info.routeDone = true;
      })
      .catch(function () { info.routeDone = true; });
  } else { info.routeDone = true; }
  info.vrsDone = true;

  // zdjęcie z Planespotters.net: najpierw po kodzie hex, potem po rejestracji
  function ps(url, label, next) {
    fetch(url)
      .then(function (r) { info.dbg.push(label + " HTTP " + r.status); return r.json(); })
      .then(function (j) {
        var ph = j.photos && j.photos[0];
        if (ph && ph.thumbnail_large && ph.thumbnail_large.src) {
          info.photo = { src: ph.thumbnail_large.src, link: ph.link,
                         credit: "Foto: " + (ph.photographer || "?") + " / Planespotters.net" };
          info.dbg.push(label + " jest zdjęcie");
        } else {
          info.dbg.push(label + " brak zdjęć");
          if (next) next();
        }
      })
      .catch(function (e) { info.dbg.push(label + " błąd: " + e); if (next) next(); });
  }
  ps("https://api.planespotters.net/pub/photos/hex/" + encodeURIComponent(ac.hex), "hex", function () {
    if (ac.r) ps("https://api.planespotters.net/pub/photos/reg/" + encodeURIComponent(ac.r), "reg");
  });
  return info;
}

function bearing(lat1, lon1, lat2, lon2) {
  var rad = Math.PI / 180;
  var y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  var x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) -
          Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// Sprawdza, czy trasa z bazy pasuje do pozycji i kierunku samolotu.
// Baza trasuje po numerze lotu, a numery się powtarzają, więc bywa błędna.
function routePlausible(ac, r) {
  var o = r && r.origin, d = r && r.destination;
  if (!o || !d || o.latitude == null || d.latitude == null || o.longitude == null || d.longitude == null) return true;
  var dOD = km(o.latitude, o.longitude, d.latitude, d.longitude);
  var dOP = km(o.latitude, o.longitude, ac.lat, ac.lon);
  var dPD = km(ac.lat, ac.lon, d.latitude, d.longitude);
  var detour = dOP + dPD - dOD;
  if (detour > Math.max(60, 0.15 * dOD)) return false;
  if (ac.track !== undefined && dPD > 30) {
    var b = bearing(ac.lat, ac.lon, d.latitude, d.longitude);
    var diff = Math.abs(((ac.track - b + 540) % 360) - 180);
    if (diff > 100) return false;
  }
  return true;
}

function pickRoute(ac, info) {
  if (info.route && routePlausible(ac, info.route)) { info.route.src = "adsbdb"; return info.route; }
  return null;
}

function shortPlace(p) {
  return (p && (p.iata_code || p.municipality || p.name)) || "?";
}

// ---- Mini radar ----
var trails = {};
function updateTrails(all) {
  var seen = {};
  all.forEach(function (x) {
    if (x.d > 260) return;
    seen[x.ac.hex] = true;
    var t = trails[x.ac.hex] || (trails[x.ac.hex] = []);
    var prev=t[t.length-1]; if(!prev||prev.lat!==x.ac.lat||prev.lon!==x.ac.lon)t.push({ b: bearing(HOME_LAT, HOME_LON, x.ac.lat, x.ac.lon), d: x.d, lat:x.ac.lat, lon:x.ac.lon });
    if (t.length > 30) t.shift();
  });
  Object.keys(trails).forEach(function (h) { if (!seen[h]) delete trails[h]; });
}
function radarXY(bear, dKm) {
  var r = Math.min(dKm / RADIUS_KM, 1) * 90, a = (bear - RADAR_UP_DEG) * Math.PI / 180;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}
function svgEl(tag, attrs) {
  var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (var k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
function svgText(txt, attrs) {
  var e = svgEl("text", attrs);
  e.textContent = txt;
  return e;
}
function renderRadar(inRange, featured) {
  var host = $("radar");
  while (host.firstChild) host.removeChild(host.firstChild);
  var svg = svgEl("svg", { viewBox: "-100 -100 200 200" });
  svg.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 90, fill: "#0f1f2c", stroke: "#3a5a78", "stroke-width": 1.5 }));
  [10, 20].forEach(function (km) {
    if (km >= RADIUS_KM) return;
    svg.appendChild(svgEl("circle", { cx: 0, cy: 0, r: km / RADIUS_KM * 90, fill: "none", stroke: "#2c4a66", "stroke-dasharray": "3 3" }));
    var l = radarXY(RADAR_UP_DEG + 135, km);
    svg.appendChild(svgText(String(km), { x: l.x, y: l.y + 3, "font-size": 9, fill: "#6b8299", "text-anchor": "middle" }));
  });
  var n = radarXY(0, RADIUS_KM), s2 = radarXY(180, RADIUS_KM), e2 = radarXY(90, RADIUS_KM), w2 = radarXY(270, RADIUS_KM);
  svg.appendChild(svgEl("line", { x1: n.x, y1: n.y, x2: s2.x, y2: s2.y, stroke: "#1d3246" }));
  svg.appendChild(svgEl("line", { x1: e2.x, y1: e2.y, x2: w2.x, y2: w2.y, stroke: "#1d3246" }));
  var nl = radarXY(0, RADIUS_KM * 1.07);
  svg.appendChild(svgText("N", { x: nl.x, y: nl.y + 3, "font-size": 10, fill: "#9ec5e8", "text-anchor": "middle" }));
  var rl = radarXY(RADAR_UP_DEG + 135, RADIUS_KM);
  svg.appendChild(svgText(RADIUS_KM + " km", { x: rl.x - 4, y: rl.y - 2, "font-size": 9, fill: "#6b8299", "text-anchor": "end" }));
  svg.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 3, fill: "#ffffff" }));

  var ordered = inRange.slice().sort(function (a, b) { return (a.ac.hex === featured.hex ? 1 : 0) - (b.ac.hex === featured.hex ? 1 : 0); });
  var labeled = 0;
  ordered.forEach(function (x) {
    var ac = x.ac, isF = ac.hex === featured.hex;
    var pos = radarXY(bearing(HOME_LAT, HOME_LON, ac.lat, ac.lon), x.d);
    var ph = phaseOf(ac);
    var col = isF ? "#ffd24d" : (ph && ICON_COLORS[ph.kind]) || "#9ec5e8";
    var t = trails[ac.hex];
    if (t && t.length > 1) {
      var pts = t.map(function (q) { var o = radarXY(q.b, q.d); return o.x.toFixed(1) + "," + o.y.toFixed(1); }).join(" ");
      svg.appendChild(svgEl("polyline", { points: pts, fill: "none", stroke: col, "stroke-opacity": 0.45, "stroke-width": isF ? 2 : 1.2 }));
    }
    if (isF) svg.appendChild(svgEl("line", { x1: 0, y1: 0, x2: pos.x, y2: pos.y, stroke: "#ffd24d", "stroke-opacity": 0.7, "stroke-dasharray": "3 2" }));
    var cp = isF ? cpaOf(ac) : null;
    if (cp && !cp.away) {
      var cq = radarXY(Math.atan2(cp.cx, cp.cy) * 180 / Math.PI, Math.sqrt(cp.cx * cp.cx + cp.cy * cp.cy));
      svg.appendChild(svgEl("line", { x1: pos.x.toFixed(1), y1: pos.y.toFixed(1), x2: cq.x.toFixed(1), y2: cq.y.toFixed(1), stroke: "#ffd24d", "stroke-opacity": 0.55, "stroke-dasharray": "2 3" }));
      svg.appendChild(svgEl("circle", { cx: cq.x.toFixed(1), cy: cq.y.toFixed(1), r: 3.5, fill: "none", stroke: "#ffd24d", "stroke-width": 1.5 }));
    }
    var k = isF ? 1.7 : 1.2;
    var hd = (ac.track !== undefined ? ac.track : 0) - RADAR_UP_DEG;
    svg.appendChild(svgEl("polygon", {
      points: (-0 * k) + "," + (-7 * k) + " " + (5 * k) + "," + (7 * k) + " 0," + (3.5 * k) + " " + (-5 * k) + "," + (7 * k),
      transform: "translate(" + pos.x.toFixed(1) + "," + pos.y.toFixed(1) + ") rotate(" + Math.round(hd) + ")", fill: col
    }));
    if (isF || labeled < 3) {
      if (!isF) labeled++;
      var cs = (ac.flight || "").trim() || ac.hex.toUpperCase();
      var right = pos.x < 35;
      svg.appendChild(svgText(cs, { x: pos.x + (right ? 11 : -11), y: pos.y - 6, "font-size": 11, fill: isF ? "#ffd24d" : "#ffffff", "text-anchor": right ? "start" : "end" }));
    }
    var hit = svgEl("circle", { cx: pos.x.toFixed(1), cy: pos.y.toFixed(1), r: 10, fill: "transparent" });
    hit.onclick = function () { selectedHex = ac.hex; delete dismissed[ac.hex]; draw(Date.now()); };
    svg.appendChild(hit);
  });
  host.appendChild(svg);
}

// Lista kolejnych samolotów w zasięgu (poza tym, który jest na planszy). Dotknięcie wiersza przełącza planszę na ten samolot.
function renderOthers(inRange, featured) {
  var el = $("others");
  while (el.firstChild) el.removeChild(el.firstChild);
  var list = inRange.filter(function (x) { return x.ac.hex !== featured.hex; })
    .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
  if (!list.length) return;
  var t = document.createElement("div");
  t.className = "t";
  t.textContent = "Kolejni goście na niebie (dotknij, by zobaczyć):";
  el.appendChild(t);
  list.forEach(function (x) {
    var ac = x.ac, r = pickRoute(ac, lookup(ac)), ph = phaseOf(ac);
    var row = document.createElement("div");
    row.className = "r";
    if (ph && ICONS[ph.kind]) row.appendChild(makeIcon(ph.kind));
    var b = document.createElement("b");
    b.textContent = (ac.flight || "").trim() || ac.hex.toUpperCase();
    row.appendChild(b);
    var parts = [];
    if (r) parts.push(shortPlace(r.origin) + " \u2192 " + shortPlace(r.destination));
    parts.push(altText(ac));
    if (ac.gs) parts.push(Math.round(ac.gs * 1.852) + " km/h");
    var sp = document.createElement("span");
    sp.textContent = "  " + x.d.toFixed(0) + " km";
    row.appendChild(sp);
    row.appendChild(document.createTextNode("  " + parts.join(" \u00b7 ")));
    row.onclick = function () {
      selectedHex = ac.hex;
      delete dismissed[ac.hex];
      draw(Date.now());
    };
    el.appendChild(row);
  });
}

function place(p) {
  if (!p) return "?";
  var city = p.municipality || p.name || "";
  return city + (p.iata_code ? " (" + p.iata_code + ")" : "");
}

function setPhoto(p) {
  var box = $("photobox"), img = $("photo"), a = $("photolink");
  if (!p) { box.style.display = "none"; img.removeAttribute("src"); $("card").className = "nophoto"; return; }
  a.removeAttribute("href");
  $("credit").textContent = p.credit || "";
  if (img.getAttribute("src") !== p.src) {
    box.style.display = "none";
    img.onload = function () { imgState = "ok"; box.style.display = "block"; $("card").className = ""; };
    img.onerror = function () { imgState = "błąd ładowania pliku"; box.style.display = "none"; $("card").className = "nophoto"; };
    img.src = p.src;
  }
}

function render(ac, d) {
  var info = lookup(ac);
  var cs = (ac.flight || "").trim() || ac.hex.toUpperCase();
  $("flight").textContent = cs;
  $("airline").textContent = airlineName(cs) || (info.route && info.route.airline ? info.route.airline.name : "");
  var picked = pickRoute(ac, info);
  if (picked) {
    $("route").textContent = place(picked.origin) + " → " + place(picked.destination);
    const airports = document.createElement("small");
    airports.textContent = (picked.origin.name || "") + " → " + (picked.destination.name || "");
    $("route").append(airports);
  } else if (!ac.flight) {
    $("route").textContent = "Brak numeru lotu";
  } else if (!(info.routeDone && info.vrsDone)) {
    $("route").textContent = "Szukam trasy...";
  } else if (info.route || info.vrs) {
    $("route").innerHTML = "Trasa nieznana" +
      "<small class='doubt'>Bazy podają trasę, która nie pasuje do pozycji i kierunku samolotu, więc jej nie pokazuję</small>";
  } else {
    $("route").textContent = "Brak trasy w bazie";
  }
  var type = info.plane ? ((info.plane.manufacturer || "") + " " + (info.plane.type || "")) : (ac.t || "?");
  $("type").textContent = type + (ac.r ? " [" + ac.r + "]" : "");
  var altFt = typeof ac.alt_baro === "number" ? ac.alt_baro : null;
  $("alt").textContent = altFt === null ? (ac.alt_baro === "ground" ? "na ziemi" : "?") : Math.round(altFt * 0.3048) + " m";
  var vs = $("vs"), ph = phaseOf(ac);
  while (vs.firstChild) vs.removeChild(vs.firstChild);
  if (ph && ph.kind !== "ground") {
    vs.appendChild(makeIcon(ph.kind));
    var vt = document.createElement("span");
    vt.style.color = ICON_COLORS[ph.kind];
    vt.textContent = ph.text;
    vs.appendChild(vt);
  }
  $("spd").textContent = ac.gs ? Math.round(ac.gs * 1.852) + " km/h" : "?";
  $("trk").textContent = ac.track !== undefined ? Math.round(ac.track) + "°" : "?";
  $("cpa").textContent = cpaText(cpaOf(ac));
  var lk = lookAt(ac, d), lookEl = $("look");
  while (lookEl.firstChild) lookEl.removeChild(lookEl.firstChild);
  lookEl.appendChild(makeArrow(lk.az));
  var lt = lk.name;
  if (lk.el !== null) lt += lk.el >= 75 ? ", prawie nad głową" : ", " + Math.round(Math.max(lk.el, 0)) + "° nad horyzontem";
  var ltb = document.createElement("b");
  ltb.textContent = lt;
  lookEl.appendChild(ltb);
  $("dist").textContent = d.toFixed(1) + " km";
  var adsbdbPhoto = info.plane && (info.plane.url_photo || info.plane.url_photo_thumbnail);
  $("dbg").textContent = DEBUG ? "zdjęcie: " + (info.dbg.length ? info.dbg.join(" | ") : "czekam") + " | obraz: " + imgState + " | trasa: " + (picked ? picked.src : "brak") : "";
  setPhoto(info.photo || (adsbdbPhoto ? { src: adsbdbPhoto, link: null, credit: "Foto: adsbdb.com" } : null));
}

// Wybiera samolot do planszy i rysuje ją. Zwraca true, jeśli plansza jest pokazana.
function draw(now) {
  var f = null, i;
  if (selectedHex) {
    for (i = 0; i < lastAll.length; i++) if (lastAll[i].ac.hex === selectedHex) f = lastAll[i];
  }
  if (!f && AUTO_OPEN_ALERT) {
    for (i = 0; i < lastInRange.length; i++) {
      var x = lastInRange[i];
      if (!dismissed[x.ac.hex] && (!f || x.d < f.d)) f = x;
    }
  }
  if (!f) return false;
  lastShown = now;
  $("stats").style.display = "none";
  render(f.ac, f.d);
  renderOthers(lastInRange, f.ac);
  renderRadar(lastInRange, f.ac);
  $("card").style.display = "block";
  return true;
}

// Przycisk "Mapa": ukrywa planszę, aż pojawi się nowy samolot
$("close").onclick = function () {
  lastInRange.forEach(function (x) { dismissed[x.ac.hex] = true; });
  selectedHex = null;
  $("card").style.display = "none";
  setPhoto(null);
};

function tick() {
  applyNight();
  fetch(DATA_URL, {cache:"no-store", signal:AbortSignal.timeout(4500)})
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      voiceFeed(true); $("radarLive").textContent = "NA ŻYWO";
      $("radarLive").className = "";
      var newcomer = false, inRange = [], all = [];
      var now = Date.now();
      (data.aircraft || []).forEach(function (ac) {
        if (ac.lat === undefined || ac.lon === undefined) return;
        if (ac.seen_pos !== undefined && ac.seen_pos > 30) return;
        var d = km(HOME_LAT, HOME_LON, ac.lat, ac.lon);
        all.push({ ac: ac, d: d });
        if (d <= RADIUS_KM) {
          inRange.push({ ac: ac, d: d });
          if (!alerted[ac.hex] || now - alerted[ac.hex] > REALERT_MS) newcomer = true;
          alerted[ac.hex] = now;
        }
      });
      lastAll = all;
      try { labObserve(all,now,data); } catch(e) { console.warn("ADS-B LAB",e); }
      lastInRange = inRange;
      updateStats(inRange, now);
      updateTrails(all);
      var inHex = {}, allHex = {};
      all.forEach(function (x) { allHex[x.ac.hex] = true; });
      inRange.forEach(function (x) { inHex[x.ac.hex] = true; });
      Object.keys(dismissed).forEach(function (h) { if (!inHex[h]) delete dismissed[h]; });
      if (selectedHex && !allHex[selectedHex]) selectedHex = null;
      var shown = draw(now);
      if (newcomer) chime();
      if (!shown && $("card").style.display === "block" && now - lastShown > HOLD_MS) {
        $("card").style.display = "none";
        setPhoto(null);
      }

      if (view === "radar") renderBigRadar();
    })
    .catch(function () { voiceFeed(false); $("radarLive").textContent = "BRAK DANYCH"; $("radarLive").className = "offline"; });
}

// ================= Pasek wysokości, duży radar, przełączanie widoków =================
