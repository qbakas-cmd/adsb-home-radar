import os
import tempfile
import time
import unittest
import xml.etree.ElementTree as ET
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

os.environ["TZ"] = "UTC"
import collection
import collector
import intelligence
import visual_data


class IntelligenceTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        override = patch.object(collector, "DB", str(Path(directory.name) / "legacy.sqlite"))
        override.start()
        self.addCleanup(override.stop)
        collector.init()
        self.now = int(time.time()) // 30 * 30

    def test_replay_splits_actual_gaps_and_exports_selected_path(self):
        offsets = (360, 330, 300, 90, 60)
        with closing(collector.connect()) as db, db:
            db.executemany("INSERT INTO positions VALUES (?, 'abc123', 50.2, 19.3, 10000, 300)",
                           [(self.now - seconds,) for seconds in offsets])
            tracks = intelligence.sessions(db, "abc123", "", collector.TZ, self.now)
            self.assertEqual([row["samples"] for row in tracks], [2, 3])
            track = intelligence.sessions(db, "abc123", "", collector.TZ, self.now, tracks[1]["start"])
            self.assertEqual(len(track), 3)
            for kind, node in (("gpx", "trkpt"), ("kml", "coordinates")):
                root = ET.fromstring(intelligence.export(track, "abc123", kind))
                self.assertIsNotNone(root.find(".//{*}" + node))
            self.assertEqual(len(intelligence.traffic(db, self.now, self.now)["points"]), 5)

    def test_heatmap_preserves_counts_and_separates_sessions_from_samples(self):
        with closing(collector.connect()) as db, db:
            db.executemany("INSERT INTO positions VALUES (?, 'abc123', 50.2, 19.3, ?, 300)",
                           [(self.now-offset, altitude) for offset, altitude in
                            ((2800, 1000), (2770, 1000), (870, 1000), (840, 30000))])
            data = visual_data.map_history(db, "1h", "density", self.now, max_alt=3000)
            self.assertEqual(data["cells"], [[50.2, 19.3, 3, 1]])
            self.assertEqual(data["cell_sessions"], [2])

    def test_period_ranking_keeps_existing_daily_history(self):
        collector.init()
        with closing(collector.connect()) as db, db:
            db.execute("""INSERT INTO aircraft_catalog(hex,type,registration,model,military,first,last)
                        VALUES(?,?,?,?,?,?,?)""",
                       ("abc123", "A320", "SP-EX", "Airbus A320", 0, self.now, self.now))
            day = time.strftime("%Y-%m-%d",time.gmtime(self.now))
            db.execute("INSERT INTO daily VALUES (?, 'abc123', 10, 11, 'LOT123', 100, 50, 120)",(day,))
            report = collection.ranking(db, self.now, collector.TZ, "detected_today")
            self.assertEqual(report["models"][0]["detected_today"], 1)
            self.assertEqual(report["models"][0]["flights_today"], 0)
            self.assertEqual(intelligence.search(db, "LOT123")[0]["hex"], "abc123")
