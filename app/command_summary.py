"""Read the Command Center telemetry from reception history and the current feed."""
import time
from datetime import datetime

import operations

BUCKET = 1800


def trails(db, aircraft, now=None):
    now = time.time() if now is None else now
    codes = {plane["hex"] for plane in aircraft}
    if not codes:
        return {}
    result = {}
    cutoff = int(now)-540
    for row in db.execute("""SELECT hex,lat,lon FROM positions
        WHERE bucket>=? AND bucket<=? ORDER BY bucket DESC LIMIT 18000""",(cutoff,int(now))):
        if row["hex"] in codes:
            track = result.setdefault(row["hex"],[])
            if len(track)<18:
                track.append({"lat":row["lat"],"lon":row["lon"]})
    return {hex_code:track[::-1] for hex_code,track in result.items() if track}


def summary(db, timezone, receiver, now=None):
    now = time.time() if now is None else now
    day = datetime.fromtimestamp(now, timezone).date().isoformat()
    result = dict(db.execute("""SELECT count(*) detected, max(d.max_alt_ft) highest,
        max(d.max_speed_kt) fastest,
        count(DISTINCT coalesce(nullif(i.type,''),nullif(c.type,''))) models,
        count(DISTINCT coalesce(nullif(i.airline,''), CASE
            WHEN upper(substr(d.callsign,1,3)) GLOB '[A-Z][A-Z][A-Z]'
                 AND substr(d.callsign,4,1) GLOB '[0-9]' THEN upper(substr(d.callsign,1,3))
        END)) airlines
        FROM daily d LEFT JOIN aircraft_catalog c USING(hex)
        LEFT JOIN aircraft_identity i USING(hex) WHERE d.day=?""",(day,)).fetchone())
    result["closest"] = db.execute("SELECT min(distance_km) FROM observation_summary WHERE day=?",(day,)).fetchone()[0]
    origin = operations.site(db)
    result["range"] = db.execute("SELECT max(km) FROM reception WHERE lat=? AND lon=?",
                                 (origin["lat"],origin["lon"])).fetchone()[0]
    result["collection"] = {"airframes": db.execute("SELECT count(*) FROM collection_sessions").fetchone()[0],
                            **{row[0]:row[1] for row in db.execute(
                                """SELECT kind,count(*) FROM collection_awards
                                WHERE kind IN ('model','airline') GROUP BY kind""")}}
    start = int(now)//BUCKET*BUCKET-47*BUCKET
    observed = dict(db.execute("""SELECT bucket/? period,count(DISTINCT hex) tracks
        FROM positions WHERE bucket>=? AND bucket<=? GROUP BY period""",(BUCKET,start,int(now))))
    result["traffic"] = [observed.get(bucket//BUCKET,0) for bucket in range(start,start+48*BUCKET,BUCKET)]
    result["receiver"] = receiver
    return result
