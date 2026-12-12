"""Read the Command Center telemetry from reception history and the current feed."""
import time
from datetime import datetime, timedelta

import operations
import collection
from identification import register_sql

BUCKET = 3600


def trails(db, aircraft, now=None):
    now = time.time() if now is None else now
    codes = {plane["hex"] for plane in aircraft}
    if not codes:
        return {}
    result = {}
    cutoff = int(now)-540
    for row in db.execute("""SELECT hex,lat,lon,bucket,alt_ft,speed_kt FROM positions
        WHERE bucket>=? AND bucket<=? ORDER BY bucket DESC LIMIT 18000""",(cutoff,int(now))):
        if row["hex"] in codes:
            track = result.setdefault(row["hex"],[])
            if len(track)<18:
                track.append({"lat":row["lat"],"lon":row["lon"],"bucket":row["bucket"],"alt_baro":row["alt_ft"],"gs":row["speed_kt"]})
    return {hex_code:track[::-1] for hex_code,track in result.items() if track}


def summary(db, timezone, receiver, now=None, mode="LOCAL"):
    register_sql(db)
    now = time.time() if now is None else now
    day = datetime.fromtimestamp(now, timezone).date().isoformat()
    result = dict(db.execute("""SELECT count(*) detected, max(d.max_alt_ft) highest,
        max(d.max_speed_kt) fastest,
        count(DISTINCT coalesce(nullif(aircraft_type(c.type),''),nullif(aircraft_type(i.type),''))) models
        FROM daily d LEFT JOIN aircraft_catalog c USING(hex)
        LEFT JOIN aircraft_identity i USING(hex) WHERE d.day=?""",(day,)).fetchone())
    local_day = datetime.fromtimestamp(now, timezone).date()
    start = datetime.combine(local_day, datetime.min.time(), timezone).timestamp()
    end = datetime.combine(local_day+timedelta(days=1), datetime.min.time(), timezone).timestamp()
    result["airlines"] = len(collection.operators_in_period(db,day,day,start,end))
    result["closest"] = db.execute("SELECT min(distance_km) FROM observation_summary WHERE day=?",(day,)).fetchone()[0]
    origin = operations.site(db)
    result["range"] = db.execute("SELECT max(km) FROM reception WHERE lat=? AND lon=?",
                                 (origin["lat"],origin["lon"])).fetchone()[0]
    peak = db.execute("SELECT hex,observed,distance_km FROM range_record ORDER BY distance_km DESC LIMIT 1").fetchone()
    result["recorded_range"] = result["range"]
    verified = None
    if mode=="LOCAL" and result["recorded_range"] is not None:
        candidates=db.execute("""SELECT hex,observed,distance_km FROM range_record WHERE distance_km<=?
            ORDER BY distance_km DESC LIMIT 64""",(result["recorded_range"]+.05,))
        verified=next((row["distance_km"] for row in candidates
                       if operations.range_evidence(db,row)["quality"]=="consistent"),None)
        running=db.execute("SELECT km FROM verified_reception WHERE lat=? AND lon=?",
                           (origin["lat"],origin["lon"])).fetchone()
        if running:
            verified=max(running[0],verified or 0)
    result["range"] = verified
    result["range_quality"] = "consistent" if verified is not None else "unknown"
    result["recorded_range_quality"] = operations.range_evidence(db,peak)["quality"] if peak else "unknown"
    result["collection"] = {"airframes": db.execute("SELECT count(*) FROM collection_sessions").fetchone()[0],
                            **{row[0]:row[1] for row in db.execute(
                                """SELECT kind,count(*) FROM collection_awards
                                WHERE kind IN ('model','airline') GROUP BY kind""")}}
    local = datetime.fromtimestamp(now, timezone)
    end_start = int(now)-local.minute*60-local.second
    start = end_start-23*BUCKET
    observed = dict(db.execute("""SELECT (bucket-?)/? period,count(DISTINCT hex) tracks
        FROM positions WHERE bucket>=? AND bucket<=? GROUP BY period""",(start,BUCKET,start,int(now))))
    minutes = dict(db.execute("SELECT minute,flags FROM receiver_minutes WHERE minute BETWEEN ? AND ?",
                             (start//60,int(now)//60)))
    traffic = []
    for i in range(24):
        bucket = start+i*BUCKET
        flags = [minutes.get(m, 0) for m in range(bucket//60, min((bucket+BUCKET)//60, int(now)//60+1))]
        received = observed.get(i, 0)
        if any(f & 2 for f in flags):
            quality = "offline"
        elif (mode=="LOCAL" and not all(f == 1 for f in flags)) or (mode=="INTERNET" and not any(f == 1 for f in flags)):
            quality = "missing"
        else:
            quality = "online"
        traffic.append({"at":bucket,"count":received,"quality":quality})
    legacy_start = int(now)//1800*1800-47*1800
    legacy = dict(db.execute("""SELECT bucket/1800,count(DISTINCT hex) FROM positions
        WHERE bucket BETWEEN ? AND ? GROUP BY 1""",(legacy_start,int(now))))
    result["traffic"] = [legacy.get(t//1800,0) for t in range(legacy_start,legacy_start+86400,1800)]
    result["traffic_hours"] = traffic
    result["traffic_timezone"] = str(timezone)
    result["receiver"] = receiver
    return result
