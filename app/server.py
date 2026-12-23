"""Same-origin API and static files for ADS-B Home Radar."""
import json
import sqlite3
import audio_manager
import mimetypes
import os
import re
import threading
import time
from contextlib import closing
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import collector
import command_summary
import intelligence
import collection
import mqtt
import operations
import visual_data
import station_config
import flight_routes
from collections import OrderedDict
from collector import connect, status, mode_scope
from internet_sources import PROVIDERS
from metadata import lookup, military_flag

STATIC = Path(__file__).with_name("static")
AUDIO = Path(os.environ.get("RADAR_AUDIO_DIR", "/audio"))
PANORAMA = Path(os.environ.get("RADAR_PANORAMA", "/branding/panorama.jpg"))
MAP_QUERY = threading.BoundedSemaphore(1)
COMMAND_QUERY = threading.Lock()
COMMAND_CACHE = (0, None)
RANKING_QUERY = threading.BoundedSemaphore(1)
SETUP_QUERY = threading.BoundedSemaphore(1)
MAP_CACHE = OrderedDict()
ROUTES = flight_routes.configured()


AUDIO_NAMES=audio_manager.NAMES
AUDIO_WRITE=threading.BoundedSemaphore(1)


def audio_path(name, language="pl"):
    directory=AUDIO/language
    candidate=directory/(name+".mp3")
    return candidate if language=="en" or playable(candidate) else AUDIO/(name+".mp3")


def playable(path):
    try:
        if path.is_symlink() or path.parent.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=4*1024*1024:
            return False
        with path.open("rb") as stream:
            return bool(stream.read(1))
    except OSError:
        return False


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
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin" if content_type.startswith("text/html") else "no-referrer")
        if download:
            self.send_header("Content-Disposition", f'attachment; filename="{download}"')
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_POST(self):
        token=mode_scope.set(collector.station.get("mode","LOCAL"))
        try:
            self.write_route()
        finally:
            mode_scope.reset(token)

    def write_route(self):
        actions = {"/api/site": operations.save_site, "/api/favorites": operations.save_favorite,
                   "/api/import": operations.import_frame, "/api/collector-rules": collection.save_rules}
        action = actions.get(self.path)
        setup_action = self.path in ("/api/setup/test","/api/setup/save","/api/setup/export")
        audio_action = self.path == "/api/audio-manager"
        if action is None and not setup_action and not audio_action:
            self.send_error(404)
            return
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            self.send_error(403)
            return
        if not setup_action:
            credentials = self.headers.get_all("Authorization", [])
            if (len(credentials) != 1 or not credentials[0].startswith("Bearer ")
                    or not station_config.authorized(credentials[0][7:])):
                self.send_json({"error": "Authorization required"}, 403)
                return
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        if audio_action:
            if not AUDIO_WRITE.acquire(blocking=False):
                self.send_json({"error":"Audio busy"},503)
                return
            try:
                self.write_audio()
            finally:
                AUDIO_WRITE.release()
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 8 * 1024 * 1024:
                self.send_error(413)
                return
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Oczekiwano obiektu JSON")
            if setup_action:
                self.handle_setup(data)
                return
            if mode_scope.get()=="INTERNET" and self.path in ("/api/site","/api/import"):
                raise ValueError("Użyj konfiguracji stacji INTERNET")
            with closing(connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                result = action(db, data)
                if action is operations.import_frame:
                    db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) SELECT hex FROM aircraft_catalog")
                    db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) SELECT hex FROM favorites")
                    collection.import_history(db, time.time())
                elif action is operations.save_favorite and result["enabled"]:
                    db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) VALUES (?)", (result["hex"],))
        except (ValueError, RecursionError):
            self.send_json({"error": "Nieprawidłowe dane lub format importu"}, 400)
            return
        self.send_json(result)

    def write_audio(self):
        try:
            lengths = self.headers.get_all("Content-Length", [])
            if len(lengths) != 1 or self.headers.get("Transfer-Encoding"):
                raise ValueError("Invalid framing")
            size = int(lengths[0])
            if not 0 < size <= 4*((audio_manager.MAX_BYTES+2)//3)+512:
                self.send_json({"error":"MP3 limit 4 MiB"},413)
                return
            body = self.rfile.read(size)
            if len(body) != size:
                raise ValueError("Incomplete body")
            data = json.loads(body)
            if not isinstance(data,dict):
                raise ValueError("Invalid payload")
            result = audio_manager.modify(collector.DB,data)
        except (ValueError, RecursionError):
            self.send_json({"error":"Invalid or unsupported MP3 / request"},400)
            return
        except (OSError, sqlite3.Error):
            self.send_json({"error":"Audio storage unavailable"},503)
            return
        self.send_json(result)

    def handle_setup(self, data):
        if not station_config.authorized(data.get("token")):
            self.send_json({"error":"Nieprawidłowy klucz konfiguracji"},403)
            return
        if not SETUP_QUERY.acquire(blocking=False):
            self.send_json({"error":"Trwa test lub zapis konfiguracji"},503)
            return
        try:
            if self.path=="/api/setup/test":
                result=self.probe(data)
            elif self.path=="/api/setup/export":
                mode=data.get("mode",mode_scope.get())
                if mode not in ("LOCAL","INTERNET"):
                    raise ValueError("Nieznany tryb")
                if mode=="INTERNET" and not Path(collector.database_path(mode)).exists():
                    result={"mode":mode,"ready":False}
                else:
                    with closing(connect(mode)) as db:
                        result=station_config.read(db,collector.FEED if mode=="LOCAL" else "")
            else:
                config=data.get("config")
                if not isinstance(config,dict):
                    raise ValueError("Nieprawidłowy format konfiguracji")
                checked=station_config.validate(config)
                if checked["mode"]=="LOCAL":
                    self.probe(checked)
                else:
                    self.probe({**checked,"site":config.get("site")})
                result=collector.save_configuration(config)
                result=station_config.public(result)
            self.send_json(result)
        except (ValueError,OSError) as error:
            self.send_json({"error":str(error) if isinstance(error,ValueError) else "Brak połączenia z odbiornikiem"},400)
        finally:
            SETUP_QUERY.release()

    @staticmethod
    def probe(data):
        if data.get("mode") == "INTERNET":
            result = collector.INTERNET.read(data)
            return {"count":len(result["aircraft"]),"provider":data["provider"],
                    "sample":[{"hex":p["hex"],"flight":str(p.get("flight") or "").strip()[:16]}
                              for p in result["aircraft"][:8]]}
        return station_config.probe(data)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        token=mode_scope.set(collector.station.get("mode","LOCAL"))
        try:
            self.route()
        except (ConnectionError, TimeoutError):
            return
        finally:
            mode_scope.reset(token)

    def route(self):
        global COMMAND_CACHE
        mode=mode_scope.get() or "LOCAL"
        url = urlsplit(self.path)
        path = url.path
        filename = None
        if path == "/":
            filename = STATIC / "index.html"
        elif path in ("/sw.js", "/manifest.webmanifest"):
            filename = STATIC / path[1:]
        elif path == "/panorama.jpg":
            filename = PANORAMA
        elif re.fullmatch(r"/static/[a-z0-9-]+\.(js|css|svg|jpg)", path):
            filename = STATIC / path.rsplit("/", 1)[1]
        elif (recording:=re.fullmatch(r"/audio/(?:(pl|en)/)?([a-z]+)\.mp3",path)) and recording[2] in AUDIO_NAMES:
            try:
                override=audio_manager.read(collector.DB,recording[1] or "pl",recording[2])
            except (OSError,ValueError,sqlite3.Error):
                self.send_json({"error":"Audio storage unavailable"},503)
                return
            if override is not None:
                self.send_bytes(override,"audio/mpeg")
                return
            filename=audio_path(recording[2],recording[1] or "pl")
        if filename is not None:
            if filename.is_symlink() or (path.startswith("/audio/") and not playable(filename)) or not filename.is_file() or filename.stat().st_size > 4 * 1024 * 1024:
                self.send_error(404)
                return
            content_type = {"mp3":"audio/mpeg","webmanifest":"application/manifest+json"}.get(filename.suffix[1:])
            content_type = content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"
            try:
                body=filename.read_bytes()
            except OSError:
                self.send_error(404);return
            self.send_bytes(body, content_type)
            return
        if path == "/api/export":
            with closing(connect()) as db:
                rows = [dict(row) for row in db.execute(
                    "SELECT * FROM daily WHERE day IN (SELECT DISTINCT day FROM daily ORDER BY day DESC LIMIT 90) ORDER BY day DESC, hex LIMIT 50000"
                )]
            notice = {"source":"adsb.lol","license":PROVIDERS["adsb-lol"]["license"]} if mode=="INTERNET" else {}
            self.send_bytes(json.dumps({"daily": rows, "limit": 50000, "mode":mode, **notice}).encode(),
                            "application/json", download="adsb-history.json")
            return
        if path=="/health":
            result={**status, "mqtt": mqtt.state, "version":station_config.VERSION, "mode":mode}
        elif path == "/api/setup":
            with closing(connect()) as db:
                result = station_config.public(station_config.read(db,collector.FEED if mode=="LOCAL" else ""))
                result["photosEnabled"] = os.getenv("RADAR_PLANESPOTTERS") == "1"
                result["weatherEnabled"] = os.getenv("RADAR_OPEN_METEO") == "1"
                result["panorama"] = PANORAMA.is_file() and PANORAMA.stat().st_size <= 4*1024*1024
        elif path == "/api/version":
            result = {"version":station_config.VERSION,"mode":mode,"planned":station_config.PLANNED}
        elif path=="/api/feed":
            result=collector.current_feed()
            if result is None:
                self.send_json({"error":"Brak aktualnych danych "+("dostawcy" if mode=="INTERNET" else "odbiornika")}, 503)
                return
        elif re.fullmatch(r"/aircraft-db/aircraft/[0-9a-f]{6}", path):
            result=lookup(path.rsplit("/", 1)[1])
            if result and "flags" in result:
                result = {**result, "military": military_flag(result["flags"])}
            if result is None:
                self.send_json({"error":"Brak metadanych"}, 404)
                return
        elif path == "/api/profile":
            with closing(connect()) as db:
                result = collection.profile(db)
        elif path == "/api/collector-rules":
            with closing(connect()) as db:
                result = collection.rules(db)
        elif path == "/api/collector-ranking":
            if not RANKING_QUERY.acquire(timeout=3):
                self.send_json({"error":"Ranking jest przeliczany"},503)
                return
            try:
                query = parse_qs(url.query)
                with closing(connect()) as db, db:
                    result = collection.ranking(db,time.time(),collector.TZ,
                                                query.get("metric",["airframes"])[0],
                                                query.get("group",[None])[0],query.get("label",[None])[0],
                                                int(query.get("page",["1"])[0]),
                                                query.get("view",[None])[0],int(query.get("size",["10"])[0]))
            except ValueError:
                self.send_json({"error":"Nieprawidłowa grupa, strona lub miara rankingu"},400)
                return
            finally:
                RANKING_QUERY.release()
        elif path == "/api/radar-trails":
            with closing(connect()) as db:
                result = command_summary.trails(db,(collector.current_feed() or {}).get("aircraft",[]))
        elif path == "/api/radar-summary":
            with COMMAND_QUERY:
                now = time.time()
                cached = COMMAND_CACHE[1]
                if (cached is None or now-COMMAND_CACHE[0]>=25 or cached.get("config") is not collector.station
                        or (cached["receiver"]["last_success"] is None and status["last_success"] is not None)):
                    with closing(connect()) as db:
                        COMMAND_CACHE = (now,{**command_summary.summary(db,collector.TZ,{**status,"mqtt":mqtt.state},now,mode), "config":collector.station})
                result = {**{k:v for k,v in COMMAND_CACHE[1].items() if k!="config"},"receiver":{**status,"mqtt":mqtt.state}}
                if mode=="INTERNET":
                    provider=collector.station.get("provider","adsb-lol")
                    result["source_state"]=collector.internet_state(now)
                    result["schedule"]={"at":now,"due":collector.quota_deadline(provider),
                                        "interval":collector.INTERNET.providers[provider].period}
        elif path == "/api/site":
            with closing(connect()) as db:
                result = operations.site(db)
        elif path == "/api/screensaver":
            day = datetime.now(collector.TZ).date().isoformat()
            with closing(connect()) as db:
                location = operations.site(db)
                site_set = db.execute("SELECT 1 FROM receiving_site WHERE singleton=1").fetchone()
                detected = db.execute("SELECT count(*) FROM daily WHERE day=? AND hex!='000000'", (day,)).fetchone()[0]
            result = {"day": day, "detected": detected, "timezone": collector.TZ_NAME,
                      "weather_location": {key: round(location[key], 2) for key in ("lat", "lon")} if site_set else None}
        elif path == "/api/favorites":
            with closing(connect()) as db:
                result = [r[0] for r in db.execute("SELECT hex FROM favorites ORDER BY hex")]
        elif path == "/api/coverage":
            with closing(connect()) as db:
                result = operations.coverage(db)
        elif path in ("/api/audio","/api/audio-manager"):
            language=parse_qs(url.query).get("lang",["pl"])[0]
            if language not in ("pl","en"):
                self.send_json({"error":"Nieznany język nagrań"},400)
                return
            try:
                custom=audio_manager.names(collector.DB,language)
            except (OSError,ValueError,sqlite3.Error):
                self.send_json({"error":"Audio storage unavailable"},503)
                return
            sources={key: "custom" if key in custom else "compatibility" if playable(audio_path(key,language)) else "missing" for key in AUDIO_NAMES}
            result=[key for key in AUDIO_NAMES if sources[key]!="missing"] if path=="/api/audio" else sources
        elif path=="/api/days":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT day,count(*) AS aircraft FROM daily GROUP BY day ORDER BY day DESC LIMIT 90")]
        elif path=="/api/aircraft":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT * FROM daily ORDER BY last DESC LIMIT 100")]
        elif path=="/api/live":
            result=(collector.current_feed() or {}).get("aircraft", [])
        elif path=="/api/flight-route":
            query=parse_qs(url.query)
            code,ticket=(query.get(key,[""])[0] for key in ("hex","session"))
            call=flight_routes.callsign(query.get("callsign",[""])[0])
            if not flight_routes.HEX.fullmatch(code) or not re.fullmatch(r"[0-9]{1,14}-[0-9]{1,12}",ticket) or not call:
                self.send_json({"error":"Nieprawidłowa obserwacja"},400)
                return
            plane=next((p for p in (collector.current_feed() or {}).get("aircraft",[]) if p["hex"]==code
                        and p["route_session"]==ticket and flight_routes.callsign(p.get("flight"))==call),None)
            if plane is None:
                self.send_json({"error":"Obserwacja wygasła lub zmienił się callsign"},404)
                return
            result=ROUTES.lookup(plane)
        elif path=="/api/gallery":
            try:
                with closing(connect()) as db:
                    result = visual_data.gallery(db, parse_qs(url.query))
            except ValueError:
                self.send_json({"error":"Nieprawidłowa strona"}, 400)
                return
        elif path=="/api/visual-map":
            query = parse_qs(url.query)
            band = {"all":(None,None),"low":(None,3000),"middle":(3000,8000),"high":(8000,None)}
            limits = band.get(query.get("band",["all"])[0])
            key = (query.get("period", ["24h"])[0], query.get("mode", ["density"])[0],
                   query.get("category", ["all"])[0])
            if key[0] not in visual_data.PERIODS or key[1] not in ("density","tracks") or limits is None or key[2] not in ("all","civil","military","rescue","cargo","helicopter","other"):
                self.send_json({"error":"Nieprawidłowy okres lub tryb"}, 400)
                return
            cache_key = (collector.database_path(mode_scope.get()),*key,*limits)
            if not MAP_QUERY.acquire(blocking=False):
                self.send_json({"error":"Mapa jest już przeliczana"}, 503)
                return
            try:
                now = time.time()
                cached = MAP_CACHE.get(cache_key)
                if cached and now-cached[0]<60:
                    result = cached[1]
                else:
                    with closing(connect()) as db:
                        result = visual_data.map_history(db,key[0],key[1],now,*limits,key[2])
                    MAP_CACHE[cache_key] = (now,result)
                    MAP_CACHE.move_to_end(cache_key)
                    if len(MAP_CACHE)>4:
                        MAP_CACHE.popitem(last=False)
            finally:
                MAP_QUERY.release()
        elif path=="/api/records" and "period" in parse_qs(url.query):
            try:
                with closing(connect()) as db:
                    result = visual_data.records(db, parse_qs(url.query)["period"][0], collector.TZ, time.time())
            except ValueError:
                self.send_json({"error":"Nieprawidłowy okres"}, 400)
                return
        elif path=="/api/records":
            with closing(connect()) as db:
                result={key:[dict(r) for r in db.execute("SELECT * FROM daily WHERE "+col+" IS NOT NULL ORDER BY "+col+" "+order+" LIMIT 10")] for key,col,order in [("highest","max_alt_ft","DESC"),("lowest","min_alt_ft","ASC"),("fastest","max_speed_kt","DESC")]}
                result.update(operations.extra_records(db))
        elif path=="/api/summaries":
            with closing(connect()) as db:
                result = operations.summaries(db)
        elif path=="/api/collection":
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("""WITH stats AS (
                    SELECT hex,min(first) first,max(last) last,count(*) days,
                           max(max_alt_ft) max_alt_ft,max(max_speed_kt) max_speed_kt
                    FROM daily GROUP BY hex
                ), ids AS (
                    SELECT hex FROM stats UNION SELECT hex FROM aircraft_catalog
                    UNION SELECT hex FROM favorites
                )
                SELECT ids.hex,COALESCE(c.first,s.first) first,max(COALESCE(c.last,0),COALESCE(s.last,0)) last,
                    s.days,s.max_alt_ft,s.max_speed_kt,coalesce(nullif(c.registration,''),i.registration) registration,
                    coalesce(nullif(c.model,''),CASE WHEN aircraft_type(c.type)='' OR aircraft_type(c.type)=aircraft_type(i.type) THEN i.model END) model,
                    coalesce(nullif(aircraft_type(c.type),''),aircraft_type(i.type)) type,c.military,
                    coalesce(flights.sessions,c.visits,0) visits,
                    f.hex IS NOT NULL favorite
                FROM ids LEFT JOIN stats s USING(hex) LEFT JOIN aircraft_catalog c USING(hex)
                LEFT JOIN favorites f USING(hex) LEFT JOIN aircraft_identity i USING(hex)
                LEFT JOIN collection_sessions flights USING(hex) ORDER BY favorite DESC,last DESC LIMIT 1000""")]
        elif path in ("/api/intelligence","/api/replay-search","/api/sessions","/api/replay-export",
                      "/api/traffic-replay","/api/antenna-history","/api/station","/api/identification"):
            query=parse_qs(url.query)
            param=lambda key,default="": query.get(key,[default])[0]
            now=time.time()
            try:
                with closing(connect()) as db:
                    if path=="/api/intelligence":
                        days=int(param("days","7"))
                        if days not in (1,7,30): raise ValueError()
                        result=intelligence.period_stats(db,now,collector.TZ,days)
                    elif path=="/api/identification":
                        result=collection.identification_report(db,now,mode,collector.metadata.enabled(),int(param("page","1")))
                    elif path=="/api/station":
                        result={**intelligence.diagnostics(collector.database_path(mode)),**status,
                                "mqtt":mqtt.state,"sqlite":"ok","retention_days":min(30,collector.RETENTION_DAYS or 30) if mode_scope.get()=="INTERNET" else collector.RETENTION_DAYS,
                                "max_db_mib":collector.MAX_DB_BYTES//1048576}
                        db.execute("SELECT 1 FROM daily LIMIT 1").fetchone()
                    elif path=="/api/antenna-history":
                        days=int(param("days","7"))
                        if days not in (1,7,30): raise ValueError()
                        result=intelligence.antenna(db,now,days)
                    elif path=="/api/replay-search":
                        result=intelligence.search(db,param("q"))
                    elif path=="/api/traffic-replay":
                        result=intelligence.traffic(db,int(param("end",str(int(now)))),now)
                    else:
                        code=param("hex")
                        start=int(param("start")) if param("start") else None
                        result=intelligence.sessions(db,code,param("day"),collector.TZ,now,start)
                        if path=="/api/replay-export":
                            if start is None or not result: raise ValueError()
                            fmt=param("format")
                            body=intelligence.export(result,code,fmt)
                            self.send_bytes(body,"application/xml",download=f"{code}-{start}.{fmt}")
                            return
            except (ValueError,OverflowError):
                self.send_json({"error":"Nieprawidłowy okres, identyfikator lub format"},400)
                return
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
    threading.Thread(target=collector.enrich_catalog, daemon=True).start()
    mqtt.start()
    Server(("0.0.0.0", 8090), Handler).serve_forever()
