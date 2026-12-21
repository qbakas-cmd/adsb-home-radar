"""Position-only internet feeds and a shared, rate-limited snapshot cache."""
from collections import OrderedDict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import math
import os
import threading
import time
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from operations import distance_km
from receiver_sources import MAX_BYTES, NoRedirect, normalize

RADII = (25, 50, 100, 150, 200, 300, 400)
PROVIDERS = {"adsb-lol": {"name": "adsb.lol", "homepage": "https://www.adsb.lol/",
                          "license": "https://opendatacommons.org/licenses/odbl/1-0/",
                          "radii": RADII}}


class SourceUnavailable(ValueError):
    def __init__(self,message,kind="connection"):
        super().__init__(message)
        self.kind=kind


class PollPending(SourceUnavailable):
    pass


def options():
    return [{"id": name, **details} for name, details in PROVIDERS.items()]


def selection(data):
    provider = data.get("provider", "adsb-lol")
    radius = data.get("radius", 100)
    site = data.get("site")
    if not isinstance(provider, str) or provider not in PROVIDERS or type(radius) is not int or radius not in PROVIDERS[provider]["radii"]:
        raise ValueError("Wybierz dostępnego dostawcę i promień obserwacji.")
    if not isinstance(site, dict):
        raise ValueError("Podaj współrzędne stacji.")
    for key, limit in (("lat", 90), ("lon", 180)):
        value = site.get(key)
        if type(value) not in (int, float) or not -limit <= value <= limit:
            raise ValueError("Nieprawidłowe współrzędne stacji.")
    return provider, round(site["lat"], 3), round(site["lon"], 3), radius


def aircraft_snapshot(data, now, latitude, longitude, radius):
    stamp = data.get("now") if isinstance(data, dict) else None
    if type(stamp) not in (int, float) or not math.isfinite(stamp):
        raise SourceUnavailable("Dostawca nie podał czasu danych.")
    stamp = stamp / 1000 if stamp >= 10**12 else stamp
    if not -10 <= now - stamp <= 45:
        raise SourceUnavailable("Dostawca zwrócił nieaktualną pozycję czasową.")
    raw = data.get("ac")
    if not isinstance(raw, list) or len(raw) > 5000:
        raise SourceUnavailable("Nieprawidłowa odpowiedź dostawcy.")
    rows = []
    for row in raw:
        if not isinstance(row, dict):
            continue
        lat, lon, age = (row.get(key) for key in ("lat", "lon", "seen_pos"))
        if any(type(x) not in (float, int) or not math.isfinite(x) for x in (lat, lon, age)):
            continue
        if not -90 <= lat <= 90 or not -180 <= lon <= 180 or not 0 <= age <= 30 or now - stamp + age > 60:
            continue
        if distance_km(latitude, longitude, lat, lon) <= radius:
            rows.append({**row, "seen_pos": age + max(0, now - stamp)})
    return normalize({"now": stamp, "aircraft": rows}, now)


def retry_delay(value, now):
    if value:
        try:
            return max(0, int(value))
        except ValueError:
            try:
                return max(0, parsedate_to_datetime(value).timestamp() - now)
            except (TypeError, ValueError, OverflowError):
                pass
    return 0


class AdsbLol:
    """One free access profile, with an optional key but conservative quota by default."""
    period = 200

    def request(self, latitude, longitude, radius, now):
        headers = {"Accept": "application/json", "User-Agent": "IKAR1090/0.10.0-beta.1"}
        key = os.getenv("RADAR_ADSB_LOL_KEY")
        if key:
            headers["x-api-key"] = key
        path = f"https://api.adsb.lol/v2/point/{latitude}/{longitude}/{math.ceil(radius/1.852)}"
        opener = build_opener(ProxyHandler({}), NoRedirect())
        with opener.open(Request(path, headers=headers), timeout=5) as response:
            payload = response.read(MAX_BYTES+1)
        if len(payload) > MAX_BYTES:
            raise SourceUnavailable("Odpowiedź dostawcy jest zbyt duża.")
        return aircraft_snapshot(json.loads(payload), max(now, time.time()), latitude, longitude, radius)


class InternetCache:
    def __init__(self, providers, load_deadline, save_deadline, clock=time.time):
        self.providers = providers
        self.load_deadline, self.save_deadline, self.clock = load_deadline, save_deadline, clock
        self.cache = OrderedDict()
        self.failures = {}
        self.lock = threading.Lock()

    def read(self, configuration):
        key = selection(configuration)
        name, lat, lon, radius = key
        provider = self.providers[name]
        with self.lock:
            now = self.clock()
            cached = self.cache.get(key)
            if cached and now-cached["fetched"] < provider.period:
                self.cache.move_to_end(key)
                return cached
            due = self.load_deadline(name)
            if now < due:
                raise PollPending(f"Następna próba po {datetime.fromtimestamp(due,timezone.utc):%H:%M:%S} UTC.")
            self.save_deadline(name, now+provider.period)
            try:
                payload = provider.request(lat, lon, radius, now)
            except (OSError, ValueError) as error:
                n = min(5, self.failures.get(name, 0)+1)
                self.failures[name] = n
                retry = retry_delay(error.headers.get("Retry-After"), now) if isinstance(error, HTTPError) and error.headers else 0
                self.save_deadline(name, now+max(retry,min(3600,provider.period*2**n)))
                if isinstance(error, HTTPError) and error.code == 429:
                    raise SourceUnavailable("Dostawca ograniczył liczbę zapytań (HTTP 429).","quota") from error
                if isinstance(error, SourceUnavailable):
                    raise
                raise SourceUnavailable("Nie udało się pobrać danych od dostawcy.") from error
            self.failures.pop(name, None)
            snapshot = {**payload, "fetched": self.clock()}
            self.cache[key] = snapshot
            self.cache.move_to_end(key)
            if len(self.cache) > 4:
                self.cache.popitem(last=False)
            return snapshot
