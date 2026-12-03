#!/usr/bin/env python3
"""Regenerate core-reference.json: output of the Python core (packages/core, Kerykeion + pyswisseph)
for fixed inputs. The engine tests compare the TypeScript commands with this file.

Run from packages/core:  uv run python ../engine/tests/fixtures/make-core-reference.py

The CLI geocodes place names online. Here every subject is built offline from coordinates and an
IANA zone, and the clock is frozen, so the file is reproducible.

Written for thoth-core 0.2.27. The `transit_scan` entry was replaced on 3 December 2026 with the output of
thoth-core 0.2.29, which reads each day at noon UTC (`thoth-core transit-scan` with the arguments stored in the entry)."""
import json, sys, warnings
from datetime import datetime
from pathlib import Path

warnings.simplefilter("ignore")
import kerykeion
import thoth_core.cli as cli
from typer.testing import CliRunner

NY = (40.7128, -74.006, "America/New_York")
LONDON = (51.5074, -0.1278, "Europe/London")
ULM = (48.4011, 9.9876, "Europe/Berlin")
ZONES = {(lat, lng): zone for lat, lng, zone in (NY, LONDON, ULM)}
zone_for = lambda lat, lng: ZONES.get((lat, lng), "UTC")

class FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 3, 9, 30)
cli.datetime = FrozenDatetime

LegacySubject = kerykeion.AstrologicalSubject
class OfflineSubject(LegacySubject):
    def __init__(self, *args, **kw):
        kw.setdefault("tz_str", zone_for(kw.get("lat"), kw.get("lng")))
        kw.update(online=False, city=kw.get("city") or "Coordinates", nation=kw.get("nation") or "US")
        super().__init__(*args, **kw)
kerykeion.AstrologicalSubject = OfflineSubject

ReturnFactory = kerykeion.PlanetaryReturnFactory
def offline_returns(subject, city=None, nation=None, lat=None, lng=None, **kw):
    return ReturnFactory(subject, city="Coordinates", nation=nation, lat=lat, lng=lng, tz_str=zone_for(lat, lng), online=False)
kerykeion.PlanetaryReturnFactory = offline_returns

def person(prefix, y, mo, d, h, mi, place, suffix=""):
    keys = ("year", "month", "day", "hour", "minute", "lat", "lng")
    values = (y, mo, d, h, mi, place[0], place[1])
    return [x for k, v in zip(keys, values) for x in (f"--{prefix}{k}{suffix}", str(v))]

A = (1990, 6, 15, 14, 30, NY)
B = (1988, 11, 2, 8, 15, LONDON)
EINSTEIN = (1879, 3, 14, 11, 30, ULM)
natal = person("natal-", *A)
two = person("", *A, suffix="1") + person("", *B, suffix="2")

CASES = {
    "chart": ["chart", *person("", *A), "--timezone", NY[2], "--name", "A"],
    "chart_full": ["chart", *person("", *A), "--timezone", NY[2], "--name", "A", "--full"],
    "chart_1879": ["chart", *person("", *EINSTEIN), "--timezone", ULM[2]],
    "transit": ["transit", *natal, "--transit-year", "2026", "--transit-month", "3", "--transit-day", "10", "--orb", "3"],
    "solar_return": ["solar-return", *natal, "--return-year", "2026"],
    "lunar_return": ["lunar-return", *natal, "--from-year", "2026", "--from-month", "3", "--from-day", "1"],
    "synastry": ["synastry", *two, "--name1", "A", "--name2", "B", "--orb", "6"],
    "composite": ["composite", *two, "--name1", "A", "--name2", "B"],
    "score": ["score", *two, "--name1", "A", "--name2", "B"],
    "progressions": ["progressions", *natal, "--target-year", "2026", "--target-month", "3", "--target-day", "10"],
    "solar_arc": ["solar-arc", *natal, "--target-year", "2026", "--target-month", "3", "--target-day", "10"],
    "transit_scan": ["transit-scan", *natal, "--start-year", "2026", "--start-month", "1", "--start-day", "1",
                     "--end-year", "2026", "--end-month", "2", "--end-day", "28", "--orb", "1", "--step", "day"],
    "horary": ["horary", "--question", "Will the work ship?", "--year", "2026", "--month", "3", "--day", "10",
               "--hour", "14", "--minute", "45", "--lat", str(NY[0]), "--lng", str(NY[1])],
    "ephemeris": ["ephemeris", "--body", "saturn", "--year", "2026", "--month", "3", "--day", "10"],
    "ephemeris_range": ["ephemeris-range", "--body", "mercury", "--start-year", "2026", "--start-month", "1", "--start-day", "1",
                        "--end-year", "2026", "--end-month", "6", "--end-day", "30", "--step", "week"],
    "ephemeris_multi": ["ephemeris-multi", "--bodies", "sun,moon,mercury,venus,mars,jupiter,saturn,chiron,mean_lilith,true_north_lunar_node",
                        "--start-year", "2026", "--start-month", "3", "--start-day", "1",
                        "--end-year", "2026", "--end-month", "3", "--end-day", "10", "--step", "day"],
    "ephemeris_multi_hour": ["ephemeris-multi", "--bodies", "moon", "--start-year", "2026", "--start-month", "3", "--start-day", "1",
                             "--end-year", "2026", "--end-month", "3", "--end-day", "2", "--step", "hour"],
    "moon": ["moon", "--year", "2026", "--month", "3", "--day", "10", "--lat", str(NY[0]), "--lng", str(NY[1])],
    "moon_extended": ["moon-extended", "--year", "2026", "--month", "3", "--day", "10", "--lat", str(NY[0]), "--lng", str(NY[1]), "--tz", NY[2]],
    "moon_extended_utc": ["moon-extended", "--year", "2027", "--month", "7", "--day", "1", "--lat", str(LONDON[0]), "--lng", str(LONDON[1]), "--tz", "UTC"],
    "tarot_card_number": ["tarot-card", "0"],
    "tarot_card_name": ["tarot-card", "tower"],
    "tarot_deck_cups": ["tarot-deck", "--filter", "cups"],
    "tarot_spreads": ["tarot-spreads"],
}

runner, out = CliRunner(), {}
for name, args in CASES.items():
    result = runner.invoke(cli.app, args)
    if result.exit_code != 0:
        sys.exit(f"{name} failed: {result.output}")
    text = result.stdout
    out[name] = {"args": args, "output": json.loads(text[text.index("{"):])}
# Eclipse sequences straight from pyswisseph, for the eclipse search.
import swisseph as swe
from kerykeion.moon_phase_details import utils
jd, solar, lunar = 2461041.5, [], []
for _ in range(8):
    flag, when = utils.compute_next_solar_eclipse_jd(jd); solar.append([when, utils.describe_solar_eclipse_type(flag)]); jd = when + 1
jd = 2461041.5
for _ in range(8):
    flag, when = utils.compute_next_lunar_eclipse_jd(jd); lunar.append([when, utils.describe_lunar_eclipse_type(flag)]); jd = when + 1
hybrid = []
for start in (2460035.5, 2463171.5, 2456585.5, 2453461.5, 2446874.5):
    flag, when = utils.compute_next_solar_eclipse_jd(start); hybrid.append([start, when, utils.describe_solar_eclipse_type(flag)])
out["eclipses"] = {"start_jd": 2461041.5, "solar": solar, "lunar": lunar, "hybrid": hybrid}
out["versions"] = {p: __import__("importlib.metadata").metadata.version(p) for p in ("kerykeion", "pyswisseph", "thoth-core")}
Path(__file__).with_name("core-reference.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
print("wrote", len(out), "cases")
