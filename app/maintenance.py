"""Create a consistent SQLite backup through SQLite's online backup API."""
import argparse
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path
from urllib.parse import quote

from collector import database_path


def backup(target, mode="LOCAL"):
    target = Path(target).resolve()
    fd, scratch = tempfile.mkstemp(prefix=".adsb-", dir=target.parent)
    os.close(fd)
    try:
        source = "file:" + quote(Path(database_path(mode)).resolve().as_posix(), safe="/:") + "?mode=ro"
        with closing(sqlite3.connect(source, uri=True, timeout=10)) as src:
            with closing(sqlite3.connect(scratch)) as dest:
                src.backup(dest, pages=128)
                if dest.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise RuntimeError("SQLite quick_check failed")
        os.link(scratch, target)
    finally:
        os.unlink(scratch)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    parser.add_argument("--internet", action="store_true")
    args=parser.parse_args()
    backup(args.target,"INTERNET" if args.internet else "LOCAL")

