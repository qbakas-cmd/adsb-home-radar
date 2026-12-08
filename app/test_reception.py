import sqlite3
from contextlib import closing
import unittest
from datetime import datetime
from zoneinfo import ZoneInfo
from unittest.mock import patch

import collector
import command_summary
import operations


class ReceptionEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        import tempfile
        from pathlib import Path
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        with patch.object(collector, "DB", str(Path(directory.name)/"test.sqlite")):
            collector.init()
            with closing(collector.connect()) as db:
                db.backup(self.db)

    def test_hours_distinguish_zero_outage_and_missing_with_fall_back(self):
        tz = ZoneInfo("Europe/Warsaw")
        now = int(datetime(2026, 10, 25, 4, 25, tzinfo=tz).timestamp())
        current = now-now%3600
        for minute in range((current-3600)//60, current//60):
            self.db.execute("INSERT INTO receiver_minutes VALUES (?,1)", (minute,))
        collector.reception_minute(self.db, current-7200, 2)
        hours = command_summary.summary(self.db, tz, {}, now)["traffic_hours"]
        self.assertEqual([x["quality"] for x in hours[-4:]], ["missing","offline","online","missing"])
        self.assertEqual(hours[-2]["count"], 0)
        self.assertEqual([datetime.fromtimestamp(x["at"],tz).hour for x in hours[-4:]], [2,2,3,4])

    def test_historical_jump_and_unmatched_sample(self):
        operations.save_site(self.db, {"lat":50,"lon":20,"alt":400})
        row = {"hex":"abcdef","observed":1000,"distance_km":operations.distance_km(50,20,55.324635,23.615112)}
        for stamp, lat, lon in ((960,49.3,20.49),(990,55.324635,23.615112),(1020,49.16,20.51)):
            self.db.execute("INSERT INTO positions VALUES (?,?,?,?,?,?)",(stamp,"abcdef",lat,lon,38000,502))
        result = operations.range_evidence(self.db, row)
        self.assertEqual(result["quality"], "suspect")
        self.assertEqual(result["alt_ft"], 38000)
        self.assertEqual(operations.range_evidence(self.db,{**row,"distance_km":40})["quality"], "unknown")

    def test_summary_excludes_suspect_legacy_peak_but_keeps_it(self):
        operations.save_site(self.db,{"lat":50,"lon":20,"alt":400})
        day="2026-10-25"
        outlier=operations.distance_km(50,20,55.324635,23.615112)
        valid=operations.distance_km(50,20,51,21)
        operations.save_coverage(self.db,[(50,20,1,3,outlier)])
        self.db.executemany("INSERT INTO range_record VALUES (?,?,?,?,?)",[
            (day,1000,"abcdef","TEST1",outlier),(day,2000,"abcdef","TEST1",valid)])
        for stamp, lat, lon in ((960,49.3,20.49),(990,55.324635,23.615112),(1020,49.16,20.51),
                                (1950,50.98,20.98),(1980,51,21),(2010,51.02,21.02)):
            self.db.execute("INSERT INTO positions VALUES (?,?,?,?,?,?)",(stamp,"abcdef",lat,lon,38000,502))
        result=command_summary.summary(self.db,ZoneInfo("UTC"),{},2100)
        self.assertAlmostEqual(result["range"],valid)
        self.assertEqual(result["recorded_range_quality"],"suspect")
        self.assertAlmostEqual(result["recorded_range"],outlier)
        self.assertEqual(self.db.execute("SELECT count(*) FROM range_record").fetchone()[0],2)
