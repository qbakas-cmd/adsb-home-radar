import unittest
from contextlib import closing

import collection
import collector
import time
from collections import Counter
from datetime import datetime
from unittest.mock import patch
from urllib.error import HTTPError
from collections import OrderedDict

import metadata
from zoneinfo import ZoneInfo

import test_collection
import visual_data
from test_collection import plane
from datetime import timezone


class IdentificationTests(unittest.TestCase):
    setUp = test_collection.CollectionTests.setUp
    ingest = test_collection.CollectionTests.ingest

    def test_operator_history(self):
        self.ingest([plane(flight=" ryr123 ", t=" b738 ")])
        self.ingest([plane(flight="WZZ345", t="B738")], 1800)
        with closing(collector.connect()) as db:
            report = collection.ranking(db, self.now + 1800, timezone.utc)
            self.assertEqual({r["label"]: r["flights_total"] for r in report["airlines"]},
                             {"RYR": 1, "WZZ": 1})
            self.assertEqual(collection.profile(db)["airframes"], 1)
            self.assertEqual(db.execute("SELECT visits FROM aircraft_catalog").fetchone()[0], 2)

    def test_model_without_position_and_normalized(self):
        self.ingest([plane(t=" a320 ", lat=None), plane("a0b002", t="A320")])
        with closing(collector.connect()) as db:
            rows = collection.ranking(db, self.now, timezone.utc)["models"]
            self.assertEqual([(r["label"], r["airframes"]) for r in rows], [("A320", 2)])

    def test_stale_snapshot_does_not_extend_observation(self):
        payload = {"now": self.now, "aircraft": [plane()]}
        collector.ingest(payload, self.now)
        collector.ingest(payload, self.now + 1800)
        with closing(collector.connect()) as db:
            self.assertEqual(collection.profile(db)["sessions"], 1)
            self.assertEqual(db.execute("SELECT last_seen FROM collection_sessions").fetchone()[0], self.now-1)

    def test_operator_conflict_and_late_callsign(self):
        self.ingest([plane(flight="",t="A320")])
        with closing(collector.connect()) as db, db:
            visual_data.write_identity(db,"a0b001",{"registration":"SP-WOW","icao_type":"B738",
                                       "operator":"Wizz Air","operator_icao":"WZZ"},self.now)
        self.ingest([plane(flight=" ryr12ab ",t="A320")], 20)
        self.ingest([plane(flight="WZZ345",t="A320")], 40)
        with closing(collector.connect()) as db:
            row = db.execute("SELECT callsign, airline, type, identity_source FROM collection_session_events").fetchone()
            self.assertEqual(tuple(row), ("RYR12AB","RYR","A320","callsign"))
            self.assertEqual(collection.profile(db)["sessions"], 1)
            self.assertEqual(visual_data.gallery(db,{})["rows"][0]["type"],"A320")
            diag = collection.identification_report(db,self.now+40,"LOCAL",True)
            self.assertEqual(diag["conflicts"],1)
            self.assertEqual(diag["rows"][0]["reason"],"conflict")

    def test_operator_variants_without_network(self):
        operators = "RYR RYS RUK MAY WZZ WMT WUK LOT DLH EZY EJU SAS KLM AFR BAW THY TVS AUA".split()
        with patch("metadata.lookup",side_effect=AssertionError("unexpected network lookup")):
            self.ingest([plane(flight=code+"12B",hex_code=f"a0b{i:03x}",lat=None)
                         for i,code in enumerate(operators)])
        with closing(collector.connect()) as db:
            for code in operators:
                details = collection.ranking(db,self.now,timezone.utc,group="airlines",label=code)
                self.assertEqual((details["total"],details["rows"][0]["flights_total"]),(1,1))

    def test_gap_boundary_restart_and_invalid_records(self):
        for index, gap in enumerate((1799,1800,1801), 1):
            code = f"a0b{index:03x}"
            base = self.now + index*10000
            payload = {"aircraft":[plane(code)]*100+[plane("000000"),plane("a0b00g"),plane("a0b009",demo=True)]}
            collector.ingest({**payload,"now":base},base)
            collector.init()
            collector.ingest({**payload,"now":base+gap},base+gap)
            collector.ingest({**payload,"now":base+gap-10},base+gap)
            with closing(collector.connect()) as db:
                row = db.execute("SELECT visits,last FROM aircraft_catalog WHERE hex=?",(code,)).fetchone()
                self.assertEqual(tuple(row),(1+(gap>=1800),base+gap-1))
        with closing(collector.connect()) as db:
            self.assertEqual(collection.profile(db)["airframes"],3)

    def test_local_midnight_on_dst_transition_days(self):
        warsaw=ZoneInfo("Europe/Warsaw")
        for index, (month, day, length) in enumerate(((3,29,23),(10,25,25)),1):
            start = datetime(2026,month,day,tzinfo=warsaw).timestamp()
            code=f"a0b{index:03x}"
            with patch.object(collector,"TZ",warsaw):
                for at in (start-120,start+120):
                    collector.ingest({"aircraft":[plane(code,t="A320")],"now":at},at)
            with closing(collector.connect()) as db:
                result=collection.ranking(db,start+300,warsaw,view="models")
                self.assertEqual(result["next_day"]-start,length*3600)
                self.assertEqual(result["models"][0]["detected_today"],1)
                self.assertEqual(result["models"][0]["flights_today"],0)

    def test_additive_migration_and_rollback(self):
        self.ingest([plane(t="A320")])
        with closing(collector.connect()) as db, db:
            collection.sync(db,self.now)
            before=collection.profile(db)
            db.execute("DROP INDEX collection_events_hex")
            db.execute("DELETE FROM visual_migrations WHERE name='operators-0981'")
            # This archived flight has no per-flight evidence and conflicting daily reports.
            db.execute("DELETE FROM range_record")
            db.execute("UPDATE observation_summary SET callsign='WZZ12'")
            for name in ("last_seen","callsign","airline","type","registration","identity_source"):
                db.execute(f"ALTER TABLE collection_session_events DROP COLUMN {name}")
            db.execute("ALTER TABLE aircraft_identity DROP COLUMN lookup_status")
        with patch("station_config.init",side_effect=RuntimeError("transaction interrupted")):
            with self.assertRaises(RuntimeError):
                collector.init_database("LOCAL")
        with closing(collector.connect()) as db:
            self.assertNotIn("airline",{r[1] for r in db.execute("PRAGMA table_info(collection_session_events)")})
        collector.init()
        collector.init()
        with closing(collector.connect()) as db:
            self.assertEqual(collection.profile(db),before)
            rank=collection.ranking(db,self.now,timezone.utc)
            self.assertEqual(rank["unassigned_operator"]["flights_total"],1)
            self.assertEqual(rank["airlines"][0]["flights_total"],0)
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(),[])

    def test_metadata_timeout_404_and_rate_limit_are_bounded(self):
        with patch.multiple(metadata, BASE="", PUBLIC=True, CACHE=OrderedDict(), THROTTLED_UNTIL={}):
            errors=[TimeoutError(),HTTPError("test",404,"missing",{},None),
                    HTTPError("test",429,"limited",{"Retry-After":"120"},None)]
            with patch.object(metadata,"public_aircraft",side_effect=errors) as remote:
                for code in ("a0b001","a0b002","a0b003","a0b004"):
                    self.assertIsNone(metadata.lookup(code))
                self.assertEqual(remote.call_count,3)
                self.assertFalse(metadata.available())
            self.ingest([plane(t="A320",flight="WZZ345")])
            with closing(collector.connect()) as db:
                self.assertEqual(collection.ranking(db,self.now,timezone.utc)["airlines"][0]["label"],"WZZ")

    def test_simulated_traffic_500_aircraft_and_1500_flights(self):
        operators = ("RYR RYS RUK MAY WZZ WMT WUK LOT DLH EZY EJU SAS KLM AFR BAW THY TVS AUA "
                     "SWR UAE QTR EWG SAS BTI FIN TAP BEL VLG IBE TRA PGT").split()
        models = "A319 A320 A321 A20N A21N B737 B738 B739 B38M B39M B772 B77W B788 B789 A359 A35K A388 E190 E195 E290 AT76 DH8D C172".split()
        operator_expected, model_expected = Counter(), Counter()
        for i in range(500):
            code = operators[i%len(operators)]
            if i%7:
                operator_expected[code]+=1
            model_expected[models[i%len(models)]]+=1
        day0 = datetime(2026,1,7,23,55,tzinfo=timezone.utc).timestamp()
        measurements = []
        for day in range(3):
            start = day0+day*86400
            fleet = [plane(f"a1b{i:03x}",flight=operators[i%len(operators)]+str(i) if i%7 else "",
                           t=models[i%len(models)] if day or i%11 else "",
                           lat=50.4 if i%4 else None) for i in range(500)]
            then = time.perf_counter()
            for offset in (0,400):
                collector.ingest({"now":start+offset,"aircraft":fleet+fleet[:25]},start+offset)
            measurements.append(time.perf_counter()-then)
            collector.init()
        with closing(collector.connect()) as db:
            then=time.perf_counter()
            result=collection.ranking(db,day0+2*86400+60,timezone.utc,view="airlines",size=50)
            ranking_time=time.perf_counter()-then
            self.assertEqual({r["label"]:r["flights_total"] for r in result["airlines"]},
                             {code:n*3 for code,n in operator_expected.items()})
            self.assertEqual({r["label"]:r["flights_today"] for r in result["airlines"]},operator_expected)
            result=collection.ranking(db,day0+2*86400+60,timezone.utc,view="models",size=50)
            self.assertEqual({r["label"]:r["airframes"] for r in result["models"]},model_expected)
            self.assertEqual({r["label"]:r["flights_total"] for r in result["models"]},
                             {code:n*3 for code,n in model_expected.items()})
            profile=collection.profile(db)
            self.assertEqual((profile["airframes"],profile["sessions"]),(500,1500))
            self.assertEqual(db.execute("SELECT count(*) FROM daily").fetchone()[0],2000)
            pages=db.execute("PRAGMA page_count").fetchone()[0]
            print(f"Simulation: snapshot pair max {max(measurements):.3f}s, ranking {ranking_time:.3f}s, {pages} pages")


if __name__ == "__main__":
    unittest.main()
