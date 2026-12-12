"""Read models for the visual views. Existing history tables remain compatible."""
import math
from collections import defaultdict
from datetime import datetime, timedelta

from metadata import military_flag
import collection
import operations
from identification import aircraft_type, operator_code

PERIODS = {"1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000}
RECORDS = {
    "highest": ("daily", "max_alt_ft", "DESC"),
    "lowest": ("daily", "min_alt_ft", "ASC"),
    "fastest": ("daily", "max_speed_kt", "DESC"),
    "slowest": ("observation_summary", "slow_kt", "ASC"),
    "closest": ("observation_summary", "distance_km", "ASC"),
}


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS aircraft_identity (
        hex TEXT PRIMARY KEY, due INTEGER NOT NULL DEFAULT 0, registration TEXT, model TEXT,
        type TEXT, operator TEXT, airline TEXT, military INTEGER) WITHOUT ROWID""")
    db.execute("CREATE INDEX IF NOT EXISTS aircraft_identity_due ON aircraft_identity(due,hex)")
    columns = {row[1] for row in db.execute("PRAGMA table_info(aircraft_identity)")}
    for name in ("manufacturer", "lookup_status"):
        if name not in columns:
            db.execute(f"ALTER TABLE aircraft_identity ADD COLUMN {name} TEXT")
    db.execute("CREATE INDEX IF NOT EXISTS daily_hex_day ON daily(hex,day DESC)")
    db.execute("CREATE INDEX IF NOT EXISTS summary_hex_day ON observation_summary(hex,day DESC)")
    db.execute("""CREATE TABLE IF NOT EXISTS visual_migrations (
        name TEXT PRIMARY KEY) WITHOUT ROWID""")
    migrated = db.execute("INSERT OR IGNORE INTO visual_migrations VALUES ('identity-091')").rowcount
    if migrated:
        db.execute("""INSERT OR IGNORE INTO aircraft_catalog
            SELECT hex,'','','',0,0,min(first),max(last) FROM daily GROUP BY hex""")
        db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) SELECT hex FROM aircraft_catalog")
        db.execute("INSERT OR IGNORE INTO aircraft_identity(hex) SELECT hex FROM favorites")


def queue(db, daily_rows):
    db.executemany("INSERT OR IGNORE INTO aircraft_identity(hex) VALUES (?)",
                   ((row[1],) for row in daily_rows))
    db.executemany("""INSERT INTO aircraft_catalog VALUES (?,'','','',0,0,?,?)
        ON CONFLICT(hex) DO UPDATE SET first=min(COALESCE(first,excluded.first),excluded.first),
            last=max(COALESCE(last,excluded.last),excluded.last)
        WHERE first IS NULL OR last IS NULL OR excluded.first<first OR excluded.last>last""",
                   ((row[1], row[2], row[3]) for row in daily_rows))


def annotate(db, aircraft):
    # Batch cached database information without waiting for any network lookups.
    hexes = [plane["hex"] for plane in aircraft]
    found = {}
    for start in range(0, len(hexes), 400):
        keys = hexes[start:start+400]
        sql = "SELECT * FROM aircraft_identity WHERE hex IN (" + ",".join("?" for _ in keys) + ")"
        found.update((row["hex"], row) for row in db.execute(sql, keys))
    for plane in aircraft:
        row = found.get(plane["hex"])
        if not row:
            continue
        if row["military"]:
            flags = plane.get("dbFlags")
            plane["dbFlags"] = (int(flags) if type(flags) in (float, int) else 0) | 1
        for field, column in (("t","type"),("desc","model"),("r","registration"),
                              ("operator","operator"),("airline","airline"),("manufacturer","manufacturer")):
            if field in ("desc", "manufacturer") and plane.get("t") and aircraft_type(row["type"]) not in ("", plane["t"]):
                continue
            value = aircraft_type(row[column]) if field == "t" else row[column]
            if value and not plane.get(field):
                plane[field] = value


def next_identity(db, current, now):
    # Alternate recent live aircraft and historical work in one bounded worker.
    for index in range(0, len(current), 300):
        keys = current[index:index+300]
        row = db.execute("SELECT hex FROM aircraft_identity WHERE due<=? AND hex IN ("
                         + ",".join("?" for _ in keys) + ") ORDER BY due,hex LIMIT 1",
                         (now, *keys)).fetchone()
        if row:
            return row[0]
    row = db.execute("SELECT hex FROM aircraft_identity WHERE due<=? ORDER BY due,hex LIMIT 1", (now,)).fetchone()
    return row[0] if row else None


def write_identity(db, code, result, now):
    if not result:
        db.execute("UPDATE aircraft_identity SET due=?, lookup_status='failed' WHERE hex=?", (now+21600, code))
        return
    flag = military_flag(result.get("flags"))
    complete = bool(aircraft_type(result.get("icao_type")) and result.get("registration"))
    db.execute("""UPDATE aircraft_identity SET due=?, lookup_status=?,
        registration=COALESCE(?,registration), model=COALESCE(?,model),
        type=COALESCE(?,type), operator=COALESCE(?,operator), airline=COALESCE(?,airline),
        military=COALESCE(?,military), manufacturer=COALESCE(?,manufacturer) WHERE hex=?""",
        (now+(604800 if complete else 21600), "complete" if complete else "partial", result.get("registration"), result.get("model"),
         aircraft_type(result.get("icao_type")) or None, result.get("operator"),
         operator_code(result.get("operator_icao")) or None, flag, result.get("manufacturer"), code))

    # Hex metadata can fill airframe fields, but cannot identify an operator for a past flight.
    db.execute("""UPDATE collection_session_events SET type=coalesce(type,?),
        registration=coalesce(registration,?) WHERE hex=? AND last_seen IS NOT NULL
        AND ((type IS NULL AND ? IS NOT NULL) OR (registration IS NULL AND ? IS NOT NULL))""",
        (aircraft_type(result.get("icao_type")) or None, result.get("registration"), code,
         aircraft_type(result.get("icao_type")) or None, result.get("registration")))


CATALOG = """WITH items AS (
    SELECT c.hex,COALESCE(NULLIF(i.registration,''),NULLIF(c.registration,''),'') registration,
       COALESCE(NULLIF(c.model,''),CASE WHEN aircraft_type(c.type)='' OR aircraft_type(c.type)=aircraft_type(i.type) THEN i.model END,'') model,
       COALESCE(NULLIF(aircraft_type(c.type),''),aircraft_type(i.type)) type,
       COALESCE(i.operator,'') operator,
       COALESCE(NULLIF((SELECT flight_operator(d.callsign) FROM daily d
           WHERE hex=c.hex ORDER BY day DESC LIMIT 1),''),operator_code(i.airline)) airline,
       max(c.military,COALESCE(i.military,0)) military,
       f.hex IS NOT NULL favorite, coalesce(s.sessions,c.visits) visits, c.first, c.last, coalesce(i.manufacturer,'') manufacturer,
       (SELECT callsign FROM daily WHERE hex=c.hex ORDER BY day DESC LIMIT 1) callsign,
       coalesce(s.sessions,0) sessions,
       (SELECT count(*) FROM daily WHERE hex=c.hex) known_days
    FROM aircraft_catalog c LEFT JOIN aircraft_identity i USING(hex) LEFT JOIN favorites f USING(hex)
    LEFT JOIN collection_sessions s USING(hex)
    UNION ALL SELECT f.hex,COALESCE(i.registration,''),COALESCE(i.model,''),COALESCE(i.type,''),
        COALESCE(i.operator,''),COALESCE(i.airline,''),COALESCE(i.military,0),1,0,NULL,NULL,
        coalesce(i.manufacturer,''),NULL,0,0
    FROM favorites f LEFT JOIN aircraft_identity i USING(hex)
    WHERE NOT EXISTS (SELECT 1 FROM aircraft_catalog c WHERE c.hex=f.hex)
)"""


def gallery(db, params):
    db.create_function("registration_country",2,collection.country,deterministic=True)
    db.create_function("flight_category",4,flight_category,deterministic=True)
    page = max(1, min(100000, int(params.get("page", ["1"])[0])))
    where, args = [], []
    for field in ("operator", "model"):
        term = params.get(field, [""])[0].strip()[:100]
        if term:
            fields = ("operator", "airline") if field == "operator" else ("model", "type")
            parts = [f"instr(lower({col}), lower(?)) > 0" for col in fields]
            args.extend((term, term))
            if field == "operator":
                aliases = [code for code in params.get("carrier_codes", [""])[0].split(",")
                           if len(code) == 3 and code.isascii() and code.isalpha()][:25]
                if aliases:
                    parts.append("airline IN (" + ",".join("?" for _ in aliases) + ")")
                    args.extend(aliases)
            where.append("(" + " OR ".join(parts) + ")")
    term = params.get("q", [""])[0].strip()[:100]
    if term:
        where.append("(instr(lower(hex||' '||registration||' '||model||' '||type),lower(?))>0)")
        args.append(term)
    category = params.get("category", [""])[0]
    if category in ("civil", "military"):
        where.append("military=?" )
        args.append(int(category == "military"))
    elif category in ("rescue","cargo","helicopter"):
        where.append("flight_category(type,callsign,airline,military)=?")
        args.append(category)
    for key, expression in (("manufacturer","manufacturer"),("country","registration_country(registration,hex)")):
        if params.get(key,[""])[0]:
            where.append(f"instr(lower({expression}),lower(?))>0")
            args.append(params[key][0][:100])
    if params.get("rarity",[""])[0]=="rare":
        where.append("type IN (SELECT achievement FROM collection_awards WHERE kind='rare')")
    if params.get("favorite", [""])[0] == "1":
        where.append("favorite")
    recognized = params.get("known", [""])[0]
    if recognized in ("known", "unknown"):
        where.append("(model!='' OR type!='')" if recognized == "known" else "(model='' AND type='')")
    if params.get("hex", [""])[0]:
        where.append("hex=?")
        args.append(params["hex"][0])
    clause = " WHERE " + " AND ".join(where) if where else ""
    order = {"last": "last DESC", "first": "first ASC", "visits": "sessions DESC,last DESC",
             "rare":"(type IN (SELECT achievement FROM collection_awards WHERE kind='rare')) DESC,sessions,last DESC"}
    ordering = order.get(params.get("sort", ["last"])[0], order["last"])
    count = db.execute(CATALOG+" SELECT count(*) FROM items"+clause, args).fetchone()[0]
    size = 20
    page = min(page, max(1, math.ceil(count/size)))
    rows = db.execute(CATALOG+" SELECT * FROM items"+clause+f" ORDER BY {ordering},hex LIMIT ? OFFSET ?",
                      (*args, size, (page-1)*size))
    return {"rows":[{**dict(row),"country":collection.country(row["registration"],row["hex"])} for row in rows],
            "total":count, "page":page, "pages":max(1,math.ceil(count/size))}


def flight_category(kind, callsign, airline, military):
    if military:
        return "military"
    if str(callsign or "").upper().startswith(("LPR","RATOWNIK")):
        return "rescue"
    if str(airline or callsign or "").upper()[:3] in ("FDX","UPS","DHK","CLX","GTI","ABW","CKS","BCS"):
        return "cargo"
    if collection.HELICOPTER.match(kind or ""):
        return "helicopter"
    return "civil"


def records(db, period, timezone, now):
    if period not in {"today","7d","30d","all"}:
        raise ValueError("Invalid records period")
    days = {"today": 0, "7d": 6, "30d": 29, "all": 365000}
    since = (datetime.fromtimestamp(now, timezone).date()-timedelta(days=days[period])).isoformat() if period != "all" else ""
    result = {}
    for name, (table, field, order) in RECORDS.items():
        aggregate = "max" if order == "DESC" else "min"
        # SQLite returns the accompanying day and callsign from the row with
        # the sole min/max aggregate. Join details only for the 20 winners.
        rows = db.execute(f"""WITH ranked AS (
            SELECT hex,callsign,day,{aggregate}({field}) AS best
            FROM {table} WHERE day>=? AND {field} IS NOT NULL
            GROUP BY hex ORDER BY best {order},day DESC,hex LIMIT 20
        )
        SELECT r.hex,r.callsign,r.day,r.best AS {field},COALESCE(i.registration,c.registration) registration,
               COALESCE(i.model,c.model) model, COALESCE(i.type,c.type) type,
               i.operator,i.airline,max(COALESCE(c.military,0),COALESCE(i.military,0)) military
        FROM ranked r LEFT JOIN aircraft_catalog c USING(hex) LEFT JOIN aircraft_identity i USING(hex)
        ORDER BY r.best {order},r.day DESC,r.hex""", (since,))
        result[name] = [dict(row) for row in rows]
    result["farthest"] = [dict(row) for row in db.execute("""SELECT f.hex,f.callsign,f.day,
        f.distance_km,f.observed,c.model,c.registration,c.type
        FROM range_record f LEFT JOIN aircraft_catalog c USING(hex)
        WHERE f.day>=? ORDER BY f.distance_km DESC LIMIT 20""",(since,))]
    for row in result["farthest"]:
        row["evidence"] = operations.range_evidence(db,row)
    result["range_history"] = [dict(row) for row in db.execute("""SELECT hex,day,observed,distance_km
        FROM range_record WHERE day>=? ORDER BY observed DESC LIMIT 25""",(since,))]
    return result


def map_history(db, period, mode, now, min_alt=None, max_alt=None, category="all"):
    duration = PERIODS[period]
    if mode not in {"density","tracks"}:
        raise ValueError("Unknown map mode")
    earliest = db.execute("SELECT min(bucket) FROM positions").fetchone()[0]
    cutoff = max(int(now)-duration, earliest or int(now))
    window = max(1, int(now)-cutoff+1)
    slices = min(96, max(1, math.ceil(window/900)))
    width = math.ceil(window/slices)
    budget = 120000 if mode == "density" else 14000
    limit = budget//slices
    rows = []
    sampled = False
    for start in range(cutoff, int(now)+1, width):
        end = min(start+width, int(now)+1)
        batch = list(db.execute("""SELECT bucket,hex,lat,lon,alt_ft FROM positions
                            WHERE bucket>=? AND bucket<? ORDER BY bucket,hex LIMIT ?""",
                                (start,end,limit+1)))
        sampled |= len(batch)>limit
        rows.extend(batch[:limit])
    if category!="all":
        db.create_function("flight_category",4,flight_category,deterministic=True)
        matching={r[0] for r in db.execute(CATALOG+""" SELECT hex FROM items
             WHERE flight_category(type,callsign,airline,military)=?""",(category,))}
        rows=[r for r in rows if r["hex"] in matching]
    if min_alt is not None or max_alt is not None:
        rows=[r for r in rows if r["alt_ft"] is not None
              and (min_alt is None or r["alt_ft"]*.3048>=min_alt)
              and (max_alt is None or r["alt_ft"]*.3048<max_alt)]
    last_seen={}
    sessions={}
    result = {"earliest":earliest, "sampled":sampled, "samples":len(rows),
              "aircraft":len({r["hex"] for r in rows})}
    if mode == "density":
        cells = defaultdict(lambda: [0,set(),set()])
        for row in rows:
            key = (round(row["lat"],1),round(row["lon"],1))
            code,t=row["hex"],row["bucket"]
            if code not in last_seen or t-last_seen[code]>=1800: sessions[code]=t
            last_seen[code]=t
            cells[key][0] += 1
            cells[key][1].add(code)
            cells[key][2].add((code,sessions[code]))
        ranked = sorted(cells.items(),key=lambda item:item[1][0],reverse=True)
        result["cells"] = [[*key,count,len(unique)] for key,(count,unique,_) in ranked[:6500]]
        result["cell_sessions"] = [len(visits) for _,(_,_,visits) in ranked[:6500]]
        result["limited"] = len(ranked)>6500
        return result
    tracks, states = [], {}
    for row in rows:
        key = row["hex"]
        prev, path = states.get(key,(0,[]))
        point = [round(row["lat"],5),round(row["lon"],5)]
        if row["bucket"]-prev>120:
            path = []
            tracks.append(path)
        path.append(point)
        states[key] = (row["bucket"],path)
    paths = [track for track in tracks if len(track)>1]
    result["tracks"] = sorted(paths,key=len,reverse=True)[:350]
    result["limited"] = len(paths)>350
    return result
