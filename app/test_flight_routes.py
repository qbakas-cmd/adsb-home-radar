import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from flight_routes import BatchedAdsbIm, LicensedProvider, ObservationIndex, PositionRouteSet, Resolver, agreement, callsign, outcome, route_from
import metadata


def airport(code,lat,lon):
    return {"iata":code,"lat":lat,"lon":lon}


def candidate(origin,destination,**extra):
    return {"route":{"origin":origin,"destination":destination,"stops":[]},"matched":False,**extra}


POLAND={"hex":"06a0b8","flight":"QTR17H","r":"A7-BCT","lat":50.2,"lon":19.1,"track":320,
        "route_session":"1000-1","observation_time":1000}
COLOMBO=candidate(airport("CMB",7.18,79.88),airport("DOH",25.27,51.61))
OSLO=candidate(airport("DOH",25.27,51.61),airport("OSL",60.2,11.1))


class FixtureProvider:
    limit=10

    def __init__(self,name,*responses):
        self.name=name
        self.responses=iter(responses)
        self.calls=0

    def lookup(self,plane):
        self.calls+=1
        data=next(self.responses)
        if isinstance(data,Exception):
            raise data
        return data


class RouteTests(unittest.TestCase):
    def test_normalization_and_session_change_and_reuse(self):
        self.assertEqual(callsign(" qtr17h "), "QTR17H")
        for invalid in ("QTR 17 H","../../foo","",None):
            self.assertEqual(callsign(invalid),"")
        tracker=ObservationIndex()
        def capture(hex_code,call,t):
            row={"hex":hex_code,"flight":call,"seen_pos":2}
            tracker.attach([row],t)
            self.assertEqual(row["observation_time"],t-2)
            return row["route_session"]
        session=capture("06a0b8"," qtr17h ",1000)
        self.assertEqual(capture("06a0b8","QTR17H",1100),session)
        self.assertNotEqual(capture("064000","QTR17H",1100),session)
        self.assertNotEqual(capture("06a0b8","QTR18H",1101),session)
        again=capture("06a0b8","QTR17H",1102)
        self.assertNotEqual(again,session)
        self.assertNotEqual(capture("06a0b8","QTR17H",2902),again)

    def test_reported_impossible_routes_do_not_reach_main_card(self):
        cases=[COLOMBO,candidate(airport("BCN",41.29,2.08),airport("TFS",28.04,-16.57)),
               candidate(airport("TZX",40.99,39.79),airport("SAW",40.9,29.3))]
        for case in cases:
            with self.subTest(case=case):
                result=outcome([{**case,"source":"ADSBdb"}],POLAND,1000)
                self.assertEqual(result["status"],"conflict")
                self.assertIsNone(result["route"])
                self.assertTrue(result["diagnostics"][0]["geometry"]["outside"])

    def test_track_is_advisory_and_midpoints_are_supported(self):
        route=route_from({"origin":airport("AAA",50,15),"midpoint":airport("BBB",50,20),
                          "destination":airport("CCC",55,20)})
        report=agreement(route,{**POLAND,"lat":50,"lon":18,"track":270})
        self.assertFalse(report["outside"])
        self.assertTrue(report["contrary_track"])
        self.assertIsNone(agreement(route,{}))

    def test_licensed_provider_checks_identity_time_and_position(self):
        adapter=LicensedProvider("https://example.test/flight","secret")
        valid={"flight_id":"example","hex":"06A0B8","callsign":"QTR17H","registration":"A7BCT",
               "observed_at":1001,"position":POLAND,"route_basis":"actual",**OSLO["route"]}
        with patch("flight_routes.fetch_json",return_value=valid) as fetch:
            match=adapter.lookup(POLAND)
            self.assertTrue(match["matched"])
            self.assertIn("at=1000",fetch.call_args.args[0])
            self.assertEqual(fetch.call_args.args[1]["Authorization"],"Bearer secret")
        for patch_data in ({"hex":"06a0b9"},{"observed_at":600},{"callsign":"QTR18H"},{"registration":"A7BCX"},
                           {"position":{"lat":0,"lon":0}}):
            with patch("flight_routes.fetch_json",return_value={**valid,**patch_data}):
                self.assertIsNone(adapter.lookup(POLAND))
        with patch("flight_routes.fetch_json",return_value={**valid,"diverted_to":airport("WAW",52,21)}):
            self.assertEqual(adapter.lookup(POLAND)["route"]["destination"]["iata"],"WAW")

    def test_cache_errors_conflicts_and_expiry(self):
        clock=[1000]
        provider=FixtureProvider("static",COLOMBO,OSError("offline"),None)
        alt=FixtureProvider("licensed",{**OSLO,"matched":True,"event":1000},None,None)
        resolver=Resolver([provider,alt],lambda:clock[0])
        self.assertEqual(resolver.lookup(POLAND)["status"],"confirmed")
        self.assertEqual(resolver.lookup(POLAND)["status"],"confirmed")
        self.assertEqual(provider.calls,1)
        clock[0]+=121
        result=resolver.lookup({**POLAND,"observation_time":1121})
        self.assertEqual(result["status"],"unavailable")
        self.assertEqual(result["diagnostics"][0]["status"],"error")
        clock[0]+=2
        resolver.lookup({**POLAND,"route_session":"1001-2"})
        self.assertEqual(provider.calls,3)
        conflicting=[{**route,"source":name,"matched":True,"event":1000}
                     for route,name in ((COLOMBO,"one"),(OSLO,"two"))]
        self.assertEqual(outcome(conflicting,POLAND,1000)["status"],"conflict")

    def test_rate_limit_backoff(self):
        now=[10]
        provider=FixtureProvider("ADSBdb",HTTPError("test",429,"limit",{},None))
        resolver=Resolver([provider],lambda:now[0])
        self.assertEqual(resolver.lookup(POLAND)["status"],"unavailable")
        now[0]+=30
        self.assertEqual(resolver.lookup(POLAND)["diagnostics"][0]["status"],"limited")
        self.assertEqual(provider.calls,1)

    def test_routeset_compares_position_and_callsign_and_falls_back(self):
        source=PositionRouteSet("adsb.im","https://adsb.im/api/0/routeset")
        wrong={"callsign":"QTR17H","plausible":False,"_airports":[COLOMBO["route"]["origin"],COLOMBO["route"]["destination"]]}
        good={"callsign":"QTR17H","plausible":True,"_airports":[OSLO["route"]["origin"],OSLO["route"]["destination"]]}
        with patch("flight_routes.fetch_json",side_effect=[[wrong],[good]]) as fetch:
            answer=Resolver([source,PositionRouteSet("adsb.lol","https://api.adsb.lol/api/0/routeset")]).lookup(POLAND)
            self.assertEqual(answer["status"],"probable")
            self.assertEqual(answer["source"],"adsb.lol")
            self.assertEqual(fetch.call_args.args[2],{"planes":[{"callsign":"QTR17H","lat":50.2,"lng":19.1}]})
        with patch("flight_routes.fetch_json",return_value=[{**good,"callsign":"OTHER"}]):
            self.assertIsNone(source.lookup(POLAND))

    def test_adsbim_queues_for_thirty_seconds_and_batches_requests(self):
        source=BatchedAdsbIm("https://example.test/contact")
        route={"callsign":"QTR17H","plausible":True,"_airports":[OSLO["route"]["origin"],OSLO["route"]["destination"]]}
        other={**POLAND,"hex":"440111","flight":"OTHER"}
        with patch("flight_routes.threading.Timer") as timer, patch("flight_routes.fetch_json",return_value=[route]) as request:
            self.assertEqual(source.lookup(POLAND)["provider_status"],"queued")
            source.lookup(other)
            timer.assert_called_once_with(30,source.flush)
            request.assert_not_called()
            source.flush()
            self.assertEqual(len(request.call_args.args[2]["planes"]),2)
            self.assertIn("https://example.test/contact",request.call_args.args[1]["User-Agent"])
            self.assertTrue(source.lookup(POLAND)["provider_plausible"])
            self.assertIsNone(source.lookup(other))

    def test_aircraft_metadata_requires_matching_hex(self):
        class Reply:
            def __enter__(self): return self
            def __exit__(self,*args): return False
            def read(self,*args): return b'{"response":{"aircraft":{"mode_s":"06A0B8","type":"787-8","icao_type":"B788","registration":"A7-BCT"}}}'
        with patch("metadata.urlopen",return_value=Reply()):
            self.assertEqual(metadata.public_aircraft("06a0b8")["registration"],"A7-BCT")
            self.assertIsNone(metadata.public_aircraft("06a0b9"))
