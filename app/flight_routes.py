"""Resolve the current receiver observation against bounded, optional route providers."""
import json
import math
import os
import re
import threading
import time
from collections import OrderedDict, deque
from typing import Protocol
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit
from urllib.request import Request

from receiver_sources import NoRedirect
from urllib.request import build_opener

EARTH = 6371
RADIANS = math.pi/180
CALLSIGN = re.compile(r"[A-Z0-9]{2,12}")
HEX = re.compile(r"[a-f0-9]{6}")
GAP = 1800


def callsign(value):
    cleaned = str(value or "").strip().upper()
    return cleaned if CALLSIGN.fullmatch(cleaned) else ""


def registration(value):
    return re.sub(r"[-\s]", "", str(value or "").upper())


class ObservationIndex:
    def __init__(self):
        self.active = OrderedDict()
        self.serial = 0

    def attach(self, aircraft, timestamp):
        while self.active and next(iter(self.active.values()))[1] < timestamp-GAP:
            self.active.popitem(last=False)
        for plane in aircraft:
            code, call = plane["hex"], callsign(plane.get("flight"))
            previous = self.active.get(code)
            if not previous or previous[0]!=call or timestamp<previous[1] or timestamp-previous[1]>=GAP:
                self.serial += 1
                session = f"{int(timestamp*1000)}-{self.serial}"
            else:
                session = previous[2]
            self.active[code] = (call,timestamp,session)
            self.active.move_to_end(code)
            seen = plane.get("seen_pos",0)
            plane["route_session"] = session
            plane["observation_time"] = timestamp-(seen if type(seen) in (float,int) and 0<=seen<=30 else 0)
        while len(self.active)>6000:
            self.active.popitem(last=False)


def position(point):
    return (isinstance(point,dict) and type(point.get("lat")) in (float,int) and abs(point["lat"])<=90
            and type(point.get("lon")) in (float,int) and abs(point["lon"])<=180)


def geometry(origin,destination):
    a,b = origin["lat"]*RADIANS,destination["lat"]*RADIANS
    d = (destination["lon"]-origin["lon"])*RADIANS
    hav = math.sin((b-a)/2)**2+math.cos(a)*math.cos(b)*math.sin(d/2)**2
    bearing = math.atan2(math.sin(d)*math.cos(b),math.cos(a)*math.sin(b)-math.sin(a)*math.cos(b)*math.cos(d))
    return 2*EARTH*math.asin(math.sqrt(max(0,min(1,hav)))),bearing


def segment(point,origin,destination):
    length,direction = geometry(origin,destination)
    if not 1<=length<=19950:
        return None
    start,bearing = geometry(origin,point)
    end,course = geometry(point,destination)
    d,difference = start/EARTH,bearing-direction
    along = EARTH*math.atan2(math.sin(d)*math.cos(difference),math.cos(d))
    distance = min(start,end) if not 0<=along<=length else EARTH*abs(math.asin(max(-1,min(1,math.sin(d)*math.sin(difference)))))
    track = point.get("track")
    contrary = type(track) in (int,float) and end>100 and abs((track-course/RADIANS+180)%360-180)>105
    # A generous envelope allows routings around airspace, holds and diversions.
    # Track can be reported as a hint and never decides the classification.
    return distance, max(220,min(650,length*.24)), bool(contrary)


def agreement(route,plane):
    points = [route["origin"],*route.get("stops",[]),route["destination"]]
    if not position(plane) or not all(map(position,points)):
        return None
    legs=[result for a,b in zip(points,points[1:]) if (result:=segment(plane,a,b))]
    if not legs:
        return None
    distance,limit,heading=min(legs,key=lambda leg:leg[0]/leg[1])
    return {"distance_km":round(distance),"limit_km":round(limit),
            "outside":distance>limit,"contrary_track":heading}


def airport(raw):
    if not isinstance(raw,dict):
        return None
    aliases={"iata":("iata","iata_code"),"icao":("icao","icao_code"),"city":("city","municipality"),
             "country_code":("country_code","country_iso_name"),"name":("name",)}
    data={key:next((raw[n].strip()[:100] for n in names if isinstance(raw.get(n),str) and raw[n].strip()),None)
          for key,names in aliases.items()}
    if not (re.fullmatch(r"[A-Z0-9]{3}",data["iata"] or "") or re.fullmatch(r"[A-Z0-9]{4}",data["icao"] or "")):
        return None
    coords={"lat":raw.get("lat",raw.get("latitude")),"lon":raw.get("lon",raw.get("longitude"))}
    return {**data,**coords} if position(coords) else data


def route_from(data):
    if not isinstance(data,dict):
        return None
    a,b=airport(data.get("origin")),airport(data.get("destination"))
    if not a or not b:
        return None
    stops=data.get("stops")
    if stops is None:
        stops=[data["midpoint"]] if data.get("midpoint") else []
    if not isinstance(stops,list) or len(stops)>6:
        return None
    return {"origin":a,"destination":b,"stops":[airport(stop) or {} for stop in stops]}


def fetch_json(url,headers=None,payload=None):
    opener=build_opener(NoRedirect())
    headers={**(headers or {}),"Accept":"application/json"}
    body=None
    if payload is not None:
        body=json.dumps(payload,allow_nan=False).encode()
        headers["Content-Type"]="application/json"
    with opener.open(Request(url,data=body,headers=headers),timeout=2.2) as response:
        data=response.read(65537)
    if len(data)>65536:
        raise ValueError("Provider response exceeds limit")
    return json.loads(data)


class RouteProvider(Protocol):
    name: str
    limit: int

    def lookup(self,plane): ...


class ADSBdb:
    name="ADSBdb"
    limit=120

    def lookup(self,plane):
        data=fetch_json("https://api.adsbdb.com/v0/callsign/"+quote(callsign(plane["flight"]),safe=""))
        route=route_from(data.get("response",{}).get("flightroute"))
        return {"route":route,"matched":False} if route else None


class PositionRouteSet:
    limit=20

    def __init__(self,name,url,key=None):
        self.name=name
        self.url=url
        self.key=key

    @staticmethod
    def request(plane):
        return {"callsign":callsign(plane["flight"]),"lat":round(plane["lat"],3),"lng":round(plane["lon"],3)}

    @staticmethod
    def decode(data,call):
        if not isinstance(data,list):
            raise ValueError("Unexpected routeset response")
        for item in data:
            if not isinstance(item,dict) or callsign(item.get("callsign"))!=call:
                continue
            airports=item.get("_airports")
            if not isinstance(airports,list) or not 2<=len(airports)<=8:
                return None
            cleaned=[{**a,"city":a.get("location"),"country_code":a.get("countryiso2")}
                     if isinstance(a,dict) else {} for a in airports]
            route=route_from({"origin":cleaned[0],"stops":cleaned[1:-1],"destination":cleaned[-1]})
            if route:
                return {"route":route,"matched":False,"position_aware":True,"provider_plausible":item.get("plausible") is True}
        return None

    def lookup(self,plane):
        if not position(plane):
            return None
        data=fetch_json(self.url,{"x-api-key":self.key} if self.key else None,{"planes":[self.request(plane)]})
        return self.decode(data,callsign(plane["flight"]))


class BatchedAdsbIm(PositionRouteSet):
    """adsb.im permits opt-in non-commercial HTTP access with 30-second batching."""
    deferred=True

    def __init__(self,contact):
        super().__init__("adsb.im","http://adsb.im/api/0/routeset")
        self.headers={"User-Agent":"ADS-B Flight Center/0.9.5.1 ("+contact+")"}
        self.lock=threading.Lock()
        self.pending=OrderedDict()
        self.answers=OrderedDict()
        self.recent=deque()
        self.timer=None
        self.blocked_until=0

    def lookup(self,plane):
        if not position(plane):
            return None
        call=callsign(plane["flight"])
        key=(plane["hex"],call,plane["route_session"])
        now=time.monotonic()
        with self.lock:
            answer=self.answers.get(key)
            if answer and now<answer[0]:
                return answer[1]
            if now<self.blocked_until or len(self.pending)>=200:
                return {"provider_status":"limited"}
            self.pending[key]=self.request(plane)
            if self.timer is None:
                self.timer=threading.Timer(30,self.flush)
                self.timer.daemon=True
                self.timer.start()
        return {"provider_status":"queued"}

    def flush(self):
        now=time.monotonic()
        with self.lock:
            self.timer=None
            while self.recent and self.recent[0]<=now-3600:
                self.recent.popleft()
            if len(self.recent)>=30:
                self.blocked_until=self.recent[0]+3600
                self.pending.clear()
                return
            rows={}
            used=set()
            for key,plane in list(self.pending.items()):
                if key[1] not in used and len(rows)<100:
                    rows[key]=plane
                    used.add(key[1])
                    self.pending.pop(key)
            if self.pending:
                self.timer=threading.Timer(30,self.flush)
                self.timer.daemon=True
                self.timer.start()
            if not rows:
                return
            self.recent.append(now)
        try:
            raw=fetch_json(self.url,self.headers,{"planes":list(rows.values())})
            values={key:self.decode(raw,key[1]) for key in rows}
        except (OSError,ValueError,TypeError):
            values={key:{"provider_status":"error"} for key in rows}
            with self.lock:
                self.blocked_until=time.monotonic()+300
        with self.lock:
            for key,data in values.items():
                if data:
                    data["checked_at"]=time.time()
                self.answers[key]=(time.monotonic()+(180 if data and data.get("route") else 60),data)
            while len(self.answers)>512:
                self.answers.popitem(last=False)


class LicensedProvider:
    """Station-owned endpoint. Credentials and contractual permission are operator supplied."""
    name="Dostawca stacji"
    limit=30

    def __init__(self,url,key):
        parsed=urlsplit(url)
        if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("RADAR_ROUTE_PROVIDER_URL must be an HTTPS endpoint without credentials")
        self.url=url
        self.key=key

    def lookup(self,plane):
        from urllib.parse import urlencode
        observed=plane["observation_time"]
        params={"hex":plane["hex"],"callsign":callsign(plane.get("flight")),"at":int(observed)}
        if plane.get("r"):
            params["registration"]=plane["r"]
        payload=fetch_json(self.url+"?"+urlencode(params),{"Accept":"application/json","Authorization":"Bearer "+self.key})
        if not isinstance(payload,dict) or not payload.get("flight_id"):
            return None
        event=payload.get("observed_at")
        if (str(payload.get("hex","")).lower()!=plane["hex"] or callsign(payload.get("callsign"))!=params["callsign"]
                or type(event) not in (int,float) or not math.isfinite(event) or abs(event-observed)>300):
            return None
        local_reg,remote_reg=registration(plane.get("r")),registration(payload.get("registration"))
        if local_reg and remote_reg and local_reg!=remote_reg:
            return None
        reported=payload.get("position")
        if not position(reported) or not position(plane) or geometry(plane,reported)[0]>150:
            return None
        route=route_from(payload)
        diverted=airport(payload.get("diverted_to"))
        if route and diverted:
            route["destination"]=diverted
        return {"route":route,"matched":payload.get("route_basis")=="actual" or bool(diverted),
                "event":event,"diverted":bool(diverted)} if route else None


def same_route(a,b):
    def codes(p):
        return {p.get("iata"),p.get("icao")}-{None}
    return all(codes(a[key])&codes(b[key]) for key in ("origin","destination"))


def outcome(evidence,plane,updated):
    records=[]
    for candidate in evidence:
        row=dict(candidate)
        route=row.get("route")
        if route:
            row["geometry"]=agreement(route,plane)
        records.append(row)
    matched=[r for r in records if r.get("route") and r.get("matched") and
             abs(r.get("event",plane["observation_time"])-plane["observation_time"])<=300]
    plausible=[r for r in records if not r.get("matched") and r.get("route") and r.get("geometry") and not r["geometry"]["outside"]]
    positioned=[r for r in plausible if r.get("position_aware") and r.get("provider_plausible")]
    rejected=[r["route"] for r in records if r.get("route") and r.get("position_aware") and not r.get("provider_plausible")]
    verified=matched or positioned or [r for r in plausible if not r.get("position_aware")
                                       and not any(same_route(r["route"],bad) for bad in rejected)]
    selected=None
    if verified and any(not same_route(r["route"],verified[0]["route"]) for r in verified[1:]):
        status="conflict"
    elif verified:
        selected=verified[0]
        status="confirmed" if matched else "probable"
    elif any(r.get("geometry") and (r["geometry"]["outside"] or
              r.get("position_aware") and not r.get("provider_plausible")) for r in records):
        status="conflict"
    else:
        selected=next((r for r in records if r.get("route") and not r.get("matched")),None)
        status="unverified" if selected else "unavailable"
    checked=selected.get("checked_at",updated) if selected else max(
        (r["checked_at"] for r in records if r.get("checked_at")),default=updated)
    return {"status":status,"source":selected["source"] if selected else None,
            "route":selected["route"] if selected else None,"updated_at":checked,
            "observed_at":plane["observation_time"],"session":plane["route_session"],"diagnostics":records}


class Resolver:
    def __init__(self,providers,clock=time.time):
        self.providers=providers
        self.clock=clock
        self.cache=OrderedDict()
        self.recent={provider.name:deque() for provider in providers}
        self.blocked={}
        self.lock=threading.Lock()
        self.slots=threading.BoundedSemaphore(2)
        self.pending=set()

    def lookup(self,plane):
        key=(plane["hex"],callsign(plane.get("flight")),plane["route_session"])
        now=self.clock()
        if not key[1]:
            return outcome([],plane,now)
        with self.lock:
            entry=self.cache.get(key)
            if entry and now<entry[0]:
                self.cache.move_to_end(key)
                return outcome(entry[2],plane,entry[1])
            if key in self.pending or not self.slots.acquire(blocking=False):
                return {**outcome([],plane,now),"pending":True}
            self.pending.add(key)
        try:
            records=[]
            waiting=False
            for provider in self.providers:
                prior=next((r for r in entry[2] if r["source"]==provider.name),None) if entry else None
                if not getattr(provider,"deferred",False) and entry and now-entry[1]<50 and prior and any(
                        r["status"]=="queued" for r in entry[2]):
                    records.append(prior)
                    continue
                with self.lock:
                    hits=self.recent[provider.name]
                    while hits and hits[0]<=now-3600:
                        hits.popleft()
                    deferred=getattr(provider,"deferred",False)
                    allowed=deferred or (len(hits)<provider.limit and (not hits or now-hits[-1]>=1)
                             and now>=self.blocked.get(provider.name,0))
                    if allowed and not deferred:
                        hits.append(now)
                if not allowed:
                    records.append({"source":provider.name,"status":"limited"})
                    continue
                try:
                    data=provider.lookup(plane)
                    if data and data.get("provider_status"):
                        status=data["provider_status"]
                        waiting |= status=="queued"
                        records.append({"source":provider.name,"status":status,"checked_at":data.get("checked_at")})
                        continue
                    records.append({"source":provider.name,"status":"found","checked_at":now,**data} if data else
                                   {"source":provider.name,"status":"missing","checked_at":now})
                    # The routeset services are fallbacks for one another. A second query does not
                    # independently confirm a plausible answer from the first service.
                    if data and data.get("position_aware") and data.get("provider_plausible"):
                        shape=agreement(data["route"],plane)
                        if shape and not shape["outside"]:
                            break
                except HTTPError as error:
                    if error.code==429:
                        with self.lock:
                            self.blocked[provider.name]=now+300
                    records.append({"source":provider.name,"status":"missing" if error.code==404 else "error","checked_at":now})
                except (OSError,ValueError,TypeError,AttributeError):
                    records.append({"source":provider.name,"status":"error","checked_at":now})
            result=outcome(records,plane,now)
            ttl={"confirmed":120,"probable":180,"unverified":90,"conflict":60,"unavailable":20}[result["status"]]
            if any(record["status"]=="limited" for record in records):
                ttl=min(ttl,10)
            if waiting:
                ttl=min(ttl,8)
            with self.lock:
                self.cache[key]=(now+ttl,now,records)
                self.cache.move_to_end(key)
                if len(self.cache)>512:
                    self.cache.popitem(last=False)
            return result
        finally:
            with self.lock:
                self.pending.remove(key)
            self.slots.release()


def configured():
    url,key=os.getenv("RADAR_ROUTE_PROVIDER_URL"),os.getenv("RADAR_ROUTE_PROVIDER_KEY")
    providers=[]
    if url and key:
        try:
            providers.append(LicensedProvider(url,key))
        except ValueError:
            pass
    contact=os.getenv("RADAR_ADSBIM_CONTACT","").strip()
    if re.fullmatch(r"https://[!-~]{4,170}|[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,20}",contact):
        providers.append(BatchedAdsbIm(contact))
    if os.getenv("RADAR_ADSBDB_PERMISSION") == "1" and os.getenv("RADAR_ADSBDB_ROUTES") == "1":
        providers.append(ADSBdb())
    return Resolver(providers)
