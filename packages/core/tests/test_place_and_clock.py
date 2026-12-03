"""One resolver turns a command's inputs into a place and a clock (thoth_core/subject.py).

These tests run offline: the two online lookups are replaced where a mode needs them.
"""
import json
import subprocess
import sys
from datetime import datetime

import pytest

from thoth_core import subject
from thoth_core.subject import Clock, CoreError, GREENWICH, NEW_YORK, PlaceMode, make_subject, moment, resolve_place


def core(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-m", "thoth_core.cli", *args], capture_output=True, text=True)


@pytest.fixture
def lookups(monkeypatch):
    """Stand in for GeoNames: New York by name, and the zone for New York's coordinates."""
    asked = []
    monkeypatch.setattr(subject, "_lookup_city", lambda city, nation: asked.append(("city", city)) or
                        subject.Place(PlaceMode.CITY, 40.71427, -74.00597, "America/New_York", "New York", "US"))
    monkeypatch.setattr(subject, "_lookup_zone", lambda lat, lng: asked.append(("zone", lat, lng)) or "America/New_York")
    return asked


def test_coordinates_with_a_zone_look_nothing_up(lookups):
    place = resolve_place(lat=40.7128, lng=-74.006, zone="America/New_York")
    assert (place.mode, place.zone, lookups) == (PlaceMode.COORDS_ZONE, "America/New_York", [])


def test_coordinates_alone_keep_their_coordinates_and_get_their_own_zone(lookups):
    # Before 0.2.29 this chart was silently calculated for Greenwich.
    place = resolve_place(lat=40.7128, lng=-74.006)
    assert (place.mode, place.lat, place.lng, place.zone) == (PlaceMode.COORDS, 40.7128, -74.006, "America/New_York")


def test_every_way_of_naming_a_place_gives_the_same_chart(lookups):
    charts = [make_subject("x", 1990, 6, 15, 14, 30, place)[0] for place in (
        resolve_place(lat=40.71427, lng=-74.00597, zone="America/New_York"),
        resolve_place(lat=40.71427, lng=-74.00597),
        resolve_place(city="New York", nation="US"),
    )]
    assert len({(round(c.moon.abs_pos, 4), round(c.first_house.abs_pos, 4)) for c in charts}) == 1


def test_order_when_several_are_given(lookups):
    assert resolve_place(city="New York", lat=1.0, lng=2.0, zone="Etc/UTC").mode is PlaceMode.COORDS_ZONE
    assert resolve_place(city="New York", lat=1.0, lng=2.0).mode is PlaceMode.CITY
    assert resolve_place(default=NEW_YORK) is NEW_YORK and NEW_YORK.mode is PlaceMode.DEFAULT


@pytest.mark.parametrize("options, message", [
    ({}, "Must provide either --city or both --lat and --lng"),
    ({"lat": 40.0}, "both --lat and --lng"),
    ({"zone": "America/New_York"}, "--timezone requires both --lat and --lng"),
    ({"lat": 400.0, "lng": 0.0, "zone": "Etc/UTC"}, "Latitude runs from -90 to 90"),
    ({"lat": 40.0, "lng": 0.0, "zone": "Mars/Olympus"}, "Unknown time zone"),
])
def test_a_place_that_cannot_be_used_is_refused(options, message):
    with pytest.raises(CoreError, match=message):
        resolve_place(**options)


def test_the_clock_is_named():
    ulm = resolve_place(lat=48.4011, lng=9.9876, zone="Europe/Berlin")
    assert make_subject("x", 1879, 3, 14, 11, 30, ulm)[1] is Clock.LOCAL_MEAN
    assert make_subject("x", 1990, 6, 15, 14, 30, ulm)[1] is Clock.STANDARD


def test_a_dated_question_means_noon_utc_whenever_it_is_asked():
    assert moment(2027, 1, 15) == datetime(2027, 1, 15, 12, 0)
    first, second = (json.loads(core("ephemeris", "--body", "moon", "--year", "2027", "--month", "1", "--day", "15").stdout)
                     for _ in range(2))
    assert first == second and abs(first["position"] - 20.746) < 0.001


def test_the_chart_says_how_it_read_its_inputs():
    out = json.loads(core("chart", "--year", "1879", "--month", "3", "--day", "14", "--hour", "11", "--minute", "30",
                          "--lat", "48.4011", "--lng", "9.9876", "--timezone", "Europe/Berlin").stdout)
    assert out["location"]["source"] == "coordinates-and-zone" and out["location"]["timezone"] == "Europe/Berlin"
    assert out["clock"] == "local-mean-time"


@pytest.mark.parametrize("args", [
    ("chart", "--year", "1990", "--month", "6", "--day", "15"),
    ("ephemeris", "--body", "zzz"),
    ("tarot-card", "zzz"),
    ("chart", "--year", "1990", "--month", "2", "--day", "31", "--lat", "0", "--lng", "0", "--timezone", "Etc/UTC"),
])
def test_an_error_is_one_json_line_on_stderr_and_nothing_on_stdout(args):
    run = core(*args)
    assert run.returncode == 1 and run.stdout == ""
    assert list(json.loads(run.stderr)) == ["error"]            # one object: json.loads refuses two


def test_the_version_is_written_once():
    from thoth_core import __version__
    assert json.loads(core("version").stdout) == {"version": __version__}
    assert GREENWICH.zone == "Etc/UTC"
