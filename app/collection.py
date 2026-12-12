"""Central collection progress and bounded ranking reports."""
import json
import math
import re
import time
from datetime import datetime, timedelta

from operations import site, upsert_catalog
from identification import FLIGHT_GAP_SECONDS, flight_operator
from aircraft_countries import classify, country, name as country_name

XP = {"airframe": 10, "model": 25, "airline": 30, "helicopter": 40,
      "military": 50, "rare": 100, "range": 50}
DEFAULT_RULES = {"rare_models": ["A388", "B748", "BLCF", "A337", "A3ST", "AN22", "A124", "C5M"],
                 "far_km": 250}
HELICOPTER = re.compile(r"^(?:EC\d|H\d|R22|R44|R66|B0[67]|B4[27]|S7[06]|S92|AW|A109|A139|AS3|MI[0-9])")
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


def recover_legacy_operators(db):
    """Attach evidence to dated legacy events without adding or moving flights."""
    if not db.execute("INSERT OR IGNORE INTO visual_migrations VALUES ('operators-0981')").rowcount:
        return
    db.execute("CREATE INDEX IF NOT EXISTS range_record_hex_observed ON range_record(hex,observed)")
    db.execute("""
        WITH legacy AS MATERIALIZED (
            SELECT hex,started FROM collection_session_events
            WHERE last_seen IS NULL AND airline IS NULL AND identity_source IS NULL
        ), evidence AS (
            SELECT l.hex,l.started,flight_operator(r.callsign) airline,r.callsign,
                   CASE WHEN r.observed=l.started THEN 1 ELSE 2 END priority
            FROM legacy l JOIN range_record r ON r.hex=l.hex AND r.observed>=l.started
                AND r.observed<l.started+:gap
            WHERE flight_operator(r.callsign)!=''
              AND NOT EXISTS (
                 SELECT 1 FROM collection_session_events e WHERE e.hex=l.hex
                    AND e.started>l.started AND e.started<=r.observed)
            UNION ALL
            SELECT l.hex,l.started,flight_operator(d.callsign),d.callsign,3
            FROM legacy l JOIN daily d ON d.hex=l.hex AND l.started BETWEEN d.first AND d.last
            LEFT JOIN observation_summary o ON o.day=d.day AND o.hex=d.hex
            WHERE flight_operator(d.callsign)!=''
              AND (flight_operator(o.callsign)='' OR flight_operator(o.callsign)=flight_operator(d.callsign))
              AND NOT EXISTS (
                 SELECT 1 FROM collection_session_events e WHERE e.hex=l.hex
                    AND e.started BETWEEN d.first AND d.last AND e.started!=l.started)
              AND NOT EXISTS (
                 SELECT 1 FROM collection_session_events e WHERE e.hex=l.hex
                    AND e.started<d.first AND e.started>d.first-:gap)
        ), votes AS (
            SELECT hex,started,min(priority) strength,
                count(DISTINCT CASE WHEN priority<3 THEN airline END) timed_operators,
                count(DISTINCT CASE WHEN priority=3 THEN airline END) daily_operators,
                min(CASE WHEN priority<3 THEN callsign END) timed_call,
                min(CASE WHEN priority=1 THEN callsign END) exact_call,
                min(CASE WHEN priority=3 THEN callsign END) daily_call
            FROM evidence GROUP BY hex,started
        ), resolved AS (
            SELECT hex,started,coalesce(exact_call,timed_call,daily_call) callsign,
                CASE strength WHEN 1 THEN 'legacy-exact' WHEN 2 THEN 'legacy-timed-estimate'
                     ELSE 'legacy-daily-estimate' END source
            FROM votes WHERE timed_operators=1 OR (timed_operators=0 AND daily_operators=1)
        )
        UPDATE collection_session_events AS event
        SET callsign=resolved.callsign,airline=flight_operator(resolved.callsign),
            identity_source=resolved.source
        FROM resolved WHERE event.hex=resolved.hex AND event.started=resolved.started
        """, {"gap": FLIGHT_GAP_SECONDS})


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
    columns = {row[1] for row in db.execute("PRAGMA table_info(collection_session_events)")}
    for name, kind in (("last_seen", "REAL"), ("callsign", "TEXT"), ("airline", "TEXT"),
                       ("type", "TEXT"), ("registration", "TEXT"), ("identity_source", "TEXT")):
        if name not in columns:
            db.execute(f"ALTER TABLE collection_session_events ADD COLUMN {name} {kind}")
    db.execute("CREATE INDEX IF NOT EXISTS collection_events_hex ON collection_session_events(hex, started DESC)")
    recover_legacy_operators(db)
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


def detect(db, planes, timezone):
    planes = list(planes)
    catalog_entries = []
    observed_codes = []
    previous = {}
    for start in range(0, len(planes), 400):
        keys = [plane["hex"] for plane in planes[start:start+400]]
        placeholders = ",".join("?" for _ in keys)
        previous.update((row["hex"], (row["last_seen"], row["sessions"])) for row in db.execute(
            f"SELECT * FROM collection_sessions WHERE hex IN ({placeholders})", keys))
    for plane in planes:
        code, at = plane["hex"], plane["seen_at"]
        last = previous.get(code)
        if last and last[0] is not None and at < last[0]:
            continue
        new = not last or not last[1] or last[0] is None or at - last[0] >= FLIGHT_GAP_SECONDS
        call = plane["flight"]
        airline = flight_operator(call)
        hour = datetime.fromtimestamp(at, timezone).hour
        fields = (at, call or None, airline or None, plane["t"] or None, plane.get("r") or None,
                  "callsign" if airline else "unresolved")
        if new:
            db.execute("""INSERT INTO collection_session_events
                (started,hex,last_seen,callsign,airline,type,registration,identity_source)
                VALUES (?,?,?,?,?,?,?,?)""", (at, code, *fields))
        else:
            # First identifiable airline wins within one continuous reception.
            # Pre-migration events have no evidence tied to their specific flight.
            db.execute("""UPDATE collection_session_events SET last_seen=?,
                callsign=CASE WHEN airline IS NULL THEN coalesce(?,callsign) ELSE callsign END,
                airline=coalesce(airline,?), type=coalesce(type,?), registration=coalesce(registration,?),
                identity_source=CASE WHEN airline IS NULL THEN ? ELSE identity_source END
                WHERE hex=? AND started=(SELECT max(started) FROM collection_session_events WHERE hex=?)
                    AND last_seen IS NOT NULL AND (? > last_seen OR airline IS NULL)""",
                (*fields, code, code, at))
        sessions = (last[1] if last else 0) + int(new)
        db.execute("""INSERT INTO collection_sessions VALUES (?,?,?,?)
            ON CONFLICT(hex) DO UPDATE SET last_seen=excluded.last_seen,sessions=excluded.sessions,
            night=max(night,excluded.night)""", (code, at, sessions, int(hour>=22 or hour<6)))
        flags = plane.get("dbFlags")
        military = int(type(flags) in (float, int) and bool(int(flags) & 1))
        catalog_entries.append((code, plane.get("r") or "", plane.get("desc") or "", plane["t"], military,
                                sessions, at, at))
        observed_codes.append(code)
    upsert_catalog(db, catalog_entries)
    queue(db, observed_codes)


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
    COALESCE(NULLIF(aircraft_type(c.type),''),aircraft_type(i.type)) type,
    COALESCE(NULLIF(c.model,''),CASE WHEN aircraft_type(c.type)='' OR aircraft_type(c.type)=aircraft_type(i.type) THEN i.model END,'') model,
    COALESCE(NULLIF((SELECT flight_operator(d.callsign) FROM daily d
        WHERE hex=c.hex ORDER BY day DESC LIMIT 1),''),operator_code(i.airline)) airline,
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


RANKING_GROUPS = {"airlines":"airline", "models":"type", "countries":"country"}
RANKING_METRICS = ("airframes", "detected_today", "flights_today", "flights_total")


def operators_in_period(db, first_day, last_day, start, end):
    return [dict(row) for row in db.execute("""WITH identified AS (
            SELECT DISTINCT hex,airline FROM collection_session_events
            WHERE airline IS NOT NULL AND started<? AND coalesce(last_seen,started)>=?
        ), operators AS (
            SELECT * FROM identified UNION ALL
            SELECT d.hex,coalesce(nullif(flight_operator(d.callsign),''),operator_code(i.airline)) airline
            FROM daily d LEFT JOIN aircraft_identity i USING(hex)
            WHERE d.day BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM identified WHERE hex=d.hex)
        )
        SELECT airline label,count(DISTINCT hex) total FROM operators
        WHERE airline!='' GROUP BY airline ORDER BY total DESC,airline""",
        (end,start,first_day,last_day))]


def ranking(db, now, timezone, metric="airframes", group=None, label=None, page=1, view=None, size=10):
    if (metric not in RANKING_METRICS or page < 1 or page > 10000
            or (group is None) != (label is None)
            or (group is not None and (group not in RANKING_GROUPS or not label or len(label)>160))
            or (view is not None and (view not in (*RANKING_GROUPS,"aircraft","rare") or group is not None))
            or size not in (10,50)):
        raise ValueError("Invalid collection ranking")
    today = datetime.fromtimestamp(now, timezone).date()
    midnight = datetime.combine(today, datetime.min.time(), timezone).timestamp()
    tomorrow = datetime.combine(today + timedelta(days=1), datetime.min.time(), timezone).timestamp()
    db.create_function("registration_country", 2, country, deterministic=True)
    db.create_function("registration_code", 2, lambda r,h: classify(r,h)[0], deterministic=True)
    db.create_function("allocation_code", 2, lambda r,h: classify(r,h)[1], deterministic=True)
    db.create_function("country_diagnostic", 2, lambda r,h: classify(r,h)[2], deterministic=True)
    # Daily detections include aircraft already in range at midnight. A flight
    # belongs to its start day and may carry on into the next day's detections.
    db.execute("""CREATE TEMP TABLE ranking_aircraft AS WITH items AS (""" + IDENTITY + """
        WHERE c.first IS NOT NULL AND c.hex!='000000'), flights AS (
            SELECT hex,count(*) total FROM collection_session_events
            WHERE started>=? AND started<? GROUP BY hex
        )
        SELECT items.hex,items.registration,items.model,items.type,items.airline,items.first,items.last,
            i.operator,registration_country(items.registration,items.hex) country,
            registration_code(items.registration,items.hex) country_code,
            allocation_code(items.registration,items.hex) allocation_code,
            country_diagnostic(items.registration,items.hex) country_reason,1 airframes,
            (d.hex IS NOT NULL) detected_today,coalesce(flights.total,0) flights_today,
            items.sessions flights_total
        FROM items LEFT JOIN daily d ON d.hex=items.hex AND d.day=?
        LEFT JOIN flights ON flights.hex=items.hex LEFT JOIN aircraft_identity i ON i.hex=items.hex
    """, (midnight,tomorrow,today.isoformat()))
    if group == "airlines" or (group is None and view in (None, "airlines")):
        db.execute("""CREATE TEMP TABLE ranking_airlines AS WITH history AS (
            SELECT hex,airline,count(*) flights_total,
                sum(started>=:midnight AND started<:tomorrow) flights_today,
                max(started<:tomorrow AND coalesce(last_seen,started)>=:midnight) detected_today,
                sum(identity_source IN ('legacy-timed-estimate','legacy-daily-estimate')) estimated,
                sum(identity_source IN ('legacy-timed-estimate','legacy-daily-estimate')
                    AND started>=:midnight AND started<:tomorrow) estimated_today
            FROM collection_session_events WHERE airline IS NOT NULL GROUP BY hex,airline
        ), members AS (
            SELECT hex,airline FROM history UNION SELECT hex,airline FROM ranking_aircraft WHERE airline!=''
        )
        SELECT a.hex,a.registration,a.model,a.type,m.airline,a.first,a.last,
            NULL operator,a.country,a.country_code,a.allocation_code,a.country_reason,1 airframes,
            coalesce(h.detected_today,0) detected_today,coalesce(h.flights_today,0) flights_today,
            coalesce(h.flights_total,0) flights_total,coalesce(h.estimated,0) estimated_flights,
            coalesce(h.estimated_today,0) estimated_today
        FROM members m JOIN ranking_aircraft a USING(hex) LEFT JOIN history h USING(hex,airline)
        """, {"midnight": midnight, "tomorrow": tomorrow})
    try:
        if group is not None:
            predicate = f" WHERE {RANKING_GROUPS[group]}=?"
            table = "ranking_airlines" if group=="airlines" else "ranking_aircraft"
            total = db.execute(f"SELECT count(*) FROM {table}"+predicate,(label,)).fetchone()[0]
            pages = max(1, (total+23)//24)
            page = min(page,pages)
            rows = db.execute(f"SELECT * FROM {table}"+predicate+
                              f" ORDER BY {metric} DESC,flights_total DESC,last DESC,hex LIMIT 24 OFFSET ?",
                              (label,(page-1)*24))
            return {"rows":[{**dict(row),"allocation_country":country_name(row["allocation_code"])}
                            for row in rows],"total":total,"page":page,"pages":pages}
        groups = {}
        limit, offset = (size+1,(page-1)*size) if view else (15,0)
        more = False
        totals = """count(*) airframes,sum(detected_today) detected_today,
                    sum(flights_today) flights_today,sum(flights_total) flights_total"""
        for key, expression in RANKING_GROUPS.items():
            if view and view!=key:
                continue
            descriptor = {"models":",max(nullif(trim(model),'')) model,min(hex) representative_hex",
                          "countries":",max(country_code) country_code",
                          "airlines":",sum(estimated_flights) estimated_flights,sum(estimated_today) estimated_today"}.get(key,"")
            if view == "airlines":
                descriptor += """,sum(flights_total=0) without_flights,
                    coalesce(min(case when flights_total>estimated_flights then hex end),
                             min(case when flights_total>0 then hex end),min(hex)) representative_hex"""
            table = "ranking_airlines" if key=="airlines" else "ranking_aircraft"
            criteria = "country_code IS NOT NULL" if key == "countries" else f"{expression}!=''"
            rows = [dict(row) for row in db.execute(f"""
                SELECT {expression} label,{totals}{descriptor}
                FROM {table} WHERE {criteria} GROUP BY label
                ORDER BY {metric} DESC,airframes DESC,flights_total DESC,label LIMIT ? OFFSET ?""",(limit,offset))]
            if key=="airlines":
                for row in rows:
                    for field in ("estimated_flights","estimated_today"):
                        if not row[field]:
                            del row[field]
            groups[key] = rows[:size] if view else rows
            more |= bool(view and len(rows)>size)
        for key in ("aircraft","rare"):
            if view and view!=key:
                continue
            predicate = "WHERE type IN (SELECT achievement FROM collection_awards WHERE kind='rare')" if key=="rare" else ""
            ordering = "flights_total,first,hex" if key=="rare" else f"{metric} DESC,flights_total DESC,last DESC,hex"
            rows = [dict(row) for row in db.execute(f"""
                SELECT * FROM ranking_aircraft {predicate} ORDER BY {ordering} LIMIT ? OFFSET ?""",(limit,offset))]
            groups[key] = rows[:size] if view else rows
            more |= bool(view and len(rows)>size)
        if view in (None, "airlines"):
            assigned = db.execute("SELECT coalesce(sum(flights_total),0),coalesce(sum(flights_today),0) FROM ranking_airlines").fetchone()
            overall = db.execute("SELECT coalesce(sum(flights_total),0),coalesce(sum(flights_today),0) FROM ranking_aircraft").fetchone()
            groups["unassigned_operator"] = {"flights_total": max(0,overall[0]-assigned[0]),
                                              "flights_today": max(0,overall[1]-assigned[1])}
        if view in (None,"countries"):
            groups["unknown_country"] = dict(db.execute(f"""
                SELECT 'Nieustalony' label,{totals} FROM ranking_aircraft WHERE country_code IS NULL""").fetchone())
            groups["country_diagnostics"] = [dict(row) for row in db.execute("""
                SELECT country_reason reason,count(*) total,count(allocation_code) with_allocation
                FROM ranking_aircraft WHERE country_code IS NULL OR country_reason='mismatch'
                GROUP BY country_reason ORDER BY total DESC,reason""")]
        groups.update(day=today.isoformat(),next_day=tomorrow,more=more)
        if view:
            return groups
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
        return groups
    finally:
        db.execute("DROP TABLE IF EXISTS ranking_airlines")
        db.execute("DROP TABLE ranking_aircraft")


def identification_report(db, now, source, enrichment, page=1):
    if not 1 <= page <= 10000:
        raise ValueError("Invalid page")
    query = """WITH observed AS (
        SELECT c.hex,c.last,c.registration,c.type received_type,i.registration registered,
               aircraft_type(c.type) feed_type,aircraft_type(i.type) metadata_type,
               operator_code(i.airline) metadata_airline,i.due,i.lookup_status,
               coalesce((SELECT callsign FROM daily d WHERE d.hex=c.hex AND callsign!=''
                         ORDER BY day DESC LIMIT 1),'') callsign
        FROM aircraft_catalog c LEFT JOIN aircraft_identity i USING(hex)
        WHERE c.first IS NOT NULL AND c.hex!='000000'
    ), resolved AS (
        SELECT *,coalesce(nullif(flight_operator(callsign),''),metadata_airline,'') airline,
            coalesce(nullif(feed_type,''),metadata_type,'') model_type,
            (feed_type!='' AND metadata_type!='' AND feed_type!=metadata_type)
              OR (flight_operator(callsign)!='' AND metadata_airline!=''
                  AND flight_operator(callsign)!=metadata_airline) conflict
        FROM observed
    ) """
    counts = dict(db.execute(query+"""SELECT count(*) airframes,
        count(nullif(callsign,'')) callsigns,count(nullif(airline,'')) known_airline,
        count(DISTINCT nullif(airline,'')) airlines,count(DISTINCT nullif(model_type,'')) types,
        count(nullif(model_type,'')) known_model,count(CASE WHEN conflict THEN 1 END) conflicts,
        count(CASE WHEN coalesce(due,0)<=? THEN 1 END) pending,
        count(CASE WHEN lookup_status='failed' THEN 1 END) failed FROM resolved""", (now,)).fetchone())
    if not enrichment:
        counts["pending"] = 0
    rows = [dict(row) for row in db.execute(query+"""SELECT hex,last,callsign,
            coalesce(nullif(registration,''),registered,'') registration,received_type,conflict,due,lookup_status,
            CASE WHEN conflict THEN 'conflict' WHEN airline='' AND model_type='' THEN 'operator_and_type'
                 WHEN airline='' THEN 'operator' ELSE 'type' END reason
        FROM resolved WHERE airline='' OR model_type='' OR conflict
        ORDER BY last DESC,hex LIMIT 26 OFFSET ?""", ((page-1)*25,))]
    return {**counts, "scope":"collection", "source":source, "enrichment":enrichment,
            "model_pct":round(100*counts["known_model"]/max(1,counts["airframes"]),1),
            "airline_pct":round(100*counts["known_airline"]/max(1,counts["airframes"]),1),
            "rows":rows[:25],"more":len(rows)>25,"page":page}
