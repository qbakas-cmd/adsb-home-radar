"""Tests for 0.9.2 collection scoring, historical backfill and central rankings."""
import os
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

os.environ["TZ"] = "UTC"
import collection
import collector
import operations
import visual_data


def plane(hex_code="a0b001", **fields):
    return {"hex":hex_code,"flight":"LOT123","lat":50.4,"lon":19.2,"gs":240,"alt_baro":8000,
            "seen":1,"seen_pos":1, **fields}


class CollectionTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        database = patch.object(collector,"DB",str(Path(temporary.name)/"history.sqlite"))
        database.start()
        self.addCleanup(database.stop)
        collector.init()
        self.now = datetime(2026,1,7,23,0,tzinfo=timezone.utc).timestamp()

    def ingest(self, entries, offset=0):
        collector.ingest({"aircraft": entries}, self.now+offset)

    def test_scoring_idempotent_after_repeat_import_and_enrichment(self):
        self.ingest([plane()])
        self.ingest([plane()], 25)
        with closing(collector.connect()) as db, db:
            collection.sync(db,self.now)
            p = collection.profile(db)
            self.assertEqual(p["counts"]["airframe"],1)
            self.assertEqual(p["counts"]["airline"],1)
            self.assertEqual(p["sessions"],1)
            self.assertEqual(p["xp"],10+30+50)
            visual_data.write_identity(db,"a0b001",{"registration":"SP-WOW","icao_type":"B748","flags":"1000"},int(self.now))
            collection.queue(db,["a0b001","a0b001"])
            collection.sync(db,self.now+30)
            self.assertEqual(collection.profile(db)["xp"],10+30+50+25+50+100)
            collection.import_history(db,self.now+35)
            collection.sync(db,self.now+35)
            self.assertEqual(collection.profile(db)["xp"],10+30+50+25+50+100)
            self.assertTrue(next(b for b in collection.profile(db)["badges"] if b["id"]=="night")["earned"])

    def test_session_gap_ignores_duplicate_and_demo(self):
        original = plane(t="EC35")
        self.ingest([original,original,plane("000000"),plane("a0b002",demo=True)])
        self.ingest([original],20)
        self.ingest([original],1819)
        self.ingest([original],3619)
        with closing(collector.connect()) as db, db:
            collection.sync(db,self.now+3620)
            p=collection.profile(db)
            self.assertEqual(p["airframes"],1)
            self.assertEqual(p["sessions"],2)
            self.assertEqual(p["counts"]["helicopter"],1)
            self.assertEqual(p["counts"]["airframe"],1)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM daily WHERE hex IN ('a0b002','000000')").fetchone()[0],0)

    def test_range_peak_awards_integer_kilometre_threshold_once(self):
        with closing(collector.connect()) as db, db:
            site=operations.site(db)
            for distance in (121.25,121.99,119,122.04,122.04):
                collection.award_range(db,site,distance,self.now)
            count=db.execute("SELECT COUNT(*) FROM collection_awards WHERE kind='range'").fetchone()[0]
            self.assertEqual(count,2)
            collection.save_rules(db,{"rare_models":["B748","B748"],"far_km":120})
            p=collection.profile(db)
            self.assertEqual(p["rules"]["rare_models"],["B748"])
            self.assertTrue(next(b for b in p["badges"] if b["id"]=="distant")["earned"])

    def test_rankings_separate_aircraft_days_sessions_and_later_recognition(self):
        self.ingest([plane(r="SP-ONE",t="A20N"),plane("a0b002",r="D-TWO",t="A20N")])
        self.ingest([plane(r="SP-ONE",t="A20N")],30)
        self.ingest([plane(r="SP-ONE",t="A20N")],3700)
        with closing(collector.connect()) as db, db:
            collection.save_rules(db,{"rare_models":["A20N"],"far_km":250})
            collection.sync(db,self.now+3705)
            data=collection.ranking(db,self.now+3705,timezone.utc)
            self.assertEqual(data["airlines"][0],{"label":"LOT","airframes":2,"days":3,"sessions":3})
            self.assertEqual(data["models"][0]["airframes"],2)
            self.assertEqual(data["countries"][0]["label"],"Polska")
            self.assertEqual(data["rare"][0]["hex"],"a0b002")
            self.assertEqual(len(data["week"]),2)
            self.assertEqual(data["timeline"][-2]["aircraft"],2)
        with closing(collector.connect()) as db:
            self.assertEqual(collection.ranking(db,self.now+3710,timezone.utc),data)

    def test_import_of_archive_only_adds_achievements_without_guessing_sessions(self):
        with closing(collector.connect()) as db, db:
            operations.import_frame(db, {"2025-01-05":{"records":{"a09bbb":{"cs":"LOT21","hour":3}}}})
            collection.import_history(db,self.now)
            collection.sync(db,self.now)
            p=collection.profile(db)
            self.assertEqual(p["airframes"],1)
            self.assertEqual(p["sessions"],0)
            self.assertEqual(p["counts"]["airframe"],1)
            self.assertTrue(next(b for b in p["badges"] if b["id"]=="night")["earned"])


if __name__ == "__main__":
    unittest.main()

