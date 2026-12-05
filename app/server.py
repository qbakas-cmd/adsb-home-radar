"""Same-origin API and static files for ADS-B Home Radar."""
import json
import mimetypes
import os
import re
import threading
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import collector
import mqtt
from collector import connect, status
from metadata import lookup

STATIC = Path(__file__).with_name("static")
AUDIO = Path(os.environ.get("RADAR_AUDIO_DIR", "/audio"))


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def log_message(self, fmt, *args):
        # Aircraft lookups would otherwise flood the container logs.
        pass

    def send_json(self, result, code=200):
        self.send_bytes(json.dumps(result, allow_nan=False).encode(), "application/json", code)

    def send_bytes(self, body, content_type, code=200, download=None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if download:
            self.send_header("Content-Disposition", f'attachment; filename="{download}"')
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            self.route()
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return

    def route(self):
        url = urlsplit(self.path)
        path = url.path
        filename = None
        if path == "/":
            filename = STATIC / "index.html"
        elif path in ("/sw.js", "/manifest.webmanifest"):
            filename = STATIC / path[1:]
        elif re.fullmatch(r"/static/[a-z0-9-]+\.(js|css|svg)", path):
            filename = STATIC / path.rsplit("/", 1)[1]
        elif re.fullmatch(r"/audio/(military|rare|rescue|emergency|favorite|startup|offline|online|test)\.mp3", path):
            filename = AUDIO / path.rsplit("/", 1)[1]
        if filename is not None:
            if not filename.is_file() or filename.stat().st_size > 4 * 1024 * 1024:
                self.send_error(404)
                return
            content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
            self.send_bytes(filename.read_bytes(), content_type)
            return
        if path == "/api/export":
            with closing(connect()) as db:
                rows = [dict(row) for row in db.execute(
                    "SELECT * FROM daily WHERE day IN (SELECT DISTINCT day FROM daily ORDER BY day DESC LIMIT 90) ORDER BY day DESC, hex LIMIT 50000"
                )]
            self.send_bytes(json.dumps({"daily": rows, "limit": 50000}).encode(),
                            "application/json", download="adsb-history.json")
            return
        if path=="/health":
            result={**status, "mqtt": mqtt.state, "version":"0.9.0-beta"}
        elif path=="/api/feed":
            result=collector.current_feed()
            if result is None:
                self.send_json({"error":"Brak aktualnych danych odbiornika"}, 503)
                return
        elif re.fullmatch(r"/aircraft-db/aircraft/[0-9a-f]{6}", path):
            result=lookup(path.rsplit("/", 1)[1])
            if result is None:
                self.send_json({"error":"Brak metadanych"}, 404)
                return
        elif path=="/api/days":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT day,count(*) AS aircraft FROM daily GROUP BY day ORDER BY day DESC LIMIT 90")]
        elif path=="/api/aircraft":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT * FROM daily ORDER BY last DESC LIMIT 100")]
        elif path=="/api/live":
            result=(collector.current_feed() or {}).get("aircraft", [])
        elif path=="/api/records":
            with closing(connect()) as db:
                result={key:[dict(r) for r in db.execute("SELECT * FROM daily WHERE "+col+" IS NOT NULL ORDER BY "+col+" "+order+" LIMIT 10")] for key,col,order in [("highest","max_alt_ft","DESC"),("lowest","min_alt_ft","ASC"),("fastest","max_speed_kt","DESC")]}
        elif path=="/api/collection":
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT hex,min(first) AS first,max(last) AS last,count(*) AS days,max(max_alt_ft) AS max_alt_ft,max(max_speed_kt) AS max_speed_kt FROM daily GROUP BY hex ORDER BY last DESC LIMIT 1000")]
        elif path=="/api/track":
            h=parse_qs(url.query).get("hex",[""])[0].lower()
            if not re.fullmatch("[0-9a-f]{6}",h):
                self.send_error(400);return
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT * FROM positions WHERE hex=? AND bucket>=? ORDER BY bucket LIMIT 2880",(h,int(time.time())-86400))]
        elif path=="/api/heatmap":
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT round(lat,1) AS lat,round(lon,1) AS lon,count(*) AS samples FROM positions WHERE bucket>=? GROUP BY 1,2 ORDER BY samples DESC LIMIT 5000",(int(time.time())-86400,))]
        else:
            self.send_error(404);return
        self.send_json(result)


class Server(ThreadingHTTPServer):
    slots = threading.BoundedSemaphore(16)

    def process_request(self, request, address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()


if __name__ == "__main__":
    collector.init()
    threading.Thread(target=collector.collect, daemon=True).start()
    mqtt.start()
    Server(("0.0.0.0", 8090), Handler).serve_forever()
