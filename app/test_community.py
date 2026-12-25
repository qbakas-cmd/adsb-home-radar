import os
import tempfile
import threading
import time
import unittest
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import json

import collector
import collection
import operations
import server
import station_config
from receiver_sources import LocalSource, discover, feed_url, normalize


class FixtureFeed(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path!="/data/aircraft.json":
            self.send_error(404)
            return
        data=json.dumps({"now":time.time(),"aircraft":[{"hex":"ABC123","seen":1,"lat":52,"lon":21,"seen_pos":1},
            {"hex":"abc123","seen":10},{"hex":"000000","seen":1}]}).encode()
        self.send_response(200)
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self,*args):
        pass


class CommunityTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for override in (patch.object(collector,"DB",str(Path(tmp.name)/"history.sqlite")),
                         patch.object(collector,"FEED",""),patch.object(collector,"station",{}),
                         patch.object(collector,"TZ",collector.timezone.utc),patch.object(collector,"TZ_NAME","UTC"),
                         patch.dict(collector.status,collector.status.copy()),
                         patch.dict(os.environ,{"TZ":"UTC","RADAR_SETUP_TOKEN":"fixture-token"})):
            self.enterContext(override)
        collector.init()

    def run_server(self,cls,handler):
        instance=cls(("127.0.0.1",0),handler)
        thread=threading.Thread(target=instance.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(instance.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(instance.shutdown)
        return "http://127.0.0.1:"+str(instance.server_port)

    def test_setup_probe_save_and_restart_without_internet(self):
        upstream=self.run_server(ThreadingHTTPServer,FixtureFeed)+"/data/aircraft.json"
        app=self.run_server(server.Server,server.Handler)
        def request(path,payload=None):
            req=Request(app+path,data=None if payload is None else json.dumps(payload).encode(),
                        headers={"Content-Type":"application/json"})
            with urlopen(req,timeout=5) as response:
                return json.load(response)
        self.assertFalse(request("/api/setup")["ready"])
        self.assertEqual(request("/health")["version"],station_config.VERSION)
        with self.assertRaises(HTTPError) as invalid:
            request("/api/setup/test",{"token":"wrong","feed":upstream})
        self.assertEqual(invalid.exception.code,403)
        with self.assertRaises(HTTPError) as bad_endpoint:
            request("/api/setup/test",{"token":"fixture-token","feed":upstream.replace("/data/","/bad/")})
        self.assertEqual(bad_endpoint.exception.code,400)
        found=request("/api/setup/test",{"token":"fixture-token","feed":upstream})
        self.assertEqual(found["count"],1)
        self.assertEqual(discover([upstream.replace("/data/","/bad/"),upstream])["address"],upstream)
        config={"mode":"LOCAL","feed":upstream,"name":"Test station","timezone":"UTC","units":"aviation",
                "site":{"lat":52,"lon":21,"alt":100},"theme":"night","night_brightness":55}
        saved=request("/api/setup/save",{"token":"fixture-token","config":config})
        self.assertTrue(saved["ready"])
        self.assertNotIn("feed",saved)
        collector.init()
        self.assertEqual(collector.station["feed"],upstream)
        collector.ingest(LocalSource(upstream).read(),time.time())
        self.assertEqual(request("/api/live")[0]["observation_source"],"local")
        self.assertEqual(request("/health")["sources"]["local"]["aircraft"],1)
        self.assertIsNone(request("/health")["sources"]["internet"])
        exported=request("/api/setup/export",{"token":"fixture-token"})
        self.assertEqual(exported["site"],config["site"])
        self.assertNotIn("token",exported)

    def test_upgrade_preserves_094_history_xp_and_badges(self):
        now=time.time()
        with closing(collector.connect()) as db, db:
            db.execute("DROP TABLE station_config")
            operations.save_site(db,{"lat":52,"lon":21,"alt":90})
            db.execute("INSERT INTO daily VALUES('2025-01-01','abc123',1,2,'OLD',100,70,200)")
            db.execute("INSERT INTO collection_badges VALUES('century',1)")
            collection.award(db,"airframe","abc123",now,"abc123")
            before=collection.profile(db)
        with patch.object(collector,"FEED","http://receiver/data/aircraft.json"):
            collector.init()
            with closing(collector.connect()) as db:
                self.assertEqual(collection.profile(db),before)
                self.assertEqual(operations.site(db)["alt"],90)
                self.assertEqual(db.execute("SELECT callsign FROM daily").fetchone()[0],"OLD")
                self.assertTrue(station_config.read(db,collector.FEED)["ready"])

    def test_stale_data_and_bad_urls(self):
        for url in ("file:///data/aircraft.json","http://user:pass@receiver/aircraft.json","http://receiver/anything"):
            with self.assertRaises(ValueError):
                feed_url(url)
        with self.assertRaises(ValueError):
            normalize({"now":10,"aircraft":[]},100)
        self.assertEqual(normalize({"now":10,"aircraft":[]},10)["aircraft"],[])
