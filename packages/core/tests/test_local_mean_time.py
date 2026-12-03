"""Births before standard time use the birthplace's own local mean time, not the zone's reference city's.

Einstein, 14 March 1879, 11:30 in Ulm. The published chart (birth certificate time) has the Ascendant at Cancer 11°39'
and the Moon at Sagittarius 14°32'. With Berlin's local mean time, which is what the zone database holds for
Europe/Berlin, the Ascendant came out at Cancer 8°55'. Both runs are offline: coordinates and a zone are given.
"""
import json
import subprocess
import sys


def chart(*args: str) -> dict:
    out = subprocess.run([sys.executable, "-m", "thoth_core.cli", "chart", *args], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def test_birth_before_standard_time_uses_the_birthplaces_longitude():
    c = chart("--year", "1879", "--month", "3", "--day", "14", "--hour", "11", "--minute", "30",
              "--lat", "48.4011", "--lng", "9.9876", "--timezone", "Europe/Berlin", "--nation", "DE")
    assert c["houses"]["1"]["sign"] == "Can"
    assert abs(c["houses"]["1"]["position"] - 11.65) < 0.2          # Cancer 11°39'
    assert c["planets"]["moon"]["sign"] == "Sag"
    assert abs(c["planets"]["moon"]["position"] - 14.53) < 0.05      # Sagittarius 14°32'


def test_modern_birth_is_unchanged():
    c = chart("--year", "2000", "--month", "1", "--day", "1", "--hour", "12", "--minute", "0",
              "--lat", "51.5074", "--lng", "-0.1278", "--timezone", "Europe/London", "--nation", "GB")
    assert c["houses"]["1"]["sign"] == "Ari"
    assert abs(c["houses"]["1"]["position"] - 24.0146) < 0.001
