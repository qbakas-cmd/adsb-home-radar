import http.server
import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

os.environ["TZ"] = "UTC"
import collector
import maintenance
import metadata
import server


def simulated_data(now):
    return {"now": now, "messages": 5023, "aircraft": [
        {"hex": "a0b1c2", "flight": "BET001", "lat": 50.32, "lon": 19.31,
         "alt_baro": 6800, "gs": 230, "track": 55, "seen": 1, "seen_pos": 2,
         "t": "A320", "r": "TEST-01"},
        {"hex": "a0b1c3", "flight": "BET002", "lat": 50.41, "lon": 19.12,
         "alt_baro": 2500, "gs": 125, "track": 240, "seen": 1, "seen_pos": 2,
         "t": "EC35", "squawk": "7700"},
        {"hex": "a0b1c4", "seen": 120, "lat": 50.0, "lon": 19.0},
    ]}


class BetaTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.db = self.root / "history.sqlite"
        self.addCleanup(patch.stopall)
        patch.object(collector, "DB", str(self.db)).start()
        patch.dict(collector.status, collector.status.copy()).start()
        collector.init()
        with closing(collector.connect()) as db, db:
            import operations
            operations.save_site(db,{"lat":50.2649,"lon":19.0238,"alt":250})

    def test_existing_database_and_non_destructive_defaults(self):
        old_time = int(time.time()) - 90 * 86400
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("INSERT INTO positions VALUES (?, '112233', 51, 19, 300, 120)", (old_time,))
            db.execute("INSERT INTO daily VALUES ('2024-01-01','112233',1,2,'OLD',100,50,120)")
        collector.init()
        collector.init()
        now = time.time()
        collector.ingest(simulated_data(now), now, trim=True)
        collector.ingest(simulated_data(now), now+1)
        with closing(collector.connect()) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM positions WHERE hex='112233'").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT callsign FROM daily WHERE hex='112233'").fetchone()[0], "OLD")
            self.assertEqual(db.execute("SELECT count(*) FROM daily WHERE hex='a0b1c2'").fetchone()[0], 1)

    def test_history_cap_keeps_existing_positions(self):
        now = time.time()
        collector.ingest(simulated_data(now), now)
        with patch.object(collector, "MAX_DB_BYTES", 0):
            collector.ingest(simulated_data(now+60), now+60)
            self.assertTrue(collector.status["positions_paused"])
        with closing(collector.connect()) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM positions").fetchone()[0], 2)

    def test_backup_copies_history_and_rejects_overwrite(self):
        now = time.time()
        collector.ingest(simulated_data(now), now)
        target = self.root / "backup.sqlite"
        maintenance.backup(target)
        with closing(sqlite3.connect(target)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM positions").fetchone()[0], 2)
        with self.assertRaises(FileExistsError):
            maintenance.backup(target)

    def test_import_frame_is_repeatable_and_keeps_central_state(self):
        import operations
        payload = {
            "lab": {"planes": {"a0b1c2": {"reg": "TEST-01", "type": "A320", "model": "Airbus A320",
                                             "first": 1700000000000, "last": 1700003600000, "count": 5}},
                    "favorites": ["A0B1C2"],
                    "sites": {"50.26490,19.02380": {"bins": [[0, 142, 0, 0]]}}},
            "history": {"2024-01-01": {
                "records": {"a0b1c2": {"cs": "BET001", "hour": 5, "heading": "SE", "route": "KRK → WAW"}},
                "top": {"alt": [{"hex": "a0b1c2", "cs": "BET001", "v": 3048}],
                        "slow": [{"hex": "a0b1c2", "cs": "BET001", "v": 185.2}],
                        "dist": [{"hex": "a0b1c2", "cs": "BET001", "v": 17.5}]}}}
        }
        with closing(collector.connect()) as db, db:
            for _ in range(2):
                operations.import_frame(db, payload)
            operations.import_frame(db, payload["history"])
            self.assertEqual(db.execute("SELECT visits FROM aircraft_catalog").fetchone()[0], 5)
            self.assertEqual(db.execute("SELECT count(*) FROM favorites").fetchone()[0], 1)
            self.assertEqual(operations.coverage(db)[0]["km"], 142)
            self.assertAlmostEqual(db.execute("SELECT max_alt_ft FROM daily").fetchone()[0], 10000)
            self.assertAlmostEqual(operations.extra_records(db)["slowest"][0]["slow_kt"], 100)
            self.assertEqual(operations.summaries(db)["route"][0]["label"], "KRK → WAW")
            operations.save_site(db, {"lat": 49, "lon": 18, "alt": 270})
            self.assertEqual(operations.coverage(db), [])
            operations.save_site(db, {"lat": 50.2649, "lon": 19.0238, "alt": 250})
            self.assertEqual(len(operations.coverage(db)), 1)
            with self.assertRaises(ValueError):
                operations.save_site(db, {"lat": None, "lon": 18, "alt": 270})

    def test_gallery_flags_pagination_and_persisted_metadata(self):
        import visual_data
        from metadata import military_flag
        for encoded, expected in (("1000", 1), ("0100", 0), (1, 1), (2, 0), ("9", 1), (None, None)):
            self.assertEqual(military_flag(encoded), expected)
        now = time.time()
        payload = simulated_data(now)
        payload["aircraft"] = [{**payload["aircraft"][0], "hex": f"b000{i:02x}",
                                "flight": "LOT101", "t": None, "r": None} for i in range(27)]
        collector.ingest(payload, now)
        with closing(collector.connect()) as db, db:
            visual_data.write_identity(db, "b00004", {"flags": "1000", "registration": "SP-091",
                                                       "model": "Airbus A330", "icao_type": "A333",
                                                       "operator": "Test Air", "operator_icao": "TST"}, int(now))
            self.assertEqual(visual_data.gallery(db, {})["total"], 27)
            self.assertEqual(len(visual_data.gallery(db, {"page":["2"]})["rows"]), 7)
            rows = visual_data.gallery(db, {"category":["military"], "model":["A333"],
                                           "known":["known"], "operator":["Test Air"]})["rows"]
            self.assertEqual([row["hex"] for row in rows], ["b00004"])
            self.assertEqual(rows[0]["registration"], "SP-091")
            self.assertEqual(visual_data.gallery(db, {"known":["unknown"]})["total"], 26)
        collector.ingest(payload, now+30)
        live = next(row for row in collector.current_feed()["aircraft"] if row["hex"] == "b00004")
        self.assertEqual(live["dbFlags"] & 1, 1)
        self.assertEqual(live["t"], "A333")

    def test_map_counts_and_track_breaks(self):
        import visual_data
        bucket = int(time.time()) - 250
        rows = [(bucket, "a0b1c2", 50.0, 19.0, 1000, 50),
                (bucket+30, "a0b1c2", 50.04, 19.01, 1000, 50),
                (bucket+30, "a0b1c3", 50.01, 19.02, 1000, 50),
                (bucket+200, "a0b1c2", 50.03, 19.01, 1000, 50),
                (bucket+230, "a0b1c2", 50.04, 19.02, 1000, 50)]
        with closing(collector.connect()) as db, db:
            db.executemany("INSERT INTO positions VALUES (?,?,?,?,?,?)", rows)
            density = visual_data.map_history(db, "1h", "density", bucket+250)
            tracks = visual_data.map_history(db, "1h", "tracks", bucket+250)
            self.assertEqual(density["cells"], [[50, 19, 5, 2]])
            self.assertFalse(density["sampled"])
            self.assertEqual([len(path) for path in tracks["tracks"]], [2, 2])

    def test_http_and_metadata(self):
        now = time.time()
        feed = simulated_data(now)
        telemetry = {"ias": 210, "tas": 270, "mach": .56, "baro_rate": 0, "geom_rate": 256,
                     "alt_geom": 6950, "true_heading": 53, "mag_heading": 49, "wd": 260, "ws": 40,
                     "oat": -15, "tat": -3, "rssi": -12.4, "type": "adsb_icao",
                     "messages": 320, "emergency": "none", "version": 2, "nic": 8, "nac_p": 9,
                     "sil": 3, "sil_type": "perhour"}
        feed["aircraft"][0].update(telemetry, r="9H-TST", unused="discard")
        collector.ingest(feed, now-60)
        collector.ingest(feed, now)

        class Fixture(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path != "/a0b1c2":
                    self.send_error(404)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"registration":"TEST-01","model":"Airbus A320","ignored":"private"}')

            def log_message(self, *args):
                pass

        def run(instance):
            worker = threading.Thread(target=instance.serve_forever, daemon=True)
            worker.start()
            self.addCleanup(instance.server_close)
            self.addCleanup(worker.join)
            self.addCleanup(instance.shutdown)
            return "http://127.0.0.1:" + str(instance.server_port)

        upstream = run(http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fixture))
        patch.object(metadata, "BASE", upstream).start()
        patch.object(metadata, "PUBLIC", False).start()
        patch.object(metadata, "CACHE", metadata.OrderedDict()).start()
        base = run(server.Server(("127.0.0.1", 0), server.Handler))

        def get(path):
            with urlopen(base + path, timeout=4) as response:
                return json.load(response)

        self.assertEqual(get("/api/feed")["aircraft"][1]["squawk"], "7700")
        live = get("/api/live")
        self.assertEqual({key: live[0][key] for key in telemetry}, telemetry)
        self.assertEqual((live[0]["country_code"], live[0]["country"]), ("MT","Malta"))
        self.assertNotIn("unused", live[0])
        self.assertNotIn("oat", live[1])
        a = live[0]
        from urllib.parse import urlencode
        route_query = {"hex":a["hex"],"session":a["route_session"],"callsign":a["flight"]}
        with patch.object(server.ROUTES,"lookup",return_value={"status":"unavailable"}):
            self.assertEqual(get("/api/flight-route?"+urlencode(route_query)),{"status":"unavailable"})
            with self.assertRaises(HTTPError) as stale:
                get("/api/flight-route?"+urlencode({**route_query,"callsign":"OLDCALL"}))
            self.assertEqual(stale.exception.code,404)
        with closing(collector.connect()) as db:
            self.assertNotIn("oat", {row[1] for row in db.execute("PRAGMA table_info(positions)")})
        self.assertEqual(get("/api/days")[0]["aircraft"], 2)
        self.assertEqual(get("/health")["positioned"], 2)
        self.assertEqual(len(get("/api/track?hex=a0b1c2")), 2)
        self.assertEqual(sum(r["samples"] for r in get("/api/heatmap")), 4)
        self.assertEqual(get("/api/records")["highest"][0]["callsign"], "BET001")
        self.assertEqual(get("/api/export")["daily"][0]["hex"], "a0b1c2")
        from urllib.request import Request

        self.enterContext(patch.dict(os.environ, RADAR_SETUP_TOKEN="fixture-write"))
        def post(path, payload, site="same-origin"):
            req = Request(base + path, data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json", "Sec-Fetch-Site": site, "Authorization": "Bearer fixture-write"})
            with urlopen(req, timeout=4) as response:
                return json.load(response)

        audio=self.root/"private-audio"
        audio.mkdir()
        (audio/"en").mkdir()
        (audio/"test.mp3").write_bytes(b"fixture")
        (audio/"en"/"online.mp3").write_bytes(b"english")
        with patch.object(server,"AUDIO",audio):
            self.assertEqual(get("/api/audio"),["test"])
            self.assertEqual(get("/api/audio?lang=en"),["online"])
            with urlopen(base+"/audio/en/online.mp3") as sample:
                self.assertEqual(sample.headers.get_content_type(),"audio/mpeg")
                self.assertEqual(sample.read(),b"english")

        self.assertEqual(get("/api/collection")[0]["type"], "A320")
        command = get("/api/radar-summary")
        self.assertEqual(command["detected"], 2)
        self.assertEqual(command["models"], 2)
        self.assertEqual(command["collection"]["airframes"], 2)
        self.assertEqual(len(command["traffic"]), 48)
        self.assertEqual(len(command["traffic_hours"]), 24)
        self.assertEqual(max(command["traffic"]), 2)
        initial = get("/api/radar-trails")
        self.assertEqual(len(initial["a0b1c2"]), 2)
        self.assertEqual(initial["a0b1c2"][0]["lat"], 50.32)
        self.assertEqual(get("/api/gallery")["total"], 2)
        self.assertEqual(get("/api/visual-map?period=1h&mode=density")["samples"], 4)
        self.assertEqual(get("/api/visual-map?period=6h&mode=tracks")["aircraft"], 2)
        self.assertEqual(get("/api/records?period=today")["highest"][0]["callsign"], "BET001")
        self.assertTrue(get("/api/coverage"))
        self.assertEqual(get("/api/records")["closest"][0]["hex"], "a0b1c3")
        self.assertEqual(post("/api/favorites", {"hex": "a0b1c2", "enabled": True})["enabled"], True)
        self.assertEqual(get("/api/favorites"), ["a0b1c2"])
        self.assertEqual(get("/api/collection")[0]["favorite"], 1)
        with self.assertRaises(HTTPError) as failure:
            post("/api/favorites", {"hex": "a0b1c2", "enabled": False}, site="cross-site")
        self.assertEqual(failure.exception.code, 403)
        self.assertEqual(post("/api/site", {"lat": 50, "lon": 19, "alt": 200})["alt"], 200)
        self.assertEqual(get("/api/coverage"), [])

        self.assertEqual(get("/aircraft-db/aircraft/a0b1c2"), {"registration":"TEST-01", "model":"Airbus A320"})
        for path, code in [("/api/track?hex=x", 400), ("/aircraft-db/aircraft/a0b1c4", 404), ("/audio/secret.mp3", 404)]:
            with self.assertRaises(HTTPError) as failure:
                get(path)
            self.assertEqual(failure.exception.code, code)
        with patch.dict(collector.status, last_success=now-60):
            self.assertEqual(get("/api/live"), [])
            with self.assertRaises(HTTPError) as failure:
                get("/api/feed")
            self.assertEqual(failure.exception.code, 503)

    def test_legacy_schema_preserves_columns_and_indexes(self):
        before = self.root / "legacy.sqlite"
        with closing(sqlite3.connect(before)) as db, db:
            db.executescript("""
                CREATE TABLE daily(day TEXT NOT NULL, hex TEXT NOT NULL, first REAL NOT NULL,
                    last REAL NOT NULL, callsign TEXT, max_alt_ft REAL, min_alt_ft REAL,
                    max_speed_kt REAL, PRIMARY KEY(day,hex));
                CREATE TABLE positions(bucket INTEGER, hex TEXT, lat REAL, lon REAL, alt_ft REAL,
                    speed_kt REAL, PRIMARY KEY(bucket,hex)) WITHOUT ROWID;
                CREATE INDEX positions_hex ON positions(hex,bucket);
                INSERT INTO positions VALUES(1,'abcdef',0,0,100,10);
            """)
        with patch.object(collector, "DB", str(before)):
            collector.init()
            with closing(collector.connect()) as db:
                self.assertEqual(db.execute("PRAGMA quick_check").fetchone()[0], "ok")
                self.assertEqual(db.execute("SELECT hex FROM positions").fetchone()[0], "abcdef")


if __name__ == "__main__":
    unittest.main()
