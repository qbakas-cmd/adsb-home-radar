var RANGES = [20, 50, 100, 200];
var RING_STEP = { 20: 5, 50: 10, 100: 25, 200: 50 };
var bigKm = BIGRADAR_KM;
var view = "map";
try {
  var savedKm = parseInt(localStorage.getItem("adsbFrameRange"), 10);
  if (RANGES.indexOf(savedKm) >= 0) bigKm = savedKm;
} catch (e) {}

// kolor wysokości jak na mapie tar1090 (jego funkcja, a w razie braku wzór domyślny); wysokość w stopach
function altHsl(alt) {
  if (typeof alt !== "number") return alt === "ground" ? "hsl(0,0%,45%)" : "hsl(0,0%,75%)";
  var pts = [[2000, 20], [10000, 140], [40000, 300]], h = pts[0][1];
  for (var i = pts.length - 1; i >= 0; i--) {
    if (alt > pts[i][0]) {
      h = i === pts.length - 1 ? pts[i][1] : pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (alt - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
      break;
    }
  }
  return "hsl(" + Math.round(h) + ",88%,44%)";
}

// Pionowa legenda wysokości (metry) z tą samą skalą co pasek tar1090. doc: dokument, w którym ją budujemy
function buildAltLegend(doc, id, boxCss, fs) {
  var LAB = [[0, "0"], [0.033, "150"], [0.066, "300"], [0.126, "600"], [0.19, "1 200"], [0.253, "1 800"], [0.316, "2 400"], [0.38, "3 000"], [0.59, "6 000"], [0.79, "9 000"], [1, "12 000+"]];
  var STOPS = [[0, 500], [0.033, 500], [0.066, 1000], [0.126, 2000], [0.19, 4000], [0.253, 6000], [0.316, 8000], [0.38, 10000], [0.59, 20000], [0.79, 30000], [1, 40000]];
  var shadow = "text-shadow:0 0 3px #000,0 0 3px #000;";
  var box = doc.createElement("div");
  box.id = id;
  box.style.cssText = "position:absolute;z-index:6;pointer-events:none;font-family:Arial,sans-serif;" + boxCss;
  var title = doc.createElement("div");
  title.textContent = "Wys. (m)";
  title.style.cssText = "position:absolute;left:0;top:0;font-size:" + fs + ";font-weight:bold;color:#fff;white-space:nowrap;" + shadow;
  box.appendChild(title);
  var wrap = doc.createElement("div");
  wrap.style.cssText = "position:absolute;left:0;right:0;top:calc(" + fs + " * 1.8);bottom:0;";
  var stops = STOPS.map(function (q) { return altHsl(q[1]) + " " + (q[0] * 100) + "%"; }).join(",");
  var bar = doc.createElement("div");
  bar.style.cssText = "position:absolute;left:0;top:0;bottom:0;width:calc(" + fs + " * 0.9);border:1px solid rgba(255,255,255,0.4);border-radius:3px;background:linear-gradient(to top," + stops + ");";
  wrap.appendChild(bar);
  LAB.forEach(function (l) {
    var t = doc.createElement("div");
    t.textContent = l[1];
    t.style.cssText = "position:absolute;left:calc(" + fs + " * 1.4);bottom:" + (l[0] * 100) + "%;transform:translateY(50%);font-size:" + fs + ";line-height:1;color:#fff;white-space:nowrap;" + shadow;
    wrap.appendChild(t);
  });
  box.appendChild(wrap);
  return box;
}



var COMPASS8 = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
function ptR(bear, r) {
  var a = (bear - RADAR_UP_DEG) * Math.PI / 180;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}
function polarB(bear, dKm) { return ptR(bear, Math.min(dKm / bigKm, 1) * 90); }
function shortKm(v) { return (Math.round(v * 10) / 10).toString().replace(".", ","); }

// Szuka miejsca na podpis bez nakładania się na inne; zwraca {x, y, anchor} albo null
function tryPlace(boxes, x, y, w, h, preferLeft) {
  var sides = preferLeft ? ["l", "r"] : ["r", "l"];
  for (var i = 0; i < sides.length; i++) {
    var right = sides[i] === "r";
    var x0 = right ? x + 2.6 : x - 2.6 - w, y0 = y - h * 0.55, x1 = x0 + w, y1 = y0 + h;
    if (x0 < -103 || x1 > 103 || y0 < -112 || y1 > 100) continue;
    var hit = false;
    for (var j = 0; j < boxes.length; j++) {
      var b = boxes[j];
      if (!(x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1)) { hit = true; break; }
    }
    if (hit) continue;
    boxes.push({ x0: x0, y0: y0, x1: x1, y1: y1 });
    return { x: right ? x0 : x1, y: y0, anchor: right ? "start" : "end" };
  }
  return null;
}

function v2Color(a){if(["7500","7600","7700"].includes(String(a.squawk)))return "#ff5268";if(militaryFlag(a))return "#c49aff";if(typeof a.alt_baro==="number"&&a.alt_baro*0.3048<1500||a.alt_baro==="ground")return "#ffc05b";return "#53e4dc";}
function v2Priority(a){var c=v2Color(a);return c==="#ff5268"?3:c==="#c49aff"?2:c==="#ffc05b"?1:0;}
var v2StaticKey="",v2Dynamic=null;
function renderBigRadar() {
  var svg = $("brsvg");
  var key=[bigKm,RADIUS_KM,RADAR_UP_DEG,HOME_LAT,HOME_LON].join("|"), rebuild=key!==v2StaticKey||!v2Dynamic;
  if(rebuild){svg.textContent="";v2StaticKey=key;}
  var A = function (n) { (v2Dynamic||svg).appendChild(n); return n; };
  var boxes = [];
  $("brkm").textContent = bigKm + " km";
  $("footRange").textContent = bigKm + " KM";
  $("footAlert").textContent = RADIUS_KM + " KM";

  if(rebuild){
  v2Dynamic=null;
  var defs=A(svgEl("defs",{})),grad=svgEl("radialGradient",{id:"v2Face"});
  [["0%","#10343d"],["65%","#09242e"],["100%","#06131d"]].forEach(function(v){grad.appendChild(svgEl("stop",{offset:v[0],"stop-color":v[1]}));});defs.appendChild(grad);
  A(svgEl("circle",{cx:0,cy:0,r:90,fill:"url(#v2Face)",stroke:"#397e86","stroke-width":.42}));
  var sweep=A(svgEl("g",{id:"v2Sweep"}));
  for(var j=0;j<24;j++){var a=ptR(RADAR_UP_DEG-j*2.5,90),b=ptR(RADAR_UP_DEG-(j+1)*2.5,90);sweep.appendChild(svgEl("path",{d:"M0 0 L"+a.x+" "+a.y+" A90 90 0 0 0 "+b.x+" "+b.y+" Z",fill:"#48e8d7",opacity:.18*(1-j/24)}));}
  sweep.appendChild(svgEl("line",{x1:0,y1:0,x2:0,y2:-90,stroke:"#67f9e4","stroke-width":.55,opacity:.8}));
  if (RADIUS_KM <= bigKm) {
    var ra = RADIUS_KM / bigKm * 90;
    A(svgEl("circle", { cx: 0, cy: 0, r: ra, fill: "rgba(255,210,77,0.05)", stroke: "#b8860b", "stroke-width": 0.8, "stroke-dasharray": "2 2" }));
    var al = ptR(RADAR_UP_DEG + 45, ra);
    A(svgText("alert " + RADIUS_KM + " km", { x: al.x + 1.5, y: al.y - 1.5, "font-size": 3.6, fill: "#b8860b" }));
  }
  var step = RING_STEP[bigKm] || bigKm / 4;
  for (var kk = step; kk < bigKm - 0.01; kk += step) {
    A(svgEl("circle", { cx: 0, cy: 0, r: kk / bigKm * 90, fill: "none", stroke: "#24575f", "stroke-width": 0.28 }));
    var rl = ptR(RADAR_UP_DEG + 135, kk / bigKm * 90);
    A(svgText(String(kk), { x: rl.x, y: rl.y + 1.4, "font-size": 3.4, fill: "#72aeb5", "text-anchor": "middle" }));
  }
  var rr = ptR(RADAR_UP_DEG + 135, 88);
  A(svgText(bigKm + " km", { x: rr.x + 3, y: rr.y + 5, "font-size": 3.6, fill: "#5f7a92", "text-anchor": "middle" }));

  // osie i podziałka kątowa (co 10°, dłuższe co 30°)
  [0, 30, 60, 90, 120, 150].forEach(function (b) {
    var p1 = ptR(b, 90), p2 = ptR(b + 180, 90);
    A(svgEl("line", { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: "#204850", "stroke-width": 0.24 }));
  });
  for (var deg = 0; deg < 360; deg += 10) {
    var t1 = ptR(deg, 90), t2 = ptR(deg, deg % 30 === 0 ? 94 : 92);
    A(svgEl("line", { x1: t1.x, y1: t1.y, x2: t2.x, y2: t2.y, stroke: "#426873", "stroke-width": deg % 30 === 0 ? 0.55 : 0.3 }));
  }

  v2Dynamic=svgEl("g",{});svg.appendChild(v2Dynamic);
  }else{v2Dynamic.textContent="";}
  // podpisy w kolejności ważności: lotniska, samoloty (najbliższe pierwsze), miejscowości
  var apls = [];
  AIRPORTS.forEach(function (a) {
    var d = km(HOME_LAT, HOME_LON, a[1], a[2]);
    if (d > bigKm) return;
    var pos = polarB(bearing(HOME_LAT, HOME_LON, a[1], a[2]), d);
    apls.push({ a: a, pos: pos, pl: tryPlace(boxes, pos.x, pos.y, a[0].length * 4.4 * 0.62, 4.4 * 1.15, false) });
  });
  var planes = lastAll.filter(function (x) { return x.d <= bigKm; }).sort(function (a, b) { return v2Priority(b.ac)-v2Priority(a.ac)||a.d-b.d; });
  var twoLines = true;
  var pls = planes.map(function (x) {
    var ac = x.ac, pos = polarB(bearing(HOME_LAT, HOME_LON, ac.lat, ac.lon), x.d);
    var cs = (ac.flight || "").trim() || ac.hex.toUpperCase();
    var altTxt = altText(ac);
    var w = Math.max(cs.length * 4.6 * 0.62, twoLines ? altTxt.length * 3.6 * 0.62 : 0);
    var h = 4.6 * 1.15 + (twoLines && altTxt ? 3.6 * 1.1 : 0);
    return { x: x, ac: ac, pos: pos, cs: cs, altTxt: altTxt, pl: tryPlace(boxes, pos.x, pos.y, w, h, pos.x > 40) };
  });
  var tierMax = bigKm <= 50 ? 3 : (bigKm <= 100 ? 2 : 1);
  var tws = [];
  TOWNS.forEach(function (t) {
    var d = km(HOME_LAT, HOME_LON, t[1], t[2]);
    if (d <= bigKm * 0.98 && t[3] <= tierMax) tws.push({ t: t, d: d });
  });
  tws.sort(function (a, b) { return a.t[3] - b.t[3] || a.d - b.d; });
  var tpl = tws.map(function (q) {
    var fs = q.t[3] === 1 ? 5.2 : (q.t[3] === 2 ? 4.4 : 3.8);
    var pos = polarB(bearing(HOME_LAT, HOME_LON, q.t[1], q.t[2]), q.d);
    return { t: q.t, fs: fs, pos: pos, pl: tryPlace(boxes, pos.x, pos.y, q.t[0].length * fs * 0.6, fs * 1.15, false) };
  });

  // rysowanie: miejscowości, lotniska, ślady, samoloty, podpisy samolotów, dom, kierunki
  tpl.forEach(function (q) {
    if (!q.pl && q.t[3] === 3) return;
    A(svgEl("circle", { cx: q.pos.x.toFixed(1), cy: q.pos.y.toFixed(1), r: q.t[3] === 1 ? 1.5 : 1.0, fill: "#506c76" }));
    if (q.pl) A(svgText(q.t[0], { x: q.pl.x.toFixed(1), y: (q.pl.y + q.fs).toFixed(1), "font-size": q.fs, fill: q.t[3] === 1 ? "#607d86" : "#46616a", "text-anchor": q.pl.anchor, "font-weight": q.t[3] === 1 ? "bold" : "normal" }));
  });
  apls.forEach(function (q) {
    A(svgEl("circle", { cx: q.pos.x.toFixed(1), cy: q.pos.y.toFixed(1), r: 1.9, fill: "none", stroke: "#4fd0e0", "stroke-width": 0.9 }));
    A(svgEl("circle", { cx: q.pos.x.toFixed(1), cy: q.pos.y.toFixed(1), r: 0.6, fill: "#4fd0e0" }));
    if (q.pl) A(svgText(q.a[0], { x: q.pl.x.toFixed(1), y: (q.pl.y + 4.4).toFixed(1), "font-size": 4.4, fill: "#4fd0e0", "text-anchor": q.pl.anchor, "font-weight": "bold" }));
  });
  for (var pi = pls.length - 1; pi >= 0; pi--) {   // dalsze najpierw, bliższe na wierzchu
    var q = pls[pi], col = v2Color(q.ac);
    var tr = trails[q.ac.hex];
    if (tr && tr.length > 1) {
      var pts = tr.filter(function(o){return o.d<=bigKm;}).map(function(o){var pp=polarB(o.b,o.d);return pp.x.toFixed(1)+","+pp.y.toFixed(1);}).join(" ");
      A(svgEl("polyline",{points:pts,fill:"none",stroke:col,"stroke-opacity":.28,"stroke-width":.7,"stroke-linecap":"round","stroke-linejoin":"round"}));
    }
    var inAlert = q.x.d <= RADIUS_KM, k = inAlert ? .68 : .54;
    var hd = (q.ac.track !== undefined ? q.ac.track : 0) - RADAR_UP_DEG;
    A(svgEl("circle",{cx:q.pos.x,cy:q.pos.y,r:5*k,fill:col,opacity:.10}));
    var shape=Number.isFinite(q.ac.track)?svgEl("path",{d:"M0 -8 Q1.3 -8 1.4 -5 L1.5 -1 7 3 7 4.5 1.5 2.5 1.3 5.2 3.6 7 3.6 8 0 7 -3.6 8 -3.6 7 -1.3 5.2 -1.5 2.5 -7 4.5 -7 3 -1.5 -1 -1.4 -5 Q-1.3 -8 0 -8Z",transform:"translate("+q.pos.x+","+q.pos.y+") rotate("+hd+") scale("+k+")",fill:col,stroke:inAlert?"#e5ffff":col,"stroke-width":.35}):svgEl("circle",{cx:q.pos.x,cy:q.pos.y,r:2.4,fill:col,stroke:"#d8ffff","stroke-width":.4});A(shape);
  }
  pls.forEach(function (q) {
    if (q.pl) {
      A(svgText(q.cs, { x: q.pl.x.toFixed(1), y: (q.pl.y + 4.6).toFixed(1), "font-size": 4.6, fill: v2Color(q.ac), stroke: "#07121c", "stroke-width": 1.1, "paint-order": "stroke", "text-anchor": q.pl.anchor, "font-weight": "bold" }));
      if (twoLines && q.altTxt) A(svgText(q.altTxt, { x: q.pl.x.toFixed(1), y: (q.pl.y + 4.6 + 3.9).toFixed(1), "font-size": 3.6, fill: "#9ec5e8", stroke: "#07121c", "stroke-width": 1, "paint-order": "stroke", "text-anchor": q.pl.anchor }));
    }
    var hit = svgEl("circle", { cx: q.pos.x.toFixed(1), cy: q.pos.y.toFixed(1), r: 7, fill: "transparent" });
    hit.onclick = function () { selectedHex = q.ac.hex; delete dismissed[q.ac.hex]; draw(Date.now()); };
    A(hit);
  });
  A(svgEl("circle",{cx:0,cy:0,r:5.5,fill:"none",stroke:"#ffd24d","stroke-width":.45,opacity:.65}));
  A(svgEl("polygon", { points: "-5,0 0,-5 5,0 3.4,0 3.4,4.2 -3.4,4.2 -3.4,0", transform:"scale(.8)", fill: "#ffd24d", stroke: "#07121c", "stroke-width": 0.5 }));
  A(svgText("Dom", { x: 0, y: 9.6, "font-size": 3.8, fill: "#ffd24d", "text-anchor": "middle", "font-weight": "bold" }));
  for (var ci = 0; ci < 8; ci++) {
    var cp = ptR(ci * 45, ci % 2 === 0 ? 99 : 98.5), isN = ci === 0, card = ci % 2 === 0;
    A(svgText(COMPASS8[ci], { x: cp.x.toFixed(1), y: (cp.y + (isN ? 3 : 2.2)).toFixed(1), "font-size": isN ? 8 : (card ? 6.4 : 4.6), fill: isN ? "#ffd24d" : (card ? "#e6eef5" : "#7f9bb3"), "text-anchor": "middle", "font-weight": "bold" }));
  }
  demoDraw(v2Dynamic);
  A(svgText("Samolotów w zasięgu: " + planes.length, { x: 100, y: 102, "font-size": 4, fill: "#8db9ce", "text-anchor": "end" }));
}

var bigLegendBuilt = false;
function setView(v) {
  view = v;
  try { localStorage.setItem("adsbFrameView", v); } catch (e) {}
  $("bigradar").style.display = v === "radar" ? "block" : "none";
  $("vbMap").className = "pill" + (v === "map" ? " on" : "");
  $("vbRadar").className = "pill" + (v === "radar" ? " on" : "");
  if (v === "radar") {
    if (!bigLegendBuilt) {
      bigLegendBuilt = true;
      $("bralt").innerHTML='<span style="color:#53e4dc"><i></i>Cywilne</span><span style="color:#ffc05b"><i></i>Nisko / ziemia</span><span style="color:#c49aff"><i></i>Wojskowe</span><span style="color:#ff5268"><i></i>Alarmowe</span>';
    }
    renderBigRadar();
  }
}
function saveRange() { try { localStorage.setItem("adsbFrameRange", String(bigKm)); } catch (e) {} }
$("vbMap").onclick = function () { setView("radar"); };
$("vbRadar").onclick = function () { setView("radar"); };
$("brIn").onclick = function () { var i = RANGES.indexOf(bigKm); if (i > 0) { bigKm = RANGES[i - 1]; saveRange(); renderBigRadar(); } };
$("brOut").onclick = function () { var i = RANGES.indexOf(bigKm); if (i < RANGES.length - 1) { bigKm = RANGES[i + 1]; saveRange(); renderBigRadar(); } };
