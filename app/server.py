"""Experimental read-only ADS-B collector; no changes to upstream receiver."""
import json, os, re, sqlite3, threading, time
from datetime import datetime
from zoneinfo import ZoneInfo
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen
DB=os.environ.get("RADAR_DB","/data/history.sqlite")
FEED=os.environ.get("RADAR_FEED","http://tar1090/data/aircraft.json")
TZ=ZoneInfo(os.environ.get("TZ","Europe/Warsaw"))
status={"last_success":None,"error":"Waiting for feed"}
def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    return db
def init():
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS daily (
        day TEXT NOT NULL, hex TEXT NOT NULL, first REAL NOT NULL, last REAL NOT NULL,
        callsign TEXT, max_alt_ft REAL, min_alt_ft REAL, max_speed_kt REAL,
        PRIMARY KEY(day,hex))""")
def number(v):
    return v if type(v) in (int,float) else None
def collect():
    while True:
        try:
            with urlopen(FEED,timeout=8) as response:
                data=json.load(response)
            now=time.time()
            day=datetime.fromtimestamp(now,TZ).date().isoformat()
            rows=[]
            for a in data["aircraft"]:
                h=str(a.get("hex","")).lower()
                if not re.fullmatch("[0-9a-f]{6}",h): continue
                if number(a.get("seen")) is None or a["seen"]>60: continue
                alt=number(a.get("alt_baro"))
                rows.append((day,h,now,now,str(a.get("flight","")).strip(),alt,alt,number(a.get("gs"))))
            with connect() as db:
                db.executemany("""INSERT INTO daily VALUES(?,?,?,?,?,?,?,?)
                ON CONFLICT(day,hex) DO UPDATE SET last=excluded.last,
                callsign=COALESCE(NULLIF(excluded.callsign,''),daily.callsign),
                max_alt_ft=CASE WHEN excluded.max_alt_ft IS NULL THEN daily.max_alt_ft ELSE max(COALESCE(daily.max_alt_ft,excluded.max_alt_ft),excluded.max_alt_ft) END,
                min_alt_ft=CASE WHEN excluded.min_alt_ft IS NULL THEN daily.min_alt_ft ELSE min(COALESCE(daily.min_alt_ft,excluded.min_alt_ft),excluded.min_alt_ft) END,
                max_speed_kt=CASE WHEN excluded.max_speed_kt IS NULL THEN daily.max_speed_kt ELSE max(COALESCE(daily.max_speed_kt,excluded.max_speed_kt),excluded.max_speed_kt) END""",rows)
            status.update(last_success=now,error=None)
        except Exception as e:
            status.update(error=type(e).__name__)
        time.sleep(10)
HTML="<!doctype html><html lang=\"pl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ADS-B Home Radar Alpha</title><style>body{background:#07141e;color:#d9eef4;font:16px system-ui;margin:0;padding:24px}main{max-width:1000px;margin:auto}h1{color:#65dfdc}section{background:#102632;border:1px solid #284956;border-radius:12px;padding:20px;margin:16px 0}#count{font-size:48px;color:#65dfdc}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #284956}.bar{height:12px;background:#48b9b9;border-radius:4px}small{color:#9ab8c5}#status{color:#65dfdc}</style><main><small>QBAKAS / APP V1 ALPHA</small><h1>Flight Analytics</h1><section><div id=\"status\">Łączenie…</div><div id=\"count\">—</div><small>Unikalne ICAO dzisiaj</small></section><section><h2>Aktywność dzienna</h2><div id=\"days\"></div></section><section><h2>Ostatnie obserwacje</h2><table><thead><tr><th>ICAO</th><th>Callsign</th><th>Max ft</th><th>Max kt</th></tr></thead><tbody id=\"planes\"></tbody></table></section></main><script>async function refresh(){try{const [h,d,p]=await Promise.all(['/health','/api/days','/api/aircraft'].map(async u=>{let r=await fetch(u);if(!r.ok)throw Error(r.status);return r.json()}));document.getElementById('status').textContent=h.error?'Błąd: '+h.error:'Kolektor online';document.getElementById('count').textContent=d[0]?.aircraft??0;const days=document.getElementById('days');days.replaceChildren();let max=Math.max(1,...d.map(x=>x.aircraft));for(let x of d.slice(0,14)){let label=document.createElement('p');label.textContent=x.day+' · '+x.aircraft;let bar=document.createElement('div');bar.className='bar';bar.style.width=(100*x.aircraft/max)+'%';days.append(label,bar)}let body=document.getElementById('planes');body.replaceChildren();for(let x of p){let tr=document.createElement('tr');for(let k of ['hex','callsign','max_alt_ft','max_speed_kt']){let td=document.createElement('td');td.textContent=x[k]??'—';tr.append(td)}body.append(tr)}}catch(e){document.getElementById('status').textContent='Brak połączenia z API'}}refresh();setInterval(refresh,15000);</script></html>"
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=="/":
            body=HTML.encode("utf-8")
            self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(body);return
        if self.path=="/health":
            result=dict(status)
        elif self.path=="/api/days":
            with connect() as db:
                result=[dict(r) for r in db.execute("SELECT day,count(*) AS aircraft FROM daily GROUP BY day ORDER BY day DESC LIMIT 90")]
        elif self.path=="/api/aircraft":
            with connect() as db:
                result=[dict(r) for r in db.execute("SELECT * FROM daily ORDER BY last DESC LIMIT 100")]
        else:
            self.send_error(404);return
        body=json.dumps(result).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(body)
if __name__=="__main__":
    init()
    threading.Thread(target=collect,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",8090),Handler).serve_forever()
