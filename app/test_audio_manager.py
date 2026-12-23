import base64
import json
import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

import audio_manager
import collector
import server
import test_community

# Structurally valid MPEG1 Layer III frames; no real user recordings.
FRAME = bytes.fromhex("fffb90c4") + bytes(413)
FIRST = FRAME * 3
SECOND = FRAME * 4

class AudioTests(unittest.TestCase):
    setUp = test_community.CommunityTests.setUp
    run_server = test_community.CommunityTests.run_server

    def request(self, path, payload=None, auth="fixture-token", site="same-origin"):
        headers={"Content-Type":"application/json","Sec-Fetch-Site":site}
        if auth is not None:
            headers["Authorization"]="Bearer "+auth
        req=Request(self.base+path,data=None if payload is None else json.dumps(payload).encode(),headers=headers)
        with urlopen(req,timeout=8) as response:
            return response.read()

    def upload(self, name="test", lang="pl", data=FIRST, **kwargs):
        return self.request("/api/audio-manager",{"action":"upload","lang":lang,"name":name,
                         "data":base64.b64encode(data).decode()},**kwargs)

    def test_roundtrip_and_fallback(self):
        old=Path(collector.DB).parent/"mount"
        old.mkdir()
        (old/"test.mp3").write_bytes(b"private legacy")
        with patch.object(server,"AUDIO",old):
            self.base=self.run_server(server.Server,server.Handler)
            self.assertEqual(self.request("/audio/test.mp3"),b"private legacy")
            self.upload()
            self.assertEqual(json.loads(self.request("/api/audio-manager"))["test"],"custom")
            self.assertIn("test",json.loads(self.request("/api/audio")))
            self.assertEqual(self.request("/audio/test.mp3"),FIRST)
            self.assertEqual(self.request("/audio/pl/test.mp3"),FIRST)
            self.upload(data=SECOND)
            self.upload(lang="en")
            self.assertEqual(self.request("/audio/en/test.mp3"),FIRST)
            self.assertEqual(self.request("/audio/test.mp3"),SECOND)
            self.base=self.run_server(server.Server,server.Handler)
            self.assertEqual(self.request("/audio/test.mp3"),SECOND)
            self.request("/api/audio-manager",{"action":"delete","lang":"pl","name":"test"})
            self.assertEqual(self.request("/audio/test.mp3"),b"private legacy")
            self.assertEqual(self.request("/audio/en/test.mp3"),FIRST)
            self.assertEqual((old/"test.mp3").read_bytes(),b"private legacy")

    def test_reject_bad_requests_and_keep_previous(self):
        self.base=self.run_server(server.Server,server.Handler)
        self.upload()
        for kwargs, code in [
            ({"auth":None},403),({"auth":"wrong"},403),({"site":"cross-site"},403),
            ({"name":"../test"},400),({"lang":"../pl"},400),({"data":b"not mp3"},400),
            ({"data":FIRST[:-1]},400),({"data":b"x"*(audio_manager.MAX_BYTES+1)},413)]:
            with self.assertRaises(HTTPError) as e:
                self.upload(**kwargs)
            self.assertIn(e.exception.code,(code,400) if code==413 else (code,))
        with self.assertRaises(HTTPError) as e:
            self.request("/api/audio-manager",{"action":"upload","lang":"pl","name":"test","data":"!notbase64"})
        self.assertEqual(e.exception.code,400)
        self.assertEqual(self.request("/audio/test.mp3"),FIRST)

    def test_serialized_storage_and_backup(self):
        def put(data):
            return audio_manager.modify(collector.DB,{"lang":"pl","name":"test","action":"upload",
              "data":base64.b64encode(data).decode()})
        put(FIRST)
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(put,[FIRST,SECOND]))
        expected=audio_manager.read(collector.DB,"pl","test")
        self.assertIn(expected,(FIRST,SECOND))
        copy=Path(collector.DB).with_name("copy.sqlite")
        with closing(sqlite3.connect(audio_manager.path(collector.DB))) as src, closing(sqlite3.connect(copy)) as dst:
            src.backup(dst)
            self.assertEqual(dst.execute("PRAGMA quick_check").fetchone()[0],"ok")
            self.assertEqual(dst.execute("SELECT mp3 FROM recordings").fetchone()[0],expected)

    def test_reject_symlink(self):
        target=Path(collector.DB).parent/"outside"
        target.write_bytes(b"unchanged")
        audio_manager.path(collector.DB).symlink_to(target)
        with self.assertRaises(ValueError):
            audio_manager.modify(collector.DB,{"lang":"pl","name":"test","action":"upload","data":base64.b64encode(FIRST).decode()})
        self.assertEqual(target.read_bytes(),b"unchanged")
