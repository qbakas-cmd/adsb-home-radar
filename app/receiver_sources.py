"""Interfaces for live observations. Only the local adapter is active in 0.9.5."""
import json
import math
import re
import time
from typing import Protocol
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

MAX_BYTES = 8 * 1024 * 1024
PLANNED = ("INTERNET", "HYBRID")
DISCOVERY = (
    "http://host.docker.internal/tar1090/data/aircraft.json",
    "http://host.docker.internal/dump1090/data/aircraft.json",
    "http://host.docker.internal/data/aircraft.json",
    "http://host.docker.internal:8080/data/aircraft.json",
)


class ObservationSource(Protocol):
    origin: str

    def read(self) -> dict: ...


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def feed_url(value):
    if not isinstance(value, str) or not 1 <= len(value) <= 500 or any(c.isspace() for c in value):
        raise ValueError("Nieprawidłowy adres źródła")
    parsed = urlsplit(value)
    if (parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username is not None
            or parsed.password is not None or parsed.fragment or parsed.query or not parsed.path.endswith("/aircraft.json")):
        raise ValueError("Podaj adres HTTP(S) pliku aircraft.json")
    if parsed.port is not None and not 1 <= parsed.port <= 65535:
        raise ValueError("Nieprawidłowy port źródła")
    return value


def normalize(raw, now):
    if not isinstance(raw, dict) or not isinstance(raw.get("aircraft"), list) or len(raw["aircraft"]) > 5000:
        raise ValueError("Odpowiedź nie jest prawidłowym feedem ADS-B")
    stamp = raw.get("now")
    if stamp is not None and (type(stamp) not in (int,float) or not math.isfinite(stamp) or not -15 <= now-stamp <= 60):
        raise ValueError("Dane odbiornika są nieaktualne lub jego zegar jest rozbieżny")
    selected = {}
    for row in raw["aircraft"]:
        if not isinstance(row, dict):
            continue
        code = str(row.get("hex", "")).lower()
        seen = row.get("seen")
        if (row.get("demo") is True or code=="000000" or not re.fullmatch(r"[a-f0-9]{6}",code)
                or type(seen) not in (int,float) or not 0 <= seen <= 60):
            continue
        prior = selected.get(code)
        if prior is None or (seen, "lat" not in row) < (prior["seen"], "lat" not in prior):
            selected[code] = {**row,"hex":code}
    return {"now": stamp, "messages": raw.get("messages"), "aircraft": list(selected.values())}


class LocalSource:
    origin = "local"

    def __init__(self, address, timeout=4):
        self.address = feed_url(address)
        self.timeout = timeout

    def read(self):
        opener = build_opener(ProxyHandler({}), NoRedirect())
        with opener.open(Request(self.address, headers={"Accept":"application/json"}),timeout=self.timeout) as response:
            data = response.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES:
            raise ValueError("Odpowiedź odbiornika jest zbyt duża")
        return normalize(json.loads(data), time.time())

    def preview(self):
        report = self.read()
        rows = report["aircraft"]
        return {"address": self.address, "count":len(rows),
                "sample":[{"hex":r["hex"],"flight":str(r.get("flight") or "").strip()[:16]} for r in rows[:8]]}


def discover(candidates):
    for address in candidates[:6]:
        try:
            return LocalSource(address,timeout=.55).preview()
        except (ValueError,OSError):
            continue
    return None
