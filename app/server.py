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
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=="/health":
            result=dict(status)
        elif self.path=="/api/days":
            with connect() as db:
                result=[dict(r) for r in db.execute("SELECT day,count(*) AS aircraft FROM daily GROUP BY day ORDER BY day DESC LIMIT 90")]
        else:
            self.send_error(404);return
        body=json.dumps(result).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(body)
if __name__=="__main__":
    init()
    threading.Thread(target=collect,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",8090),Handler).serve_forever()
