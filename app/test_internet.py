from contextlib import closing
from io import BytesIO
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import collector
import collection
import operations
import station_config
from internet_sources import InternetCache, PollPending, SourceUnavailable, aircraft_snapshot
import test_community
from http.server import ThreadingHTTPServer
import server
import json
from urllib.request import Request, urlopen


def point(code="a0b001", **fields):
    return {"hex":code,"lat":52.01,"lon":21.03,"seen":1,"seen_pos":1,
            "flight":"LOT123","alt_baro":35000,"rssi":-22,"messages":54,**fields}


CONFIG = {"mode":"INTERNET","name":"Stacja online","provider":"adsb-lol","radius":150,
          "site":{"lat":52,"lon":21,"alt":0},"timezone":"Europe/Warsaw","units":"metric",
          "theme":"control","night_brightness":55}


class FixtureProvider:
    period = 200

    def __init__(self):
        self.calls = 0
        self.error = None

    def request(self, lat, lon, radius, now):
        self.calls += 1
        if self.error:
            raise self.error
        return aircraft_snapshot({"now":now,"ac":[point()]},now,lat,lon,radius)


class InternetCacheTests(unittest.TestCase):
    def setUp(self):
        self.now = 1800000000
        self.quota = {}
        self.provider = FixtureProvider()
        self.cache = self.make_cache()

    def make_cache(self):
        return InternetCache({"adsb-lol":self.provider},lambda p:self.quota.get(p,0),
                             self.quota.__setitem__,lambda:self.now)

    def test_shared_rate_limit_retry_after_and_restart(self):
        snapshot = self.cache.read(CONFIG)
        self.assertIs(self.cache.read(CONFIG),snapshot)
        self.assertEqual(self.provider.calls,1)
        self.now += 199
        with self.assertRaises(PollPending):
            self.make_cache().read(CONFIG)
        self.now += 1
        self.provider.error = HTTPError("https://example.invalid",429,"quota",{"Retry-After":"750"},BytesIO())
        with self.assertRaisesRegex(SourceUnavailable,"429"):
            self.cache.read(CONFIG)
        self.assertEqual(self.quota["adsb-lol"],self.now+750)
        self.now += 749
        with self.assertRaises(SourceUnavailable):
            self.cache.read(CONFIG)
        self.assertEqual(self.provider.calls,2)

    def test_network_failure_backoff(self):
        self.provider.error=OSError("offline")
        with self.assertRaises(SourceUnavailable):
            self.cache.read(CONFIG)
        self.now += 400
        with self.assertRaises(SourceUnavailable):
            self.cache.read(CONFIG)
        self.assertEqual(self.quota["adsb-lol"],self.now+800)

    def test_stale_bad_out_of_radius_and_duplicates(self):
        now=self.now
        payload={"now":(now-2)*1000,"ac":[point(seen=3),point(seen=1),
            point("a0b002",seen_pos=40),point("a0b003",lat="52"),
            point("a0b004",lat=60),point("a0b005",lon=float("nan"))]}
        result=aircraft_snapshot(payload,now,52,21,50)
        self.assertEqual(len(result["aircraft"]),1)
        self.assertEqual(result["aircraft"][0]["seen"],1)
        self.assertEqual(result["aircraft"][0]["seen_pos"],3)
        with self.assertRaises(SourceUnavailable):
            aircraft_snapshot({"now":now-90,"ac":[]},now,52,21,50)


class InternetIntegrationTests(unittest.TestCase):
    run_server=test_community.CommunityTests.run_server
    setUp=test_community.CommunityTests.setUp

    def test_clean_setup_switch_separation_restart(self):
        provider=FixtureProvider()
        cache=InternetCache({"adsb-lol":provider},collector.quota_deadline,collector.save_quota_deadline)
        self.enterContext(patch.object(collector,"INTERNET",cache))
        app=self.run_server(server.Server,server.Handler)
        receiver=self.run_server(ThreadingHTTPServer,test_community.FixtureFeed)+"/data/aircraft.json"

        def request(path,payload=None):
            data=None if payload is None else json.dumps({"token":"fixture-token",**payload}).encode()
            with urlopen(Request(app+path,data=data,headers={"Content-Type":"application/json"}),timeout=5) as response:
                return json.load(response)

        self.assertFalse(request("/api/setup")["ready"])
        self.assertEqual(request("/api/setup/test",CONFIG)["count"],1)
        self.assertEqual(request("/api/setup/save",{"config":CONFIG})["mode"],"INTERNET")
        self.assertEqual(provider.calls,1)
        first=request("/api/feed")
        self.assertEqual(first["source_state"],"first")
        self.assertEqual(first["aircraft"],[])
        snapshot=cache.read(CONFIG)
        collector.ingest(snapshot,snapshot["fetched"],mode="INTERNET")
        visible=request("/api/live")[0]
        self.assertEqual(visible["observation_source"],"internet")
        self.assertNotIn("rssi",visible)
        self.assertNotIn("messages",visible)
        self.assertEqual(request("/api/coverage"),[])
        summary=request("/api/radar-summary")
        self.assertEqual(summary["collection"]["airframes"],1)
        self.assertEqual(summary["schedule"]["interval"],200)
        self.assertGreater(summary["schedule"]["due"],summary["schedule"]["at"])
        self.assertLess(visible["position_at"],snapshot["fetched"])
        self.assertEqual(request("/api/aircraft")[0]["hex"],"a0b001")
        with closing(collector.connect("INTERNET")) as db, db:
            collection.sync(db,time.time())
            total=collection.profile(db)
        collector.status.update(source_failure="quota",error="HTTP 429")
        limited=request("/api/feed")
        self.assertTrue(limited["stale"])
        self.assertEqual(limited["source_state"],"quota")
        self.assertEqual(limited["aircraft"][0]["hex"],"a0b001")
        with patch.object(collector.time,"time",return_value=snapshot["fetched"]+601):
            self.assertEqual(collector.current_feed()["aircraft"],[])
        collector.status["last_success"]=None
        collector.station={"mode":"LOCAL","timezone":"UTC"}
        collector.init()
        self.assertEqual(request("/api/feed")["aircraft"][0]["hex"],"a0b001")
        self.assertEqual(request("/api/setup")["mode"],"INTERNET")
        self.assertEqual(request("/api/visual-map?period=1h&mode=density")["samples"],1)
        local={**CONFIG,"mode":"LOCAL","feed":receiver,"name":"Własny odbiornik"}
        self.assertEqual(request("/api/setup/save",{"config":local})["mode"],"LOCAL")
        self.assertEqual(request("/api/radar-summary")["collection"]["airframes"],0)
        self.assertEqual(request("/api/visual-map?period=1h&mode=density")["samples"],0)
        collector.ingest({"aircraft":[point("a0b002")]},time.time())
        self.assertEqual(request("/api/aircraft")[0]["hex"],"a0b002")
        self.assertTrue(request("/api/coverage"))
        self.assertEqual(request("/api/setup/save",{"config":CONFIG})["mode"],"INTERNET")
        self.assertEqual(request("/api/aircraft")[0]["hex"],"a0b001")
        with closing(collector.connect("INTERNET")) as db:
            self.assertEqual(collection.profile(db),total)
        with closing(collector.connect("LOCAL")) as db:
            self.assertTrue(operations.coverage(db))
            self.assertEqual(station_config.read(db)["name"],"Własny odbiornik")
