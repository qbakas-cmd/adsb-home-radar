"""Validated station configuration, compatible with deployment environment variables."""
import hmac
import json
import os
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import operations
from internet_sources import options, selection
from receiver_sources import DISCOVERY, PLANNED, LocalSource, discover, feed_url

VERSION = "0.9.6.1-beta"
THEMES = {"control","beskidy","night","daylight"}


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS station_config (
        id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)""")
    db.execute("CREATE TABLE IF NOT EXISTS active_observation_source (id INTEGER PRIMARY KEY CHECK(id=1), mode TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS source_quota (provider TEXT PRIMARY KEY, due REAL NOT NULL)")


def active_mode(db):
    row = db.execute("SELECT mode FROM active_observation_source WHERE id=1").fetchone()
    return row[0] if row and row[0]=="INTERNET" else "LOCAL"


def set_mode(db,mode):
    db.execute("INSERT OR REPLACE INTO active_observation_source VALUES (1,?)",(mode,))


def read(db, legacy_feed=""):
    row = db.execute("SELECT data FROM station_config WHERE id=1").fetchone()
    if row:
        return {**json.loads(row[0]),"site":operations.site(db),"ready":True}
    site_set = db.execute("SELECT 1 FROM receiving_site WHERE singleton=1").fetchone() is not None
    try:
        legacy_feed=feed_url(legacy_feed)
    except ValueError:
        legacy_feed=""
    return {"ready":bool(legacy_feed),"mode":"LOCAL","feed":legacy_feed,
            "timezone":os.getenv("TZ") or "UTC","site":operations.site(db),"site_set":site_set}


def public(config):
    return {**{key:value for key,value in config.items() if key!="feed"}, "providers":options()}


def authorized(token):
    expected = os.getenv("RADAR_SETUP_TOKEN","")
    return bool(expected) and isinstance(token,str) and hmac.compare_digest(token.encode(),expected.encode())


def validate(value):
    mode = value.get("mode")
    if mode == "LOCAL":
        source = {"feed":feed_url(value.get("feed"))}
    elif mode == "INTERNET":
        provider, _, _, radius = selection(value)
        source = {"provider":provider,"radius":radius}
    else:
        raise ValueError("Wybierz LOCAL lub INTERNET. HYBRID jest planowany.")
    name = value.get("name")
    if not isinstance(name,str) or not name.strip() or len(name.strip())>28:
        raise ValueError("Nazwa stacji musi mieć od 1 do 28 znaków")
    zone = value.get("timezone")
    if not isinstance(zone,str) or not zone or len(zone)>64:
        raise ValueError("Wpisz strefę IANA, np. Europe/Warsaw")
    if zone!="UTC":
        try:
            ZoneInfo(zone)
        except (ValueError,ZoneInfoNotFoundError) as error:
            raise ValueError("Nieznana strefa czasowa") from error
    units, theme, brightness = value.get("units"),value.get("theme"),value.get("night_brightness")
    if units not in ("metric","aviation") or theme not in THEMES or type(brightness) is not int or not 20<=brightness<=100:
        raise ValueError("Nieprawidłowe ustawienia wyglądu lub jednostek")
    return {"mode":mode,**source,"name":name.strip(),"timezone":zone,
            "units":units,"theme":theme,"night_brightness":brightness,"site_set":True}


def save(db, value):
    config = validate(value)
    site = value.get("site")
    if not isinstance(site,dict):
        raise ValueError("Podaj współrzędne stacji")
    location = operations.save_site(db,site)
    db.execute("INSERT OR REPLACE INTO station_config VALUES (1,?)",(json.dumps(config,allow_nan=False),))
    return {**config,"site":location,"ready":True}


def probe(data):
    if data.get("discover") is True:
        additional = [v.strip() for v in os.getenv("RADAR_DISCOVERY_URLS","").split(",") if v.strip()]
        return discover([*additional[:2],*DISCOVERY])
    return LocalSource(data.get("feed")).preview()

