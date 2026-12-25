"""Station-owned MP3 overrides, independent of flight history and read-only audio."""
import base64
import binascii
import os
import sqlite3
from pathlib import Path
from contextlib import closing

NAMES = ("military","rare","rescue","emergency","favorite","startup","offline","online","test")
LANGUAGES = ("pl", "en")
MAX_BYTES = 4 * 1024 * 1024

def validate(data):
    """Require complete MPEG Layer III frames; accept ID3v2 and trailing ID3v1.
    This checks framing, not psychoacoustic decoding. Never execute uploaded media.
    """
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("MP3 size")
    end = len(data)
    start = 0
    if data.startswith(b"ID3"):
        if end < 10 or data[3] not in (2,3,4) or any(x & 128 for x in data[6:10]):
            raise ValueError("ID3")
        size = 0
        for x in data[6:10]:
            size = (size << 7) | x
        start = 10 + size + (10 if data[3] == 4 and data[5] & 16 else 0)
    if end >= 128 and data[end-128:end-125] == b"TAG":
        end -= 128
    frames = 0
    while start + 4 <= end:
        h = int.from_bytes(data[start:start+4], "big")
        version, layer = (h >> 19) & 3, (h >> 17) & 3
        bitrate, sample = (h >> 12) & 15, (h >> 10) & 3
        if h >> 21 != 2047 or version == 1 or layer != 1 or bitrate in (0,15) or sample == 3:
            raise ValueError("Invalid MPEG Layer III header")
        rates = (44100,48000,32000)
        rate = rates[sample] // (1 if version == 3 else 2 if version == 2 else 4)
        table = (0,32,40,48,56,64,80,96,112,128,160,192,224,256,320) if version == 3 else (0,8,16,24,32,40,48,56,64,80,96,112,128,144,160)
        length = (144000 if version == 3 else 72000) * table[bitrate] // rate + ((h >> 9) & 1)
        if length < 4 or start + length > end:
            raise ValueError("Truncated MP3")
        start += length
        frames += 1
    if start != end or frames < 2:
        raise ValueError("Incomplete MP3")
    return data

def path(history):
    return Path(history).with_name("audio-overrides.sqlite")

def connection(history, write=False):
    target = path(history)
    if any(p.is_symlink() for p in (target,target.parent,Path(str(target)+"-journal"),Path(str(target)+"-wal"),Path(str(target)+"-shm"))):
        raise ValueError("Unsafe audio store")
    if not write:
        if not target.is_file():
            return None
        return sqlite3.connect(target.resolve().as_uri()+"?mode=ro", uri=True, timeout=3)
    fd = os.open(target, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    db = sqlite3.connect(target, timeout=3)
    try:
        db.execute("""CREATE TABLE IF NOT EXISTS recordings (
          lang TEXT NOT NULL, name TEXT NOT NULL, mp3 BLOB NOT NULL,
          PRIMARY KEY(lang,name)) WITHOUT ROWID""")
        return db
    except BaseException:
        db.close()
        raise

def names(history, lang):
    db = connection(history)
    if db is None:
        return set()
    with closing(db):
        return {r[0] for r in db.execute("SELECT name FROM recordings WHERE lang=?", (lang,))}

def read(history, lang, name):
    db = connection(history)
    if db is None:
        return None
    with closing(db):
        row = db.execute("SELECT mp3 FROM recordings WHERE lang=? AND name=? AND length(mp3)<=?", (lang,name,MAX_BYTES)).fetchone()
        return row[0] if row else None

def modify(history, payload):
    lang, name, action = (payload.get(k) for k in ("lang","name","action"))
    if lang not in LANGUAGES or name not in NAMES or action not in ("upload","delete"):
        raise ValueError("Unknown recording")
    if action == "upload":
        encoded = payload.get("data")
        if not isinstance(encoded,str) or len(encoded) > 4*((MAX_BYTES+2)//3):
            raise ValueError("MP3 size")
        try:
            mp3 = validate(base64.b64decode(encoded, validate=True))
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Invalid MP3") from exc
    else:
        if not path(history).exists():
            return {"ok":True}
    with closing(connection(history,write=True)) as db, db:
        if action == "upload":
            db.execute("INSERT OR REPLACE INTO recordings VALUES(?,?,?)",(lang,name,mp3))
        else:
            db.execute("DELETE FROM recordings WHERE lang=? AND name=?",(lang,name))
    return {"ok":True}
