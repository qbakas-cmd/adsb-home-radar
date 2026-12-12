"""Experimental read-only ADS-B collector; no changes to upstream receiver."""
import math
import json
import os
import re
import sqlite3
import time
import threading
from contextvars import ContextVar
from pathlib import Path
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from contextlib import closing
import operations
import collection
import visual_data
import metadata
import identification
from aircraft_countries import classify, name as country_name
import station_config
from flight_routes import ObservationIndex
from receiver_sources import LocalSource
from internet_sources import AdsbLol, InternetCache, PROVIDERS, PollPending, SourceUnavailable, selection
DB=os.environ.get("RADAR_DB","/data/history.sqlite")
FEED=os.environ.get("RADAR_FEED","")
TZ_NAME = os.environ.get("TZ") or "UTC"
TZ = timezone.utc if TZ_NAME == "UTC" else ZoneInfo(TZ_NAME)
status={"last_success":None,"error":"Oczekiwanie na odbiornik","aircraft":0,"positioned":0,"positions_paused":False}
station={"feed":FEED,"timezone":TZ_NAME,"mode":"LOCAL"}
mode_scope=ContextVar("observation_mode",default=None)
source_lock=threading.RLock()
INTERNET_KEEP=600
MAX_DB_BYTES=int(os.environ.get("RADAR_MAX_DB_MB","512"))*1024*1024
RETENTION_DAYS=max(0,int(os.environ.get("RADAR_POSITION_DAYS","0")))
feed={"aircraft":[]}
live=[]
observations=ObservationIndex()
def database_path(mode):
    return str(Path(DB).with_name(Path(DB).stem+"-internet.sqlite")) if mode=="INTERNET" else DB


def connect(mode=None):
    selected=mode or mode_scope.get() or station.get("mode","LOCAL")
    db=sqlite3.connect(database_path(selected),timeout=10)
    db.row_factory=sqlite3.Row
    identification.register_sql(db)
    return db
def init_database(mode):
    with closing(connect(mode)) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS daily (
        day TEXT NOT NULL, hex TEXT NOT NULL, first REAL NOT NULL, last REAL NOT NULL,
        callsign TEXT, max_alt_ft REAL, min_alt_ft REAL, max_speed_kt REAL,
        PRIMARY KEY(day,hex))""")
        db.execute("""CREATE TABLE IF NOT EXISTS positions (bucket INTEGER, hex TEXT, lat REAL, lon REAL, alt_ft REAL, speed_kt REAL, PRIMARY KEY(bucket,hex)) WITHOUT ROWID""")
        db.execute("CREATE INDEX IF NOT EXISTS positions_hex ON positions(hex,bucket)")
        db.execute("""CREATE TABLE IF NOT EXISTS receiver_minutes (
            minute INTEGER PRIMARY KEY, flags INTEGER NOT NULL)""")
        operations.init(db)
        visual_data.init(db)
        collection.init(db)
        station_config.init(db)
        if mode=="INTERNET":
            db.execute("CREATE TABLE IF NOT EXISTS latest_snapshot (id INTEGER PRIMARY KEY CHECK(id=1), source TEXT, fetched REAL, payload TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS source_license (provider TEXT PRIMARY KEY, license TEXT NOT NULL)")
            db.execute("INSERT OR IGNORE INTO source_license VALUES (?,?)",
                       ("adsb.lol",PROVIDERS["adsb-lol"]["license"]))


def init():
    init_database("LOCAL")
    with closing(connect("LOCAL")) as db:
        mode = station_config.active_mode(db)
    if mode=="INTERNET":
        init_database(mode)
    with closing(connect(mode)) as db:
        configured = station_config.read(db,FEED if mode=="LOCAL" else "")
    if configured.get("mode") != mode:
        with closing(connect("LOCAL")) as db:
            configured = station_config.read(db,FEED)
    configure(configured)


def quota_deadline(provider):
    with closing(connect("LOCAL")) as db:
        row=db.execute("SELECT due FROM source_quota WHERE provider=?",(provider,)).fetchone()
        return row[0] if row else 0


def save_quota_deadline(provider, due):
    with closing(connect("LOCAL")) as db, db:
        db.execute("INSERT OR REPLACE INTO source_quota VALUES (?,?)",(provider,due))


INTERNET = InternetCache({"adsb-lol":AdsbLol()},quota_deadline,save_quota_deadline)


def save_configuration(payload):
    mode=payload["mode"]
    with source_lock:
        if mode=="INTERNET":
            init_database(mode)
        with closing(connect(mode)) as db, db:
            config = station_config.save(db,payload)
        with closing(connect("LOCAL")) as db, db:
            station_config.set_mode(db,mode)
        configure(config)
        return config


def configure(config):
    global station,TZ,TZ_NAME,live,feed,observations
    TZ_NAME=config["timezone"]
    TZ=timezone.utc if TZ_NAME=="UTC" else ZoneInfo(TZ_NAME)
    if config.get("mode","LOCAL") != station.get("mode","LOCAL") or config.get("feed") != station.get("feed") or config.get("site") != station.get("site") or config.get("radius") != station.get("radius") or config.get("provider") != station.get("provider"):
        live=[]
        feed={"aircraft":[]}
        observations=ObservationIndex()
        status.update(last_success=None,error="Oczekiwanie na dane",aircraft=0,positioned=0,positions_paused=False,
                      messages=None,message_rate=None,source_failure=None,sources={"local":None,"internet":None})
        if config.get("mode")=="INTERNET":
            restore_snapshot(config)
    station=config
def snapshot_key(config):
    return json.dumps(selection(config),separators=(",",":"))


def restore_snapshot(config):
    global feed,live
    with closing(connect("INTERNET")) as db:
        row=db.execute("SELECT fetched,payload FROM latest_snapshot WHERE id=1 AND source=?",
                       (snapshot_key(config),)).fetchone()
    if row and 0<=time.time()-row["fetched"]<INTERNET_KEEP:
        live=json.loads(row["payload"])
        feed={"aircraft":live,"now":row["fetched"],"snapshot_at":row["fetched"],"mode":"INTERNET"}
        status.update(last_success=row["fetched"],aircraft=len(live),positioned=len(live),error=None)


def internet_state(now=None):
    now=time.time() if now is None else now
    last=status.get("last_success")
    age=max(0,now-last) if last is not None else None
    failure=status.get("source_failure")
    if failure:
        return failure
    if age is None:
        return "first"
    if age>220:
        return "stale"
    return "empty" if not feed["aircraft"] else "online"


def number(v):
    return v if type(v) in (int,float) and math.isfinite(v) else None
def current_feed():
    last = status["last_success"]
    if mode_scope.get() not in (None,station.get("mode","LOCAL")):
        return None
    if station.get("mode")=="INTERNET":
        visible=bool(last and time.time()-last<INTERNET_KEEP)
        return {**feed,"aircraft":feed["aircraft"] if visible else [],"mode":"INTERNET",
                "source_state":internet_state(),"stale":visible and (bool(status.get("source_failure")) or time.time()-last>220)}
    return feed if last and time.time()-last<40 else None


FIELDS = ("hex", "flight", "lat", "lon", "track", "alt_baro", "alt_geom",
          "gs", "seen", "seen_pos", "dbFlags", "category", "squawk", "t", "r",
          "desc", "baro_rate", "geom_rate", "nav_heading", "rssi",
          "ias", "tas", "mach", "true_heading", "mag_heading", "oat", "tat", "wd", "ws",
          "emergency", "version", "nic", "nac_p", "sil", "sil_type", "messages", "type")


def valid_position(plane):
    lat, lon, age = (number(plane.get(key)) for key in ("lat", "lon", "seen_pos"))
    return None not in (lat, lon, age) and -90 <= lat <= 90 and -180 <= lon <= 180 and 0 <= age <= 30


def ingest(data, now, trim=False, mode="LOCAL"):
    origin_key = mode.lower()
    global live, feed
    raw = data["aircraft"]
    if not isinstance(raw, list) or len(raw) > 5000:
        raise ValueError("Invalid aircraft list")
    observed = datetime.fromtimestamp(now, TZ)
    day = observed.date().isoformat()
    source_time = number(data.get("now"))
    observation_clock = min(now, source_time) if source_time is not None else now
    # The Internet adapter already includes provider latency in seen_pos.
    position_clock = now if mode=="INTERNET" else observation_clock
    rows, positions, snapshot, detected = [], [], [], {}
    for aircraft in raw:
        if not isinstance(aircraft, dict) or aircraft.get("demo") is True:
            continue
        hex_code = str(aircraft.get("hex", "")).strip().lower()
        seen = number(aircraft.get("seen"))
        if hex_code == "000000" or not re.fullmatch("[0-9a-f]{6}", hex_code) or seen is None or not 0 <= seen <= 60:
            continue
        seen_at = observation_clock - seen if source_time is not None else now
        if seen_at < now - 60 or (source_time is not None and source_time > now + 60):
            continue
        item = {}
        for key in FIELDS:
            value = aircraft.get(key)
            if isinstance(value, str):
                item[key] = value[:160]
            elif number(value) is not None:
                item[key] = value
        item.update(hex=hex_code, flight=identification.callsign(item.get("flight")),
                    t=identification.aircraft_type(item.get("t")), seen_at=seen_at)
        # Keep the freshest copy; break ties by usable position and identity.
        def priority(plane):
            return (plane["seen_at"], valid_position(plane), bool(plane["flight"]), bool(plane["t"]))
        current = detected.get(hex_code)
        if current is None or priority(item) > priority(current):
            detected[hex_code] = item
    for hex_code, item in detected.items():
        seen_at = item["seen_at"]
        local = datetime.fromtimestamp(seen_at, TZ)
        alt, speed = number(item.get("alt_baro")), number(item.get("gs"))
        rows.append((local.date().isoformat(), hex_code, seen_at, seen_at, item["flight"], alt, alt, speed))
        if not valid_position(item):
            continue
        lat, lon, age = (number(item.get(key)) for key in ("lat", "lon", "seen_pos"))
        position_at = position_clock - age
        if position_at >= now - 30:
            positions.append((int(now//30)*30, hex_code, lat, lon, alt, speed))
        item["position_at"] = round(position_at, 2)
        item["received_at"] = now
        item["observation_source"] = origin_key
        if mode=="INTERNET":
            item.pop("rssi",None)
            item.pop("messages",None)
            item["provider"]=station["provider"]
        snapshot.append(item)
    with closing(connect(mode)) as db, db:
        db.executemany("""INSERT INTO daily VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(day,hex) DO UPDATE SET last=max(daily.last,excluded.last),first=min(daily.first,excluded.first),
        callsign=CASE WHEN excluded.last>=daily.last AND excluded.callsign!='' THEN excluded.callsign ELSE daily.callsign END,
        max_alt_ft=CASE WHEN excluded.max_alt_ft IS NULL THEN daily.max_alt_ft ELSE max(COALESCE(daily.max_alt_ft,excluded.max_alt_ft),excluded.max_alt_ft) END,
        min_alt_ft=CASE WHEN excluded.min_alt_ft IS NULL THEN daily.min_alt_ft ELSE min(COALESCE(daily.min_alt_ft,excluded.min_alt_ft),excluded.min_alt_ft) END,
        max_speed_kt=CASE WHEN excluded.max_speed_kt IS NULL THEN daily.max_speed_kt ELSE max(COALESCE(daily.max_speed_kt,excluded.max_speed_kt),excluded.max_speed_kt) END""", rows)
        allocated = db.execute("PRAGMA page_count").fetchone()[0]
        reusable = db.execute("PRAGMA freelist_count").fetchone()[0]
        page_size = db.execute("PRAGMA page_size").fetchone()[0]
        paused = (allocated - reusable) * page_size >= MAX_DB_BYTES
        reception_minute(db, now, 4 if paused else 1)
        if not paused:
            db.executemany("INSERT OR IGNORE INTO positions VALUES(?,?,?,?,?,?)", positions)
        collection.detect(db, detected.values(), TZ)
        visual_data.annotate(db, detected.values())
        for plane in snapshot:
            registered, _, _ = classify(plane.get("r"), plane["hex"])
            if registered:
                plane["country_code"] = registered
                plane["country"] = country_name(registered)
        fresh_positions = [plane for plane in snapshot if plane["position_at"] >= now - 30]
        operations.observe(db, fresh_positions, now, day, observed.hour, coverage_enabled=mode=="LOCAL")
        visual_data.queue(db, rows)
        if snapshot and mode=="LOCAL":
            origin = operations.site(db)
            collection.award_range(db, origin, collection.receiver_peak(db, origin), now)
        retention = RETENTION_DAYS if mode=="LOCAL" else min(RETENTION_DAYS or 30,30)
        if mode=="INTERNET":
            db.execute("INSERT OR REPLACE INTO latest_snapshot VALUES (1,?,?,?)",
                       (snapshot_key(station),now,json.dumps(snapshot,allow_nan=False,separators=(",",":"))))
        if trim and retention:
            db.execute("DELETE FROM positions WHERE bucket IN (SELECT DISTINCT bucket FROM positions WHERE bucket < ? ORDER BY bucket LIMIT 120)", (int(now)-retention*86400,))
    prior_time = status.get("last_success")
    previous_messages = status.get("messages")
    current_messages = number(data.get("messages"))
    rate = (current_messages-previous_messages)/(now-prior_time) if (prior_time is not None and now>prior_time and previous_messages is not None and current_messages is not None and current_messages>=previous_messages) else None
    observations.attach(snapshot,now)
    live = snapshot
    feed = {"aircraft": snapshot, "messages": number(data.get("messages")), "now": now, "mode":mode}
    if mode=="INTERNET":
        feed["snapshot_at"]=now
    status.update(last_success=now, error=None, source_failure=None, aircraft=len(rows), positioned=len(snapshot),
                  messages=feed["messages"], message_rate=round(rate,1) if rate is not None else None, positions_paused=paused,
                  sources={key:({"aircraft":len(rows),"positioned":len(snapshot),"last_success":now} if key==origin_key else None) for key in ("local","internet")})


def enrich_catalog():
    turn = 0
    while True:
        try:
            now = int(time.time())
            mode=station.get("mode","LOCAL")
            current = [p["hex"] for p in (current_feed() or {}).get("aircraft", [])] if turn % 2 == 0 else []
            with closing(connect(mode)) as db, db:
                pending = collection.sync(db, now)
            with closing(connect(mode)) as db:
                code = visual_data.next_identity(db, current, now) if metadata.available() else None
            if code:
                result = metadata.lookup(code)
                with closing(connect(mode)) as db, db:
                    visual_data.write_identity(db, code, result, now)
                    if result:
                        collection.queue(db, (code,))
                turn += 1
                time.sleep(2 if metadata.PUBLIC else .65)
            else:
                time.sleep(.65 if pending else 10)
        except (sqlite3.Error, OSError):
            time.sleep(10)


def reception_minute(db, now, flag):
    db.execute("""INSERT INTO receiver_minutes VALUES (?,?)
        ON CONFLICT(minute) DO UPDATE SET flags=flags|excluded.flags WHERE flags&excluded.flags=0""",
        (int(now)//60, flag))
    if int(now)//60 % 60 == 0:
        db.execute("DELETE FROM receiver_minutes WHERE minute<?", (int(now)//60-2880,))


def collect():
    last_trim = {"LOCAL":0,"INTERNET":0}
    while True:
        try:
            config=station
            mode=config.get("mode","LOCAL")
            if mode=="INTERNET":
                snapshot=INTERNET.read(config)
                with source_lock:
                    if station is config and status["last_success"] != snapshot["fetched"]:
                        now=snapshot["fetched"]
                        trim=now-last_trim[mode]>=600
                        ingest(snapshot,now,trim,mode)
                        if trim:
                            last_trim[mode]=now
                time.sleep(10)
                continue
            if not config.get("feed"):
                status.update(error="Skonfiguruj źródło LOCAL")
                time.sleep(2)
                continue
            try:
                payload=LocalSource(config["feed"]).read()
            except (ValueError, OSError):
                try:
                    with closing(connect(mode)) as db, db:
                        reception_minute(db, time.time(), 2)
                except sqlite3.Error:
                    pass
                raise
            with source_lock:
                if config is not station:
                    continue
                now=time.time()
                trim = now - last_trim[mode] >= 600
                ingest(payload, now, trim)
                if trim:
                    last_trim[mode] = now
        except PollPending:
            pass
        except Exception as error:
            if config is station:
                if mode=="INTERNET":
                    kind="write" if isinstance(error,sqlite3.Error) else getattr(error,"kind","connection")
                    if kind=="connection":
                        try:
                            with closing(connect(mode)) as db, db:
                                reception_minute(db,time.time(),2)
                        except sqlite3.Error:
                            pass
                    status["source_failure"]=kind
                status["error"]=str(error) if isinstance(error,ValueError) else type(error).__name__
        time.sleep(10)

