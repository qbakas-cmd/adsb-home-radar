"""Central collection progress and bounded ranking reports."""
import json
import math
import re
import time
from datetime import datetime, timedelta

from operations import site

XP = {"airframe": 10, "model": 25, "airline": 30, "helicopter": 40,
      "military": 50, "rare": 100, "range": 50}
DEFAULT_RULES = {"rare_models": ["A388", "B748", "BLCF", "A337", "A3ST", "AN22", "A124", "C5M"],
                 "far_km": 250}
HELICOPTER = re.compile(r"^(?:EC\d|H\d|R22|R44|R66|B0[67]|B4[27]|S7[06]|S92|AW|A109|A139|AS3|MI[0-9])")
PREFIX_COUNTRIES = (
    (("SP-", "SN-"), "Polska"), (("D-",), "Niemcy"), (("OK-",), "Czechy"),
    (("OM-",), "Słowacja"), (("HA-",), "Węgry"), (("OE-",), "Austria"),
    (("HB-",), "Szwajcaria"), (("G-",), "Wielka Brytania"), (("EI-", "EJ-"), "Irlandia"),
    (("F-",), "Francja"), (("PH-",), "Niderlandy"), (("OO-",), "Belgia"),
    (("LX-",), "Luksemburg"), (("I-",), "Włochy"), (("EC-",), "Hiszpania"),
    (("CS-",), "Portugalia"), (("SE-",), "Szwecja"), (("OH-",), "Finlandia"),
    (("LN-",), "Norwegia"), (("OY-",), "Dania"), (("TF-",), "Islandia"),
    (("YR-",), "Rumunia"), (("LZ-",), "Bułgaria"), (("SX-",), "Grecja"),
    (("TC-",), "Turcja"), (("UR-",), "Ukraina"), (("RA-",), "Rosja"),
    (("C-",), "Kanada"), (("VH-",), "Australia"), (("ZK-",), "Nowa Zelandia"),
    (("JA",), "Japonia"), (("HL",), "Korea Południowa"), (("B-",), "Chiny / Tajwan"),
    (("HS-",), "Tajlandia"), (("9V-",), "Singapur"), (("A6-",), "ZEA"),
    (("A7-",), "Katar"), (("4X-",), "Izrael"), (("ET-",), "Etiopia"),
    (("ZS-",), "RPA"), (("PR-", "PT-", "PP-", "PS-"), "Brazylia"),
    (("XA-", "XB-", "XC-"), "Meksyk"), (("LV-",), "Argentyna"),
)
BADGES = (
    ("century", 100, "Pierwsza setka"), ("thousand", 1000, "1000 egzemplarzy"),
    ("military", 1, "Military Hunter"), ("night", 1, "Nocny łowca"),
    ("helicopter", 1, "Wirnikowiec"), ("rare", 1, "Rzadki okaz"), ("distant", 1, "Daleki kontakt"),
)
BADGES += tuple((f"{key}-{n}",n,f"{n:,} {label}".replace(","," "))
                for key,label,levels in (("airframe","egzemplarzy",(500,5000,10000)),
                 ("model","modeli",(25,50,100)),("airline","przewoźników",(25,50,100)),
                 ("active","dni z obserwacją",(7,30))) for n in levels)
BADGES += (("a380",1,"Airbus A380"),("b747",1,"Boeing 747"),("an124",1,"Antonow An-124"))


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS collection_sessions (
        hex TEXT PRIMARY KEY, last_seen REAL, sessions INTEGER NOT NULL,
        night INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_awards (
        kind TEXT, achievement TEXT, points INTEGER NOT NULL, earned REAL NOT NULL, hex TEXT,
        PRIMARY KEY(kind,achievement)) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_badges (
        badge TEXT PRIMARY KEY, earned REAL NOT NULL) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_pending (
        hex TEXT PRIMARY KEY) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_config (
        name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_reports (
        name TEXT PRIMARY KEY, updated REAL NOT NULL, value TEXT NOT NULL) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_range (
        site TEXT PRIMARY KEY, peak REAL NOT NULL) WITHOUT ROWID""")
    db.execute("""CREATE TABLE IF NOT EXISTS collection_session_events (
        started REAL NOT NULL, hex TEXT NOT NULL, PRIMARY KEY(started,hex)) WITHOUT ROWID""")
    migrated = db.execute("INSERT OR IGNORE INTO visual_migrations VALUES ('collection-092')").rowcount
    if not migrated:
        return
    db.execute("""INSERT OR IGNORE INTO collection_sessions(hex,last_seen,sessions)
        SELECT hex,last,max(0,visits) FROM aircraft_catalog WHERE first IS NOT NULL AND hex!='000000'""")
    db.execute("""UPDATE collection_sessions SET night=1 WHERE hex IN (
        SELECT hex FROM observation_summary WHERE hour>=22 OR hour<6)""")
    db.execute("""INSERT OR IGNORE INTO collection_pending SELECT hex FROM collection_sessions""")
    for lat, lon, km in db.execute("SELECT lat,lon,max(km) FROM reception GROUP BY lat,lon").fetchall():
        award_range(db, {"lat": lat, "lon": lon}, km, datetime.now().timestamp())


def rules(db):
    row = db.execute("SELECT value FROM collection_config WHERE name='rules'").fetchone()
    return json.loads(row[0]) if row else DEFAULT_RULES.copy()


def save_rules(db, data):
    models, far_km = data.get("rare_models"), data.get("far_km")
    if not isinstance(models, list) or len(models)>120 or any(not isinstance(m,str) or not re.fullmatch(r"[A-Z0-9]{2,6}",m) for m in models):
        raise ValueError("Invalid rarity rules")
    if type(far_km) is not int or not 1<=far_km<=2000:
        raise ValueError("Invalid distance")
    spec = {"rare_models": sorted(set(models)), "far_km": far_km}
    db.execute("INSERT OR REPLACE INTO collection_config VALUES ('rules',?)", (json.dumps(spec),))
    db.execute("INSERT OR IGNORE INTO collection_pending SELECT hex FROM collection_sessions")
    db.execute("DELETE FROM collection_reports")
    unlock(db,time.time(),spec)
    return spec


def queue(db, codes):
    db.executemany("INSERT OR IGNORE INTO collection_pending VALUES (?)",
                   ((code,) for code in codes if code != "000000"))


def detect(db, rows, timestamp, hour):
    codes = {row[1] for row in rows}
    db.executemany("""INSERT OR IGNORE INTO collection_session_events(started,hex)
        SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM collection_sessions
            WHERE hex=? AND sessions>0 AND last_seen IS NOT NULL AND ?<last_seen+1800)""",
        ((timestamp, code, code, timestamp) for code in codes))
    db.executemany("""INSERT INTO collection_sessions VALUES (?,?,1,?)
        ON CONFLICT(hex) DO UPDATE SET
          sessions=CASE WHEN sessions=0 OR last_seen IS NULL OR excluded.last_seen>=last_seen+1800
                        THEN sessions+1 ELSE sessions END,
          last_seen=max(COALESCE(last_seen,0),excluded.last_seen),
          night=max(night,excluded.night)""",
        ((code,timestamp,int(hour>=22 or hour<6)) for code in codes))
    queue(db,codes)


def award(db, kind, key, earned, code=None):
    if key:
        db.execute("INSERT OR IGNORE INTO collection_awards VALUES (?,?,?,?,?)",
                   (kind,key,XP[kind],earned,code))


def import_history(db, now):
    db.execute("""INSERT OR IGNORE INTO aircraft_catalog
        SELECT hex,'','','',0,0,min(first),max(last) FROM daily WHERE hex!='000000' GROUP BY hex""")
    db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) SELECT hex FROM aircraft_catalog")
    db.execute("""INSERT INTO collection_sessions(hex,last_seen,sessions)
        SELECT hex,last,max(0,visits) FROM aircraft_catalog WHERE first IS NOT NULL AND hex!='000000'
        ON CONFLICT(hex) DO UPDATE SET last_seen=max(coalesce(last_seen,0),coalesce(excluded.last_seen,0)),
                                      sessions=max(sessions,excluded.sessions)""")
    db.execute("""UPDATE collection_sessions SET night=1 WHERE hex IN (
        SELECT hex FROM observation_summary WHERE hour>=22 OR hour<6)""")
    db.execute("INSERT OR IGNORE INTO collection_pending SELECT hex FROM collection_sessions")
    for lat, lon, km in db.execute("SELECT lat,lon,max(km) FROM reception GROUP BY lat,lon").fetchall():
        award_range(db,{"lat":lat,"lon":lon},km,now)
    db.execute("DELETE FROM collection_reports")


def receiver_peak(db, origin):
    return db.execute("SELECT max(km) FROM reception WHERE lat=? AND lon=?",
                      (origin["lat"],origin["lon"])).fetchone()[0] or 0


def award_range(db, origin, distance, timestamp):
    key = f'{origin["lat"]:.5f},{origin["lon"]:.5f}'
    previous = db.execute("SELECT peak FROM collection_range WHERE site=?", (key,)).fetchone()
    if not math.isfinite(distance) or distance < 1 or previous and int(distance)<=int(previous[0]):
        return
    db.execute("INSERT OR REPLACE INTO collection_range VALUES (?,?)", (key,distance))
    award(db,"range",f"{key}:{int(distance)}",timestamp)


IDENTITY = """SELECT c.hex,c.first,c.last,coalesce(s.sessions,0) sessions,coalesce(s.night,0) night,
    COALESCE(NULLIF(i.registration,''),c.registration,'') registration,
    COALESCE(NULLIF(i.type,''),c.type,'') type,
    COALESCE(NULLIF(i.model,''),c.model,'') model,
    COALESCE(NULLIF(i.airline,''),(
       SELECT CASE WHEN upper(substr(d.callsign,1,3)) GLOB '[A-Z][A-Z][A-Z]'
           AND substr(d.callsign,4,1) GLOB '[0-9]' THEN upper(substr(d.callsign,1,3)) ELSE '' END
       FROM daily d WHERE hex=c.hex ORDER BY day DESC LIMIT 1
    ),'') airline,
    max(COALESCE(c.military,0),COALESCE(i.military,0)) military
    FROM aircraft_catalog c LEFT JOIN collection_sessions s USING(hex)
    LEFT JOIN aircraft_identity i USING(hex)"""


def sync(db, now, limit=400):
    keys = [row[0] for row in db.execute("SELECT hex FROM collection_pending ORDER BY hex LIMIT ?",(limit,))]
    if not keys:
        return False
    spec = rules(db)
    args = ",".join("?" for _ in keys)
    for plane in db.execute(IDENTITY+f" WHERE c.hex IN ({args})",keys).fetchall():
        code, first = plane["hex"], plane["first"] or now
        model, airline = plane["type"].strip().upper(), plane["airline"].strip().upper()
        award(db,"airframe",code,first,code)
        if re.fullmatch(r"[A-Z0-9]{2,6}",model):
            award(db,"model",model,first,code)
            if HELICOPTER.match(model):
                award(db,"helicopter",code,first,code)
            if model in spec["rare_models"]:
                award(db,"rare",model,first,code)
        if re.fullmatch(r"[A-Z]{3}",airline):
            award(db,"airline",airline,first,code)
        if plane["military"]:
            award(db,"military",code,first,code)
    db.executemany("DELETE FROM collection_pending WHERE hex=?",((key,) for key in keys))
    unlock(db,now,spec)
    return True


def stats(db):
    result = {row[0]:row[1] for row in db.execute("SELECT kind,count(*) FROM collection_awards GROUP BY kind")}
    result["night"] = db.execute("SELECT EXISTS(SELECT 1 FROM collection_sessions WHERE night=1)").fetchone()[0]
    return result


def unlock(db, now, spec=None, counts=None):
    spec = spec or rules(db)
    counts = counts or stats(db)
    peak = db.execute("SELECT max(peak) FROM collection_range").fetchone()[0] or 0
    values = {**counts,"century":counts.get("airframe",0),"thousand":counts.get("airframe",0),"distant":int(peak>=spec["far_km"])}
    values.update(achievements(db,counts))
    db.executemany("INSERT OR IGNORE INTO collection_badges VALUES (?,?)",
                   ((badge,now) for badge,goal,_ in BADGES if values.get(badge,0)>=goal))


def achievements(db,counts):
    models={r[0] for r in db.execute("SELECT achievement FROM collection_awards WHERE kind='model'")}
    days=db.execute("SELECT count(DISTINCT day) FROM daily").fetchone()[0]
    return {**{key:counts.get(key,0) for key in ("airframe","model","airline")},
            "active":days,"a380":int("A388" in models),"an124":int("A124" in models),
            "b747":int(any(code.startswith("B74") for code in models))}


def profile(db):
    counts = stats(db)
    progress = achievements(db,counts)
    points = db.execute("SELECT coalesce(sum(points),0) FROM collection_awards").fetchone()[0]
    rewards = {r[0]:r[1] for r in db.execute("SELECT badge,earned FROM collection_badges")}
    totals = db.execute("SELECT count(*) airframes,coalesce(sum(sessions),0) sessions FROM collection_sessions").fetchone()
    pending = db.execute("SELECT count(*) FROM collection_pending").fetchone()[0]
    return {"xp":points,"level":points//250+1,"next":(points//250+1)*250,
            "counts":counts,"airframes":totals["airframes"],"sessions":totals["sessions"],
            "badges":[{"id":key,"name":label,"goal":goal,"earned":rewards.get(key),
                       "progress":min(goal,progress.get(key.split("-")[0],int(key in rewards)*goal))}
                      for key,goal,label in BADGES],
            "pending":pending,"rules":rules(db),"points":XP}


def country(registration):
    reg = registration.strip().upper()
    if re.fullmatch(r"N[0-9][0-9A-Z]{0,4}",reg):
        return "Stany Zjednoczone"
    return next((name for prefixes,name in PREFIX_COUNTRIES if reg.startswith(prefixes)), "Nieustalony")


RANKING_GROUPS = {"airlines":"airline", "models":"type", "countries":"country"}
RANKING_METRICS = ("airframes", "detected_today", "flights_today", "flights_total")


def ranking(db, now, timezone, metric="airframes", group=None, label=None, page=1):
    if (metric not in RANKING_METRICS or page < 1 or page > 10000
            or (group is None) != (label is None)
            or (group is not None and (group not in RANKING_GROUPS or not label or len(label)>160))):
        raise ValueError("Invalid collection ranking")
    today = datetime.fromtimestamp(now, timezone).date()
    midnight = datetime.combine(today, datetime.min.time(), timezone).timestamp()
    tomorrow = datetime.combine(today + timedelta(days=1), datetime.min.time(), timezone).timestamp()
    db.create_function("registration_country", 1, country, deterministic=True)
    # Daily detections include aircraft already in range at midnight. A flight
    # belongs to its start day and may carry on into the next day's detections.
    db.execute("""CREATE TEMP TABLE ranking_aircraft AS WITH items AS (""" + IDENTITY + """
        WHERE c.first IS NOT NULL AND c.hex!='000000'), flights AS (
            SELECT hex,count(*) total FROM collection_session_events
            WHERE started>=? AND started<? GROUP BY hex
        )
        SELECT items.hex,items.registration,items.model,items.type,items.airline,items.first,items.last,
            i.operator,registration_country(items.registration) country,1 airframes,
            (d.hex IS NOT NULL) detected_today,coalesce(flights.total,0) flights_today,
            items.sessions flights_total
        FROM items LEFT JOIN daily d ON d.hex=items.hex AND d.day=?
        LEFT JOIN flights ON flights.hex=items.hex LEFT JOIN aircraft_identity i ON i.hex=items.hex
    """, (midnight,tomorrow,today.isoformat()))
    try:
        if group is not None:
            predicate = f" WHERE {RANKING_GROUPS[group]}=?"
            total = db.execute("SELECT count(*) FROM ranking_aircraft"+predicate,(label,)).fetchone()[0]
            pages = max(1, (total+23)//24)
            page = min(page,pages)
            rows = db.execute("SELECT * FROM ranking_aircraft"+predicate+
                              f" ORDER BY {metric} DESC,flights_total DESC,last DESC,hex LIMIT 24 OFFSET ?",
                              (label,(page-1)*24))
            return {"rows":[dict(row) for row in rows],"total":total,"page":page,"pages":pages}
        groups = {}
        for key, expression in RANKING_GROUPS.items():
            description = ",max(nullif(trim(model),'')) model" if key == "models" else ""
            groups[key] = [dict(row) for row in db.execute(f"""
                SELECT {expression} label,count(*) airframes,sum(detected_today) detected_today,
                    sum(flights_today) flights_today,sum(flights_total) flights_total{description}
                FROM ranking_aircraft WHERE {expression}!='' GROUP BY label
                ORDER BY {metric} DESC,airframes DESC,flights_total DESC,label LIMIT 15""")]
        groups["aircraft"] = [dict(row) for row in db.execute(f"""
            SELECT * FROM ranking_aircraft ORDER BY {metric} DESC,flights_total DESC,last DESC,hex LIMIT 15""")]
        groups["rare"] = [dict(row) for row in db.execute("""
            SELECT * FROM ranking_aircraft WHERE type IN (SELECT achievement FROM collection_awards WHERE kind='rare')
            ORDER BY flights_total,first,hex LIMIT 15""")]
        week = today - timedelta(days=today.weekday())
        def new(since):
            return [dict(row) for row in db.execute("""
                SELECT * FROM ranking_aircraft WHERE first>=? ORDER BY first DESC,hex LIMIT 20""",
                (datetime.combine(since,datetime.min.time(),timezone).timestamp(),))]
        groups["today"], groups["week"] = new(today), new(week)
        earliest = today - timedelta(days=29)
        chart = {}
        for (first,) in db.execute("SELECT first FROM ranking_aircraft WHERE first>=?",
                                  (datetime.combine(earliest,datetime.min.time(),timezone).timestamp(),)):
            key = datetime.fromtimestamp(first,timezone).date().isoformat()
            chart[key] = chart.get(key,0)+1
        groups["timeline"] = [{"day":key,"aircraft":chart.get(key,0)} for key in
                              ((earliest+timedelta(days=i)).isoformat() for i in range(30))]
        groups["day"] = today.isoformat()
        groups["next_day"] = tomorrow
        return groups
    finally:
        db.execute("DROP TABLE ranking_aircraft")
