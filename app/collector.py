"""Experimental read-only ADS-B collector; no changes to upstream receiver."""
import math
import os
import re
import sqlite3
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from contextlib import closing
import operations
import collection
import visual_data
import metadata
from aircraft_countries import classify, name as country_name
import station_config
from flight_routes import ObservationIndex
from receiver_sources import LocalSource
DB=os.environ.get("RADAR_DB","/data/history.sqlite")
FEED=os.environ.get("RADAR_FEED","")
TZ_NAME = os.environ.get("TZ") or "UTC"
TZ = timezone.utc if TZ_NAME == "UTC" else ZoneInfo(TZ_NAME)
status={"last_success":None,"error":"Oczekiwanie na odbiornik","aircraft":0,"positioned":0,"positions_paused":False}
station={"feed":FEED,"timezone":TZ_NAME}
MAX_DB_BYTES=int(os.environ.get("RADAR_MAX_DB_MB","512"))*1024*1024
RETENTION_DAYS=max(0,int(os.environ.get("RADAR_POSITION_DAYS","0")))
feed={"aircraft":[]}
live=[]
observations=ObservationIndex()
def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    return db
def init():
    with closing(connect()) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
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
        configure(station_config.read(db,FEED))


def configure(config):
    global station,TZ,TZ_NAME
    TZ_NAME=config["timezone"]
    TZ=timezone.utc if TZ_NAME=="UTC" else ZoneInfo(TZ_NAME)
    station=config
def number(v):
    return v if type(v) in (int,float) and math.isfinite(v) else None
def current_feed():
    last = status["last_success"]
    return feed if last and time.time() - last < 40 else None


FIELDS = ("hex", "flight", "lat", "lon", "track", "alt_baro", "alt_geom",
          "gs", "seen", "seen_pos", "dbFlags", "category", "squawk", "t", "r",
          "desc", "baro_rate", "geom_rate", "nav_heading", "rssi",
          "ias", "tas", "mach", "true_heading", "mag_heading", "oat", "tat", "wd", "ws",
          "emergency", "version", "nic", "nac_p", "sil", "sil_type", "messages", "type")


def ingest(data, now, trim=False):
    global live, feed
    raw = data["aircraft"]
    if not isinstance(raw, list) or len(raw) > 5000:
        raise ValueError("Invalid aircraft list")
    observed = datetime.fromtimestamp(now, TZ)
    day = observed.date().isoformat()
    rows, positions, snapshot = [], [], []
    for aircraft in raw:
        if not isinstance(aircraft, dict) or aircraft.get("demo") is True:
            continue
        hex_code = str(aircraft.get("hex", "")).lower()
        seen = number(aircraft.get("seen"))
        if hex_code == "000000" or not re.fullmatch("[0-9a-f]{6}", hex_code) or seen is None or not 0 <= seen <= 60:
            continue
        alt = number(aircraft.get("alt_baro"))
        callsign = str(aircraft.get("flight") or "").strip()[:16]
        speed = number(aircraft.get("gs"))
        rows.append((day, hex_code, now, now, callsign, alt, alt, speed))
        lat, lon, age = (number(aircraft.get(key)) for key in ("lat", "lon", "seen_pos"))
        if None in (lat, lon, age) or not (-90 <= lat <= 90 and -180 <= lon <= 180 and 0 <= age <= 30):
            continue
        positions.append((int(now//30)*30, hex_code, lat, lon, alt, speed))
        item = {}
        for key in FIELDS:
            value = aircraft.get(key)
            if isinstance(value, str):
                item[key] = value[:160]
            elif number(value) is not None:
                item[key] = value
        item["hex"] = hex_code
        item["observation_source"] = "local"
        snapshot.append(item)
    with closing(connect()) as db, db:
        db.executemany("""INSERT INTO daily VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(day,hex) DO UPDATE SET last=excluded.last,
        callsign=COALESCE(NULLIF(excluded.callsign,''),daily.callsign),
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
        visual_data.annotate(db, snapshot)
        for plane in snapshot:
            registered, _, _ = classify(plane.get("r"), plane["hex"])
            if registered:
                plane["country_code"] = registered
                plane["country"] = country_name(registered)
        operations.observe(db, snapshot, now, day, observed.hour)
        visual_data.queue(db, rows)
        collection.detect(db, rows, now, observed.hour)
        if snapshot:
            origin = operations.site(db)
            collection.award_range(db, origin, collection.receiver_peak(db, origin), now)
        if trim and RETENTION_DAYS:
            db.execute("DELETE FROM positions WHERE bucket IN (SELECT DISTINCT bucket FROM positions WHERE bucket < ? ORDER BY bucket LIMIT 120)", (int(now)-RETENTION_DAYS*86400,))
    prior_time = status.get("last_success")
    previous_messages = status.get("messages")
    current_messages = number(data.get("messages"))
    rate = (current_messages-previous_messages)/(now-prior_time) if (prior_time is not None and now>prior_time and previous_messages is not None and current_messages is not None and current_messages>=previous_messages) else None
    observations.attach(snapshot,now)
    live = snapshot
    feed = {"aircraft": snapshot, "messages": number(data.get("messages")), "now": now}
    status.update(last_success=now, error=None, aircraft=len(rows), positioned=len(snapshot),
                  messages=feed["messages"], message_rate=round(rate,1) if rate is not None else None, positions_paused=paused,
                  sources={"local":{"aircraft":len(rows),"positioned":len(snapshot),"last_success":now},"internet":None})


def enrich_catalog():
    turn = 0
    while True:
        try:
            now = int(time.time())
            current = [p["hex"] for p in (current_feed() or {}).get("aircraft", [])] if turn % 2 == 0 else []
            with closing(connect()) as db, db:
                pending = collection.sync(db, now)
            with closing(connect()) as db:
                code = visual_data.next_identity(db, current, now) if metadata.enabled() else None
            if code:
                result = metadata.lookup(code)
                with closing(connect()) as db, db:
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
    last_trim = 0
    while True:
        try:
            config=station
            if not config.get("feed"):
                status.update(error="Skonfiguruj źródło LOCAL")
                time.sleep(2)
                continue
            try:
                payload=LocalSource(config["feed"]).read()
            except (ValueError, OSError):
                try:
                    with closing(connect()) as db, db:
                        reception_minute(db, time.time(), 2)
                except sqlite3.Error:
                    pass
                raise
            if config is not station:
                continue
            now=time.time()
            trim = now - last_trim >= 600
            ingest(payload, now, trim)
            if trim:
                last_trim = now
        except Exception as error:
            status.update(error=str(error) if isinstance(error,ValueError) else type(error).__name__)
        time.sleep(10)

