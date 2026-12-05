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
            value = {key: item.strip()[:160] if isinstance(item, str) else item for key, item in raw.items()
                     if key in {"registration", "icao_type", "model", "manufacturer", "registered_owner", "flags", "operator", "operator_icao"}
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

