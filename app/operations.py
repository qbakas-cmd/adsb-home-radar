"""Shared aircraft catalog, receiver geometry and migration from the frame."""
import math
import re
from datetime import date

HEX = re.compile(r"[0-9a-f]{6}")
DEFAULT_SITE = (0, 0, 0)


def record_schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS verified_reception (lat REAL, lon REAL, km REAL NOT NULL,
        PRIMARY KEY(lat,lon)) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS range_fix (observed REAL, hex TEXT, lat REAL, lon REAL,
        alt_ft REAL, source TEXT, nic INTEGER, nac_p INTEGER, sil INTEGER, rssi REAL,
        PRIMARY KEY(observed,hex)) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS observation_summary (
        day TEXT, hex TEXT, callsign TEXT, distance_km REAL, slow_kt REAL, hour INTEGER,
        heading TEXT, airline TEXT, route TEXT, PRIMARY KEY(day,hex)) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS range_record (
        day TEXT, observed REAL, hex TEXT, callsign TEXT, distance_km REAL NOT NULL,
        PRIMARY KEY(day,observed)) WITHOUT ROWID""")


def distance_km(lat, lon, other_lat, other_lon):
    a, b = map(math.radians, (lat, other_lat))
    delta = math.radians(other_lon-lon)
    h = math.sin((b-a)/2)**2 + math.cos(a)*math.cos(b)*math.sin(delta/2)**2
    return 12742*math.asin(math.sqrt(max(0,min(1,h))))


def impossible_jump(a, b, seconds):
    # Allow for position uncertainty and for speeds above those typical of transport aircraft.
    return distance_km(a["lat"],a["lon"],b["lat"],b["lon"]) > 8 + seconds*.75


def range_evidence(db, row):
    observed = row["observed"]
    live = db.execute("SELECT lat,lon,alt_ft,source,nic,nac_p,sil,rssi FROM range_fix WHERE observed=? AND hex=?",
                      (observed,row["hex"])).fetchone()
    bucket = int(observed)//30*30
    samples = [dict(p) for p in db.execute("""SELECT bucket,lat,lon,alt_ft FROM positions
        WHERE hex=? AND bucket BETWEEN ? AND ? ORDER BY bucket""",(row["hex"],bucket-90,bucket+90))]
    evidence = dict(live) if live else next((p for p in samples if p["bucket"]==bucket),None)
    if evidence is None:
        return {"quality":"unknown"}
    if not live:
        origin = site(db)
        derived=distance_km(origin["lat"],origin["lon"],evidence["lat"],evidence["lon"])
        if abs(row["distance_km"]-derived) > .05:
            return {"quality":"unknown"}
    others = [p for p in samples if p["bucket"]!=bucket]
    # Check nearby samples in both directions. A single position has no continuity evidence.
    before = next((p for p in reversed(others) if p["bucket"]<bucket),None)
    after = next((p for p in others if p["bucket"]>bucket),None)
    adjacent = [p for p in (before,after) if p is not None]
    jumps = [impossible_jump(evidence,p,abs(p["bucket"]-bucket)+30) for p in adjacent]
    if jumps and all(jumps):
        quality = "suspect"
    elif jumps and not any(jumps):
        quality = "consistent"
    else:
        quality = "unknown"
    return {**evidence,"quality":quality}


def save_summary(db, rows):
    db.executemany("""INSERT INTO observation_summary VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(day,hex) DO UPDATE SET
          callsign=COALESCE(NULLIF(excluded.callsign,''),callsign),
          distance_km=COALESCE(min(distance_km,excluded.distance_km),distance_km,excluded.distance_km),
          slow_kt=COALESCE(min(slow_kt,excluded.slow_kt),slow_kt,excluded.slow_kt),
          hour=COALESCE(hour,excluded.hour),
          heading=COALESCE(NULLIF(heading,''),excluded.heading),
          airline=COALESCE(NULLIF(airline,''),excluded.airline),
          route=COALESCE(NULLIF(route,''),excluded.route)""", rows)


def extra_records(db):
    keys = {"closest": "distance_km", "slowest": "slow_kt"}
    return {key: [dict(row) for row in db.execute(
        f"SELECT * FROM observation_summary WHERE {column} IS NOT NULL ORDER BY {column} LIMIT 10"
    )] for key, column in keys.items()}


def summaries(db):
    result = {}
    for key in ("hour", "heading", "airline", "route"):
        result[key] = [dict(row) for row in db.execute(
            f"""SELECT {key} AS label,count(*) AS count FROM observation_summary
                WHERE day IN (SELECT DISTINCT day FROM observation_summary ORDER BY day DESC LIMIT 7)
                AND {key} IS NOT NULL AND {key} != '' GROUP BY {key} ORDER BY count DESC,label LIMIT 24"""
        )]
    return result


def numeric(value, low, high):
    return type(value) in (float, int) and low <= value <= high


def text(value, limit=160):
    return value.strip()[:limit] if isinstance(value, str) else ""


def init(db):
    record_schema(db)
    db.execute("""CREATE TABLE IF NOT EXISTS aircraft_catalog (
        hex TEXT PRIMARY KEY, registration TEXT NOT NULL, model TEXT NOT NULL,
        type TEXT NOT NULL, military INTEGER NOT NULL, visits INTEGER NOT NULL DEFAULT 0,
        first REAL, last REAL)""")
    db.execute("CREATE TABLE IF NOT EXISTS favorites (hex TEXT PRIMARY KEY)")
    db.execute("""CREATE TABLE IF NOT EXISTS receiving_site (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1), lat REAL, lon REAL, alt REAL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS reception (
        lat REAL, lon REAL, sector INTEGER, band INTEGER, km REAL NOT NULL,
        PRIMARY KEY(lat, lon, sector, band)) WITHOUT ROWID""")


def site(db):
    row = db.execute("SELECT lat,lon,alt FROM receiving_site WHERE singleton=1").fetchone()
    return dict(zip(("lat", "lon", "alt"), row or DEFAULT_SITE))


def save_site(db, data):
    values = tuple(data.get(key) for key in ("lat", "lon", "alt"))
    if not all(numeric(v, lo, hi) for v, (lo, hi) in zip(values, [(-90, 90), (-180, 180), (-500, 9000)])):
        raise ValueError("Nieprawidłowe współrzędne odbiornika")
    db.execute("INSERT OR REPLACE INTO receiving_site VALUES (1,?,?,?)",
               (round(values[0], 5), round(values[1], 5), values[2]))
    return site(db)


def save_favorite(db, data):
    hex_code, enabled = data.get("hex"), data.get("enabled")
    if not isinstance(hex_code, str) or not HEX.fullmatch(hex_code) or type(enabled) is not bool:
        raise ValueError("Nieprawidłowy identyfikator lub stan ulubionego")
    db.execute("INSERT OR IGNORE INTO favorites VALUES (?)" if enabled
               else "DELETE FROM favorites WHERE hex=?", (hex_code,))
    return {"hex": hex_code, "enabled": enabled}


def coverage(db):
    origin = site(db)
    return [dict(row) for row in db.execute(
        "SELECT sector,band,km FROM reception WHERE lat=? AND lon=? ORDER BY sector,band",
        (origin["lat"], origin["lon"]))]


def upsert_catalog(db, entries):
    db.executemany("""INSERT INTO aircraft_catalog VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(hex) DO UPDATE SET
        registration=COALESCE(NULLIF(excluded.registration,''),registration),
        model=COALESCE(NULLIF(excluded.model,''),model),
        type=COALESCE(NULLIF(excluded.type,''),type),
        military=max(military,excluded.military),
        visits=CASE WHEN excluded.visits>=0 THEN max(visits,excluded.visits)
            WHEN visits=0 OR last IS NULL OR excluded.last>last+1800 THEN visits+1 ELSE visits END,
        first=min(COALESCE(first,excluded.first),excluded.first),
        last=max(COALESCE(last,excluded.last),excluded.last)""", entries)


def save_coverage(db, entries):
    db.executemany("""INSERT INTO reception VALUES (?,?,?,?,?)
        ON CONFLICT(lat,lon,sector,band) DO UPDATE SET km=max(km,excluded.km)""", entries)


def observe(db, aircraft, now, day, hour, coverage_enabled=True):
    origin = site(db)
    start = math.radians(origin["lat"])
    cells = {}
    entries, summary = [], []
    for plane in aircraft:
        flags = plane.get("dbFlags")
        military = int(isinstance(flags, (float, int)) and bool(int(flags) & 1))
        entries.append((plane["hex"], text(plane.get("r")), text(plane.get("desc")),
                        text(plane.get("t"), 12), military, -1, now, now))
        alt = plane.get("alt_geom", plane.get("alt_baro"))
        lat = math.radians(plane["lat"])
        delta = math.radians(plane["lon"] - origin["lon"])
        h = math.sin((lat - start) / 2)**2 + math.cos(start) * math.cos(lat) * math.sin(delta / 2)**2
        distance = 12742 * math.asin(math.sqrt(max(0, min(1, h))))
        angle = math.atan2(math.sin(delta) * math.cos(lat),
                           math.cos(start) * math.sin(lat) - math.sin(start) * math.cos(lat) * math.cos(delta))
        track = plane.get("track")
        heading = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")[int((track+22.5)//45)%8] if numeric(track,0,360) else None
        speed = plane.get("gs")
        slow = speed if numeric(speed,20,2000) and numeric(alt,-3000,100000) else None
        callsign = text(plane.get("flight"), 16)
        # Keep the operator code even when network enrichment is unavailable.
        airline = callsign[:3] if re.fullmatch(r"[A-Z]{3}[0-9][A-Z0-9]*", callsign) else ""
        summary.append((day,plane["hex"],callsign,distance,slow,hour,heading,airline,None))
        if not coverage_enabled or not numeric(alt, -3000, 100000):
            continue
        sector = int((math.degrees(angle) % 360) // 5)
        band = min(3, max(0, int(alt * .3048 // 3000)))
        key = (sector, band)
        cells[key] = max(cells.get(key, 0), distance)
    # First observation counts as one visit. A sentinel handles subsequent observations.
    db.executemany("INSERT OR IGNORE INTO aircraft_catalog VALUES (?,?,?,?,?,1,?,?)",
                   ((h,r,m,t,f,first,last) for h,r,m,t,f,_,first,last in entries))
    upsert_catalog(db, entries)
    save_summary(db, summary)
    save_coverage(db, ((origin["lat"], origin["lon"], *key, km) for key, km in cells.items()))
    if cells:
        bounds=(origin["lat"],origin["lon"])
        verified = db.execute("SELECT km FROM verified_reception WHERE lat=? AND lon=?",bounds).fetchone()
        threshold = verified[0] if verified else 0
        bucket = int(now)//30*30
        for row in sorted(summary,key=lambda item:item[3],reverse=True):
            if row[3]<=threshold:
                break
            plane = next(p for p in aircraft if p["hex"]==row[1])
            if not numeric(plane.get("alt_geom",plane.get("alt_baro")),-3000,100000):
                continue
            prior=db.execute("""SELECT lat,lon,bucket FROM positions WHERE hex=? AND bucket BETWEEN ? AND ?
                ORDER BY bucket DESC LIMIT 1""",(row[1],bucket-90,bucket-30)).fetchone()
            if prior and not impossible_jump(plane,prior,bucket-prior["bucket"]+30):
                db.execute("INSERT OR REPLACE INTO verified_reception VALUES (?,?,?)",(*bounds,row[3]))
                break
    if summary:
        winner=max(summary,key=lambda row:row[3])
        previous=db.execute("SELECT max(distance_km) FROM range_record WHERE day=?",(day,)).fetchone()[0]
        if previous is None or winner[3]>=previous+.1:
            db.execute("INSERT OR IGNORE INTO range_record VALUES (?,?,?,?,?)",
                       (day,now,winner[1],winner[2],winner[3]))
            plane = next(p for p in aircraft if p["hex"]==winner[1])
            db.execute("INSERT OR IGNORE INTO range_fix VALUES (?,?,?,?,?,?,?,?,?,?)",
                       (now,plane["hex"],plane["lat"],plane["lon"],plane.get("alt_geom",plane.get("alt_baro")),
                        *(plane.get(key) for key in ("type","nic","nac_p","sil","rssi"))))


def import_frame(db, payload):
    lab = payload.get("lab", payload)
    history = payload.get("history", {})
    if not history and any(re.fullmatch(r"\d{4}-\d{2}-\d{2}", key) for key in payload):
        history = payload
    if not isinstance(lab, dict) or not isinstance(history, dict):
        raise ValueError("Oczekiwano archiwum JSON ramki")
    planes, favorites, sites = (lab.get(key, default) for key, default in
                                (("planes", {}), ("favorites", []), ("sites", {})))
    if not isinstance(planes, dict) or not isinstance(favorites, list) or not isinstance(sites, dict):
        raise ValueError("Nieprawidłowa kolekcja, ulubione lub zasięgi")
    if not any((planes, favorites, sites, history)):
        raise ValueError("Brak rozpoznanych danych ramki")
    if len(planes) > 20000 or len(favorites) > 20000 or len(sites) > 100 or len(history) > 370:
        raise ValueError("Import przekracza limit")
    catalog, reception, daily, summary = [], [], [], []
    for hex_code, entry in planes.items():
        if not HEX.fullmatch(hex_code) or not isinstance(entry, dict):
            continue
        first, last = (entry.get(k) for k in ("first", "last"))
        if not numeric(first, 0, 4102444800000) or not numeric(last, first, 4102444800000):
            continue
        count = entry.get("count")
        catalog.append((hex_code, text(entry.get("reg")), text(entry.get("model")),
                        text(entry.get("type"), 12), int(entry.get("military") is True),
                        int(count) if numeric(count, 0, 1000000) else 0, first/1000, last/1000))
    for address, entry in sites.items():
        try:
            lat, lon = map(float, address.split(","))
        except ValueError:
            continue
        bins = entry.get("bins") if isinstance(entry, dict) else None
        if not numeric(lat, -90, 90) or not numeric(lon, -180, 180) or not isinstance(bins, list):
            continue
        for sector, bands in enumerate(bins[:72]):
            if isinstance(bands, list):
                reception.extend((round(lat, 5), round(lon, 5), sector, band, km)
                                 for band, km in enumerate(bands[:4]) if numeric(km, 0, 20016) and km > 0)
    for day, entry in history.items():
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) or not isinstance(entry, dict):
            continue
        try:
            epoch = (date.fromisoformat(day) - date(1970, 1, 1)).days * 86400
        except ValueError:
            continue
        rows = entry.get("records", {})
        if not isinstance(rows, dict):
            continue
        for h, row in rows.items():
            if HEX.fullmatch(h) and isinstance(row, dict):
                cs = text(row.get("cs"), 16)
                daily.append((day, h, epoch, epoch, cs, None, None, None))
                hour = row.get("hour")
                summary.append((day,h,cs,None,None,hour if type(hour) is int and 0<=hour<=23 else None,
                                text(row.get("heading"),8),text(row.get("airline")),text(row.get("route"))))
        tops = entry.get("top", {})
        metrics = {"alt": (0, .3048), "low": (1, .3048), "spd": (2, 1.852)}
        if not isinstance(tops, dict):
            continue
        for key, (index, factor) in {**metrics, "dist": (3,1), "slow": (4,1.852)}.items():
            rows = tops.get(key, [])
            if not isinstance(rows, list):
                continue
            for row in rows[:20]:
                if not isinstance(row, dict):
                    continue
                h, value = text(row.get("hex")).lower(), row.get("v")
                if HEX.fullmatch(h) and numeric(value, -10000, 100000):
                    if index<3:
                        measurements = [None, None, None]
                        measurements[index] = value/factor
                        daily.append((day, h, epoch, epoch, text(row.get("cs"),16), *measurements))
                    else:
                        summary.append((day,h,text(row.get("cs"),16),value if index==3 else None,
                                        value/factor if index==4 else None,None,None,None,None))
    imported_favorites = [(h.lower(),) for h in favorites if isinstance(h, str) and HEX.fullmatch(h.lower())]
    upsert_catalog(db, catalog)
    save_coverage(db, reception)
    save_summary(db, summary)
    db.executemany("INSERT OR IGNORE INTO favorites VALUES (?)", imported_favorites)
    db.executemany("""INSERT INTO daily VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(day,hex) DO UPDATE SET
        callsign=COALESCE(NULLIF(daily.callsign,''),excluded.callsign),
        max_alt_ft=COALESCE(max(daily.max_alt_ft,excluded.max_alt_ft),daily.max_alt_ft,excluded.max_alt_ft),
        min_alt_ft=COALESCE(min(daily.min_alt_ft,excluded.min_alt_ft),daily.min_alt_ft,excluded.min_alt_ft),
        max_speed_kt=COALESCE(max(daily.max_speed_kt,excluded.max_speed_kt),daily.max_speed_kt,excluded.max_speed_kt)
        """, daily)
    return {"aircraft": len(catalog), "favorites": len(imported_favorites),
            "sectors": len(reception), "records": len(daily)}
