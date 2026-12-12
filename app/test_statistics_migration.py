"""Regression cases built from the legacy event and daily observation schemas."""
from contextlib import closing
from datetime import timezone
import unittest

import collection
import collector
import test_collection


class StatisticsMigrationTests(unittest.TestCase):
    setUp = test_collection.CollectionTests.setUp

    def test_recovers_dated_evidence_without_reassigning_current_operator(self):
        day = "2026-01-07"
        base = self.now - 20000
        last = self.now
        airplanes = [
            ("4ca001","EI-ABC","B738",3),
            ("4ba002","TC-ABC","A321",2),
            ("471003","HA-ABC","A320",3),
            ("4ca004","EI-DEF","B738",2),
            ("4ca005","EI-GHI","B738",2),
        ]
        with closing(collector.connect()) as db, db:
            db.execute("DELETE FROM visual_migrations WHERE name='operators-0981'")
            for hex_code,registration,kind,visits in airplanes:
                db.execute("INSERT INTO aircraft_catalog VALUES (?,?,?, ?,0,?,?,?)",
                           (hex_code,registration,"",kind,visits,base,last))
                db.execute("INSERT INTO collection_sessions VALUES (?,?,?,0)",(hex_code,last,visits))
            db.executemany("INSERT INTO daily(day,hex,first,last,callsign) VALUES (?,?,?,?,?)",(
                (day,"4ca001",base,last,"WZZ1"),      # More than one event on this day.
                (day,"4ba002",base,base+120,"THY2"), # One date-bounded event, estimated.
                (day,"471003",base,last,"WZZ3"),      # More than one event on this day.
                (day,"4ca004",base,base+120,"RYR4"), # Conflicts with observation_summary.
                (day,"4ca005",base,base+1800,"RYR5"),# Two events, one timed call on second.
            ))
            db.execute("INSERT INTO observation_summary(day,hex,callsign) VALUES (?,?,?)",
                       (day,"4ca004","WZZ4"))
            db.executemany("INSERT INTO collection_session_events(started,hex) VALUES (?,?)",(
                (base,"4ca001"),(base+1800,"4ca001"),
                (base,"4ba002"),
                (base,"471003"),(base+1800,"471003"),
                (base,"4ca004"),
                (base,"4ca005"),(base+1800,"4ca005"),
            ))
            db.execute("""INSERT INTO collection_session_events
                (started,hex,last_seen,callsign,airline,identity_source)
                VALUES (?,?,?,?,?,'callsign')""",(last,"4ca001",last,"WZZ1","WZZ"))
            db.executemany("INSERT INTO range_record VALUES (?,?,?,?,?)",(
                (day,base,"4ca001"," ryr1b ",40),  # Exact timestamp.
                (day,base+1801,"4ca001","RYR2",42),# Timed estimate.
                (day,base+1802,"4ca005","FDB5",43),# Must not apply to the first event.
                (day,base+1803,"471003","WZZ3",44),
                (day,base+1804,"471003","THY3",45), # Conflicting timed evidence.
            ))
            collection.award(db,"airframe","4ca001",base,"4ca001")
            db.execute("INSERT INTO collection_badges VALUES ('night',?)",(base,))
            before = self.snapshot(db)
        collector.init_database("LOCAL")
        with closing(collector.connect()) as db:
            after = self.snapshot(db)
            airlines = {r["label"]:r for r in after["airlines"]}
            view = collection.ranking(db,self.now,timezone.utc,view="airlines")
            carrier = next(r for r in view["airlines"] if r["label"]=="RYR")
            self.assertEqual(carrier["representative_hex"],"4ca001")
            self.assertEqual(carrier["without_flights"],2)  # Both RYR flights belong to the same HEX.
            self.assertEqual(carrier["airframes"],3)
            print("Synthetic airline counts before/after:",
                  {r["label"]:r["flights_total"] for r in before["airlines"]},
                  {r["label"]:r["flights_total"] for r in after["airlines"]})
            self.assertEqual((airlines["RYR"]["flights_total"],airlines["RYR"]["estimated_flights"]),(2,1))
            self.assertEqual((airlines["THY"]["flights_today"],airlines["THY"]["estimated_today"]),(1,1))
            self.assertEqual((airlines["WZZ"]["flights_total"],airlines["WZZ"]["detected_today"]),(1,1))
            self.assertEqual(airlines["FDB"]["flights_total"],1)
            self.assertEqual(after["unassigned_operator"]["flights_total"],7)
            for key in ("profile","models","countries","events"):
                self.assertEqual(before[key],after[key])
            row=collection.ranking(db,last,timezone.utc,group="airlines",label="RYR")["rows"][0]
            self.assertEqual((row["flights_total"],row["estimated_flights"]),(2,1))
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
        collector.init_database("LOCAL")
        with closing(collector.connect()) as db:
            self.assertEqual(self.snapshot(db),after)
            sources={r[0] for r in db.execute("SELECT DISTINCT identity_source FROM collection_session_events")}
            self.assertEqual(sources,{None,"callsign","legacy-exact","legacy-daily-estimate","legacy-timed-estimate"})

    def snapshot(self,db):
        rank=collection.ranking(db,self.now,timezone.utc)
        return {key:rank[key] for key in ("airlines","models","countries","unassigned_operator")} | {
            "profile":collection.profile(db),
            "events":db.execute("SELECT count(*) FROM collection_session_events").fetchone()[0]}
