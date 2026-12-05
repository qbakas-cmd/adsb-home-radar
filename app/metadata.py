"""Bounded cache for the optional local aircraft database."""
import json
import os
import threading
import time
from collections import OrderedDict
from urllib.request import urlopen

BASE = os.environ.get("RADAR_METADATA", "http://frame/aircraft-db/aircraft").rstrip("/")
CACHE = OrderedDict()
LOCK = threading.Lock()
SLOTS = threading.BoundedSemaphore(4)


def lookup(hex_code):
    now = time.monotonic()
    with LOCK:
        entry = CACHE.get(hex_code)
        if entry and entry[0] > now:
            CACHE.move_to_end(hex_code)
            return entry[1]
    if not BASE or not SLOTS.acquire(blocking=False):
        return None
    try:
        try:
            with urlopen(f"{BASE}/{hex_code}", timeout=3) as response:
                raw = json.loads(response.read(32769))
            value = {key: item for key, item in raw.items()
                     if key in {"registration", "icao_type", "model", "manufacturer", "registered_owner", "flags"}
                     and (isinstance(item, str) or type(item) is int)}
        except (OSError, ValueError, AttributeError):
            value = None
        with LOCK:
            CACHE[hex_code] = (now + (86400 if value else 60), value)
            CACHE.move_to_end(hex_code)
            if len(CACHE) > 2000:
                CACHE.popitem(last=False)
        return value
    finally:
        SLOTS.release()
