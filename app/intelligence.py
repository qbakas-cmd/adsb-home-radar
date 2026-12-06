"""Bounded read models for historical flight analysis."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from math import asin, atan2, cos, radians, sin, sqrt
from time import time
import os
import re
import xml.etree.ElementTree as ET

import operations

GAP = 90
DAY = 86400
DAYS = 30
STARTED = time()
HEX = re.compile("[0-9a-f]{6}")


def split(rows):
    paths = []
    for row in rows:
        record = dict(row)
        if not paths or record["bucket"] - paths[-1][-1]["bucket"] > GAP:
            paths.append([])
        paths[-1].append(record)
    return paths


def sessions(db, code, day, tz, now, start=None):
    if not HEX.fullmatch(code):
        raise ValueError("Invalid ICAO")
    begin = max(0, int(now)-DAYS*DAY)
    end = int(now)+1
    if day:
        date = datetime.strptime(day, "%Y-%m-%d").date()
        begin = max(begin, int(datetime.combine(date,datetime.min.time(),tz).timestamp()))
        end = min(end,int(datetime.combine(date+timedelta(days=1),datetime.min.time(),tz).timestamp()))
    if start is not None:
        begin = max(begin, start)
    # Position storage has at most one sample per aircraft per 30-second bucket.
    rows = db.execute("""SELECT bucket,lat,lon,alt_ft,speed_kt FROM positions
        WHERE hex=? AND bucket>=? AND bucket<? ORDER BY bucket DESC LIMIT 86400""",(code,begin,end))
    paths = split(reversed(rows.fetchall()))
    if start is not None:
        return paths[0] if paths and paths[0][0]["bucket"]==start else []
    return [{"start":p[0]["bucket"],"end":p[-1]["bucket"],"samples":len(p)} for p in paths[-150:][::-1]]


def search(db, query):
    term = query.strip().upper()[:25]
    if not term or not re.fullmatch(r"[A-Z0-9-]+",term):
        return []
    rows = db.execute("""WITH ids AS (
        SELECT hex FROM aircraft_catalog WHERE hex=? OR upper(registration) LIKE ?
        UNION SELECT hex FROM aircraft_identity WHERE upper(registration) LIKE ?
        UNION SELECT hex FROM (SELECT hex FROM daily WHERE upper(callsign) LIKE ?
            ORDER BY day DESC LIMIT 500)
    )
    SELECT ids.hex,coalesce(nullif(i.registration,''),c.registration) registration,
           coalesce(nullif(i.model,''),c.model) model,
           (SELECT callsign FROM daily WHERE hex=ids.hex ORDER BY day DESC LIMIT 1) callsign
    FROM ids LEFT JOIN aircraft_catalog c USING(hex) LEFT JOIN aircraft_identity i USING(hex)
    ORDER BY ids.hex=? DESC,c.last DESC LIMIT 25""",(term.lower(),term+"%",term+"%",term+"%",term.lower()))
    result = [dict(r) for r in rows]
    if not result and HEX.fullmatch(term.lower()):
        result.append({"hex":term.lower(),"registration":"","model":"","callsign":""})
    return result


def traffic(db, end, now):
    if not now-DAYS*DAY <= end <= now+60:
        raise ValueError("Outside history")
    rows = db.execute("""SELECT bucket,hex,lat,lon,alt_ft,speed_kt FROM positions
        WHERE bucket>=? AND bucket<=? ORDER BY bucket DESC,hex LIMIT 16001""",(end-1800,end)).fetchall()
    return {"points":[dict(r) for r in reversed(rows[:16000])],"limited":len(rows)>16000}


def export(rows, code, fmt):
    if fmt=="gpx":
        tree=ET.Element("gpx",version="1.1",creator="ADS-B Flight Center",xmlns="http://www.topografix.com/GPX/1/1")
        track=ET.SubElement(tree,"trk")
        ET.SubElement(track,"name").text=code
        segment=ET.SubElement(track,"trkseg")
        for r in rows:
            point=ET.SubElement(segment,"trkpt",lat=str(r["lat"]),lon=str(r["lon"]))
            if r["alt_ft"] is not None:
                ET.SubElement(point,"ele").text=str(round(r["alt_ft"]*.3048,1))
            ET.SubElement(point,"time").text=datetime.fromtimestamp(r["bucket"],timezone.utc).isoformat()
    elif fmt=="kml":
        tree=ET.Element("kml",xmlns="http://www.opengis.net/kml/2.2")
        place=ET.SubElement(tree,"Placemark")
        ET.SubElement(place,"name").text=code
        line=ET.SubElement(place,"LineString")
        ET.SubElement(line,"altitudeMode").text="clampToGround"
        ET.SubElement(line,"coordinates").text=" ".join(f"{r['lon']},{r['lat']}" for r in rows)
    else:
        raise ValueError("Invalid export")
    return ET.tostring(tree,encoding="utf-8",xml_declaration=True)


def period_stats(db, now, tz, days):
    today=datetime.fromtimestamp(now,tz).date()
    dates=[(today-timedelta(days=i)).isoformat() for i in range(days-1,-1,-1)]
    start=dates[0]
    totals=dict(db.execute("SELECT day,count(*) FROM daily WHERE day>=? GROUP BY day",(start,)))
    details=dict(db.execute("SELECT count(DISTINCT hex) aircraft FROM daily WHERE day>=?",(start,)).fetchone())
    before=(today-timedelta(days=days*2-1)).isoformat()
    details["previous"]=db.execute("SELECT count(DISTINCT hex) FROM daily WHERE day>=? AND day<?",(before,start)).fetchone()[0]
    hours=dict(db.execute("""SELECT hour,count(*) FROM observation_summary WHERE day>=?
        AND hour BETWEEN 0 AND 23 GROUP BY hour""",(start,)))
    headings=[dict(r) for r in db.execute("""SELECT heading label,count(*) total FROM observation_summary
        WHERE day>=? AND heading!='' GROUP BY heading ORDER BY total DESC LIMIT 12""",(start,))]
    operators=[dict(r) for r in db.execute("""SELECT airline label,count(DISTINCT hex) total FROM observation_summary
        WHERE day>=? AND airline!='' GROUP BY airline ORDER BY total DESC LIMIT 8""",(start,))]
    models=[dict(r) for r in db.execute("""WITH items AS (
        SELECT d.hex,coalesce(nullif(i.type,''),c.type) label FROM daily d
        JOIN aircraft_catalog c USING(hex) LEFT JOIN aircraft_identity i USING(hex) WHERE d.day>=?)
        SELECT label,count(DISTINCT hex) total FROM items WHERE label!='' GROUP BY label ORDER BY total DESC LIMIT 8""",(start,))]
    elevations=dict(db.execute("""SELECT CASE WHEN max_alt_ft<9842 THEN 0
        WHEN max_alt_ft<19685 THEN 1 WHEN max_alt_ft<29527 THEN 2 ELSE 3 END band,count(*)
        FROM daily WHERE day>=? AND max_alt_ft IS NOT NULL GROUP BY band""",(start,)))
    begin = datetime.combine(today-timedelta(days=days-1),datetime.min.time(),tz).timestamp()
    recent=[dict(r) for r in db.execute("""SELECT hex,first,model,registration FROM aircraft_catalog
        WHERE first>=? ORDER BY first DESC LIMIT 8""",(begin,))]
    return {**details,"days":[{"label":d,"total":totals.get(d,0)} for d in dates],
            "hours":[{"label":f"{h:02d}:00","total":hours.get(h,0)} for h in range(24)],
            "headings":headings,"operators":operators,"models":models,"recent":recent,
            "elevations":[{"label":label,"total":elevations.get(i,0)} for i,label in enumerate(
                ("< 3 km","3–6 km","6–9 km","≥ 9 km"))]}


def antenna(db, now, days):
    origin=operations.site(db)
    begin=radians(origin["lat"])
    cells=defaultdict(list)
    peak=None
    # Use up to 2,000 evenly spaced 30-second buckets across the requested period.
    cadence=max(30, 30*round(days*DAY/60000))
    rows=db.execute("""SELECT p.bucket,p.lat,p.lon,p.alt_ft,p.hex FROM positions p
       WHERE bucket>=? AND alt_ft IS NOT NULL AND bucket%?=0 ORDER BY bucket DESC LIMIT 90001""",
       (int(now)-days*DAY,cadence)).fetchall()
    for r in rows[:90000]:
        lat,delta=radians(r["lat"]),radians(r["lon"]-origin["lon"])
        a=sin((lat-begin)/2)**2+cos(begin)*cos(lat)*sin(delta/2)**2
        km=12742*asin(sqrt(min(1,max(0,a))))
        angle=atan2(sin(delta)*cos(lat),cos(begin)*sin(lat)-sin(begin)*cos(lat)*cos(delta))
        sector=int((angle*180/3.141592653589793)%360//5)
        band=min(3,max(0,int(r["alt_ft"]*.3048//3000)))
        cells[sector,band].append(km)
        if peak is None or km>peak["km"]:
            peak={"hex":r["hex"],"bucket":r["bucket"],"km":round(km,2)}
    output=[]
    for (sector,band), values in cells.items():
        values.sort()
        output.append({"sector":sector,"band":band,"km":round(values[-1],1),
                       "mean":round(sum(values)/len(values),1),
                       "median":round(values[len(values)//2],1),"samples":len(values)})
    return {"cells":output,"sampled":cadence>30 or len(rows)>90000,"interval":cadence,"peak":peak}


def diagnostics(db_file):
    result={"uptime":int(time()-STARTED),"db_bytes":None,"rss_bytes":None,"cpu_seconds":None}
    try:
        result["db_bytes"]=os.stat(db_file).st_size
    except OSError:
        pass
    try:
        with open("/proc/self/status",encoding="utf-8") as file:
            for line in file:
                if line.startswith("VmRSS:"):
                    result["rss_bytes"]=int(line.split()[1])*1024
                    break
    except (OSError,ValueError):
        pass
    usage=os.times()
    result["cpu_seconds"]=round(usage.user+usage.system,2)
    return result

