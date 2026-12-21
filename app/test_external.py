import importlib
import json
import os
import unittest
from unittest.mock import patch
from urllib.request import urlopen

import flight_routes
import metadata
import server
import test_community


class SourcePolicy(unittest.TestCase):
    setUp = test_community.CommunityTests.setUp
    run_server = test_community.CommunityTests.run_server

    def test_external_defaults_and_explicit_choice(self):
        base = self.run_server(server.Server, server.Handler)
        def options():
            with urlopen(base + "/api/setup", timeout=4) as response:
                data = json.load(response)
                return data["photosEnabled"], data["weatherEnabled"]
        try:
            with patch.dict(os.environ, {"RADAR_PUBLIC_METADATA": "1",
                                         "RADAR_ADSBDB_ROUTES": "1"}):
                for name in list(os.environ):
                    if name.startswith("RADAR_") and name not in ("RADAR_PUBLIC_METADATA", "RADAR_ADSBDB_ROUTES"):
                        del os.environ[name]
                self.assertEqual(options(), (False, False))
                self.assertFalse(importlib.reload(metadata).enabled())
                self.assertFalse(flight_routes.configured().providers)
                os.environ.update(RADAR_ADSBDB_PERMISSION="1",
                                  RADAR_PLANESPOTTERS="1", RADAR_OPEN_METEO="1")
                self.assertTrue(importlib.reload(metadata).enabled())
                self.assertEqual(len(flight_routes.configured().providers), 1)
                self.assertEqual(options(), (True, True))
        finally:
            importlib.reload(metadata)
