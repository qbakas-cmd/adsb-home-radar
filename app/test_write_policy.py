import json
import os
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import server
import test_community

class WriteTests(unittest.TestCase):
    setUp = test_community.CommunityTests.setUp
    run_server = test_community.CommunityTests.run_server

    def test_write_policy(self):
        base = self.run_server(server.Server,server.Handler)
        paths = ('site','favorites','collector-rules','import')
        for path in paths:
            for auth in (None, 'Bearer wrong', 'Basic fixture-token'):
                headers={'Content-Type':'application/json'}
                if auth:
                    headers['Authorization']=auth
                req=Request(base+'/api/'+path,data=b'{}',headers=headers)
                with self.assertRaises(HTTPError) as e:
                    urlopen(req,timeout=4)
                self.assertEqual(e.exception.code,403)
                self.assertNotIn(b'fixture-token',e.exception.read())
        with patch.dict(os.environ,RADAR_SETUP_TOKEN=''):
            req=Request(base+'/api/favorites',data=b'{}',headers={
                'Authorization':'Bearer fixture-token','Content-Type':'application/json'})
            with self.assertRaises(HTTPError) as e:
                urlopen(req,timeout=4)
            self.assertEqual(e.exception.code,403)
        with urlopen(base+'/api/favorites',timeout=4) as response:
            self.assertEqual(json.load(response),[])
