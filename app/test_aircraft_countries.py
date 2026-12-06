import unittest

from aircraft_countries import allocation, classify, country


class AircraftCountryTests(unittest.TestCase):
    def test_registration_marks(self):
        examples = {"9H-WDF":"Malta", "SP-LRA":"Polska", "N123AB":"Stany Zjednoczone",
                    "ZA-ARA":"Albania", "VP-CAB":"Kajmany", "9I-ABC":"Zambia"}
        for registration, expected in examples.items():
            with self.subTest(registration=registration):
                self.assertEqual(country(registration), expected)

    def test_shared_marks_and_independent_allocation(self):
        self.assertEqual(classify("B-16701","899001"),("TW","TW","corroborated"))
        self.assertEqual(classify("B-1234","780001"),("CN","CN","corroborated"))
        self.assertEqual(classify("B-1234",""),(None,None,"shared"))
        self.assertEqual(classify("HB-JAA","4b0000"),(None,"CH","shared"))
        self.assertEqual(classify("9H-XYZ","488000"),("MT","PL","mismatch"))
        self.assertEqual(classify("","4d2000"),(None,"MT","missing"))
        self.assertEqual(classify("ZZ-ABC",""),(None,None,"prefix"))
        self.assertIsNone(allocation("~4d2000"))
        self.assertIsNone(allocation("f09000"))

    def test_allocation_boundaries_and_overlaps(self):
        self.assertEqual(allocation("4d27ff"),"MT")
        self.assertIsNone(allocation("4d2800"))
        self.assertEqual(allocation("789001"),"HK")
        self.assertEqual(allocation("78a000"),"CN")
