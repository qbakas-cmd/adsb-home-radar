"""Bounded cache for the optional local aircraft database."""
import json
import os
import threading
import time
from collections import OrderedDict
from urllib.request import urlopen
from urllib.error import HTTPError
from email.utils import parsedate_to_datetime

BASE = os.environ.get("RADAR_METADATA", "").rstrip("/")
PUBLIC = (os.getenv("RADAR_ADSBDB_PERMISSION") == "1" and os.getenv("RADAR_PUBLIC_METADATA") == "1")
CACHE = OrderedDict()
LOCK = threading.Lock()
SLOTS = threading.BoundedSemaphore(4)
THROTTLED_UNTIL = {}


def enabled():
    return bool(BASE or PUBLIC)


def public_aircraft(hex_code):
    with urlopen(f"https://api.adsbdb.com/v0/aircraft/{hex_code}",timeout=3) as response:
        raw=json.loads(response.read(32769)).get("response",{}).get("aircraft")
    if not isinstance(raw,dict) or str(raw.get("mode_s","")).lower()!=hex_code:
        return None
    fields={"registration":"registration","icao_type":"icao_type","type":"model","manufacturer":"manufacturer",
            "registered_owner_operator_flag_code":"operator_icao"}
    return {dst:raw[src].strip()[:160] for src,dst in fields.items()
            if isinstance(raw.get(src),str) and raw[src].strip()}


def military_flag(flags):
    # The local database publishes "MIL/interesting/PIA/LADD" in display order.
    # The live feed uses the numerical readsb bitmask (military is bit 0).
    if isinstance(flags, str):
        flags = flags.strip()
        if len(flags) in (3, 4) and set(flags) <= {"0", "1"}:
            return int(flags[0])
        if flags.isdecimal() and len(flags) <= 3:
            return int(flags) & 1
    if type(flags) is int:
        return flags & 1
    return None


def allowed(source):
    with LOCK:
        return time.monotonic() >= THROTTLED_UNTIL.get(source, 0)


def throttle(source, error):
    if error.code not in (429, 503):
        return
    header = error.headers.get("Retry-After") if error.headers else None
    delay = 60
    if header:
        try:
            delay = int(header)
        except ValueError:
            try:
                delay = parsedate_to_datetime(header).timestamp() - time.time()
            except (TypeError, ValueError, OverflowError):
                pass
    with LOCK:
        THROTTLED_UNTIL[source] = max(THROTTLED_UNTIL.get(source, 0),
                                      time.monotonic() + max(30, min(delay, 86400)))


def available():
    return bool((BASE and allowed(BASE)) or (PUBLIC and allowed("adsbdb")))


def lookup(hex_code):
    now = time.monotonic()
    with LOCK:
        entry = CACHE.get(hex_code)
        if entry and entry[0] > now:
            CACHE.move_to_end(hex_code)
            return entry[1]
    if not available() or not SLOTS.acquire(blocking=False):
        return None
    try:
        value = None
        if BASE and allowed(BASE):
            try:
                with urlopen(f"{BASE}/{hex_code}", timeout=3) as response:
                    raw = json.loads(response.read(32769))
                value = {key: item.strip()[:160] if isinstance(item, str) else item for key, item in raw.items()
                         if key in {"registration", "icao_type", "model", "manufacturer", "registered_owner", "flags", "operator", "operator_icao"}
                         and (isinstance(item, str) or type(item) is int)}
            except HTTPError as error:
                throttle(BASE,error)
            except (OSError, ValueError, AttributeError):
                pass
        if PUBLIC and allowed("adsbdb") and not all((value or {}).get(key) for key in ("registration","model","icao_type","manufacturer")):
            try:
                extras=public_aircraft(hex_code) or {}
                value={**extras,**{key:item for key,item in (value or {}).items() if item not in ("",None)}} or None
            except HTTPError as error:
                throttle("adsbdb",error)
            except (OSError, ValueError, AttributeError):
                pass
        with LOCK:
            CACHE[hex_code] = (now + (86400 if value else 60), value)
            CACHE.move_to_end(hex_code)
            if len(CACHE) > 2000:
                CACHE.popitem(last=False)
        return value
    finally:
        SLOTS.release()

