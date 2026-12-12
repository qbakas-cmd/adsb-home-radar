import re

FLIGHT_GAP_SECONDS = 1800
PLACEHOLDERS = {"UNKNOWN", "UNKN", "UNK", "NULL", "NONE", "N/A", "ZZZZ", "TBD"}


def callsign(value):
    value = str(value or "").strip().upper()
    return value if re.fullmatch(r"[A-Z0-9-]{1,16}", value) and value not in PLACEHOLDERS else ""


def flight_operator(value):
    match = re.fullmatch(r"([A-Z]{3})[0-9][A-Z0-9]*", callsign(value))
    return match[1] if match else ""


def operator_code(value):
    value = str(value or "").strip().upper()
    return value if re.fullmatch(r"[A-Z]{3}", value) and value not in PLACEHOLDERS else ""


def aircraft_type(value):
    value = str(value or "").strip().upper()
    return value if re.fullmatch(r"[A-Z][A-Z0-9]{1,3}", value) and value not in PLACEHOLDERS else ""


def register_sql(db):
    db.create_function("flight_operator", 1, flight_operator, deterministic=True)
    db.create_function("operator_code", 1, operator_code, deterministic=True)
    db.create_function("aircraft_type", 1, aircraft_type, deterministic=True)
