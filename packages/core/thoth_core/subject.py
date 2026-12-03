"""Where and when: the one place a command's inputs become a chart.

Every astrology command goes through this module, so the same inputs give the same chart in every command.

PLACE: how the location was given (`PlaceMode`). Precedence, first match wins:

    COORDS_ZONE   --lat --lng --timezone   nothing is looked up; works offline
    CITY          --city [--nation]        coordinates and zone looked up online (GeoNames)
    COORDS        --lat --lng              zone looked up online from the coordinates
    DEFAULT       no place given           the command's own stated default (horary: New York; sky-only
                                           commands: Greenwich), otherwise an error

A place always ends up as latitude, longitude and an IANA zone. Charts are then calculated offline.

CLOCK: how the wall-clock time is read (`Clock`):

    STANDARD     the zone's standard or daylight time on that date
    LOCAL_MEAN   the date is before the zone had standard time: the place's own local mean time,
                 four minutes for each degree of longitude
    UTC          a moment with no birthplace clock: "now", or noon UTC on a given date
"""

from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone as dt_timezone
from enum import Enum
from pathlib import Path
from typing import Optional


class CoreError(Exception):
    """A problem the user can fix. Its message is the whole error output."""


class PlaceMode(str, Enum):
    COORDS_ZONE = "coordinates-and-zone"
    CITY = "city"
    COORDS = "coordinates"
    DEFAULT = "default"


class Clock(str, Enum):
    STANDARD = "standard-time"
    LOCAL_MEAN = "local-mean-time"
    UTC = "utc"


@dataclass(frozen=True)
class Place:
    mode: PlaceMode
    lat: float
    lng: float
    zone: str
    city: str
    nation: str

    def describe(self) -> dict:
        return {"lat": self.lat, "lng": self.lng, "city": self.city, "timezone": self.zone, "source": self.mode.value}


GREENWICH = Place(PlaceMode.DEFAULT, 51.4769, 0.0005, "Etc/UTC", "Greenwich", "GB")
NEW_YORK = Place(PlaceMode.DEFAULT, 40.7128, -74.006, "America/New_York", "New York", "US")


def cache_dir() -> Path:
    """Where place lookups are remembered: THOTH_CACHE_DIR, else the user's cache folder. Never the current folder."""
    if os.environ.get("THOTH_CACHE_DIR"):
        base = Path(os.environ["THOTH_CACHE_DIR"])
    elif os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "thoth" / "cache"
    else:
        base = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "thoth"
    try:
        base.mkdir(parents=True, exist_ok=True)
        return base
    except OSError:
        return Path(tempfile.gettempdir())


def _geonames_username() -> str:
    # The library's shared account is the default; a personal one avoids its hourly limit.
    return os.environ.get("KERYKEION_GEONAMES_USERNAME") or "century.boy"


def _check_zone(zone: str) -> str:
    import pytz

    try:
        pytz.timezone(zone)
    except Exception:
        raise CoreError(f"Unknown time zone '{zone}'. Use an IANA name such as America/New_York.")
    return zone


def _lookup_city(city: str, nation: str) -> Place:
    from kerykeion.fetch_geonames import FetchGeonames

    try:
        found = FetchGeonames(city, nation, username=_geonames_username(),
                              cache_name=cache_dir() / "geonames").get_serialized_data()
    except Exception as error:
        raise CoreError(f"Could not look up '{city}' ({error}). Check the network, or give --lat, --lng and --timezone.")
    if not found or "lat" not in found or "timezonestr" not in found:
        raise CoreError(f"Could not find the city '{city}' in {nation}. Check the spelling and --nation, "
                        "or give --lat, --lng and --timezone.")
    return Place(PlaceMode.CITY, float(found["lat"]), float(found["lng"]), found["timezonestr"],
                 found.get("name") or city, found.get("countryCode") or nation)


def _lookup_zone(lat: float, lng: float) -> str:
    import requests

    hint = "Add --timezone (for example --timezone America/New_York) to calculate offline."
    try:
        reply = requests.get("http://api.geonames.org/timezoneJSON",
                             params={"lat": lat, "lng": lng, "username": _geonames_username()}, timeout=15).json()
    except Exception:
        raise CoreError(f"Could not look up the time zone for {lat}, {lng}: no answer from GeoNames. {hint}")
    zone = reply.get("timezoneId")
    if not zone:
        raise CoreError(f"Could not find a time zone for {lat}, {lng}. {hint}")
    return zone


def resolve_place(city: Optional[str] = None, nation: str = "US", lat: Optional[float] = None,
                  lng: Optional[float] = None, zone: Optional[str] = None,
                  default: Optional[Place] = None) -> Place:
    """Turn a command's location options into a Place. See the module text for the modes and their order."""
    if (lat is None) != (lng is None):
        raise CoreError("Give both --lat and --lng, not one of them.")
    has_coords = lat is not None and lng is not None
    if has_coords and not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise CoreError("Latitude runs from -90 to 90 and longitude from -180 to 180.")
    if zone and not has_coords:
        raise CoreError("--timezone requires both --lat and --lng")
    if has_coords and zone:
        return Place(PlaceMode.COORDS_ZONE, lat, lng, _check_zone(zone), city or "Coordinates", nation)
    if city:
        return _lookup_city(city, nation)
    if has_coords:
        return Place(PlaceMode.COORDS, lat, lng, _lookup_zone(lat, lng), "Coordinates", nation)
    if default is not None:
        return default
    raise CoreError("Must provide either --city or both --lat and --lng")


def read_clock(place: Place, year: int, month: int, day: int, hour: int, minute: int) -> Clock:
    """Which clock a wall time at this place and date was on."""
    import pytz

    try:
        local = pytz.timezone(place.zone).localize(datetime(year, month, day, hour, minute))
    except Exception:
        return Clock.STANDARD
    return Clock.LOCAL_MEAN if local.tzname() == "LMT" else Clock.STANDARD


def make_subject(name: str, year: int, month: int, day: int, hour: int, minute: int, place: Place):
    """A chart for a wall-clock time at a place. Returns (subject, clock).

    Before standard time a town's clocks ran on its own local mean time. The zone database knows only the local
    mean time of each zone's reference city (Berlin for all of Germany), so a birth elsewhere in the zone would
    come out minutes off: 14 minutes for Ulm in 1879, about 3 degrees of Ascendant. Such a date is calculated
    from the birthplace's own longitude, to the nearest minute.
    """
    from kerykeion import AstrologicalSubject

    try:
        datetime(year, month, day, hour, minute)
    except ValueError as error:
        raise CoreError(f"Not a real date or time: {error}.")
    clock = read_clock(place, year, month, day, hour, minute)
    if clock is Clock.LOCAL_MEAN:
        utc = datetime(year, month, day, hour, minute) - timedelta(seconds=round(place.lng * 240)) + timedelta(seconds=30)
        subject = AstrologicalSubject(name, utc.year, utc.month, utc.day, utc.hour, utc.minute,
                                      city=place.city, nation=place.nation, lat=place.lat, lng=place.lng,
                                      tz_str="Etc/UTC", online=False)
    else:
        subject = AstrologicalSubject(name, year, month, day, hour, minute,
                                      city=place.city, nation=place.nation, lat=place.lat, lng=place.lng,
                                      tz_str=place.zone, online=False)
    return subject, clock


def moment(year: Optional[int] = None, month: Optional[int] = None, day: Optional[int] = None) -> datetime:
    """The moment a command is asked about, in UTC: now when no date is given, noon UTC on a given date.

    A dated question has one answer whenever and wherever it is asked; the machine's own clock and zone play no part.
    """
    now = datetime.now(dt_timezone.utc)
    if year is None and month is None and day is None:
        return now.replace(tzinfo=None, second=0, microsecond=0)
    try:
        return datetime(year or now.year, month or now.month, day or now.day, 12, 0)
    except ValueError as error:
        raise CoreError(f"Not a real date: {error}.")


def subject_at(name: str, when_utc: datetime, place: Place = GREENWICH):
    """A chart for a moment given in UTC, seen from a place (the place only sets the houses)."""
    from kerykeion import AstrologicalSubject

    return AstrologicalSubject(name, when_utc.year, when_utc.month, when_utc.day, when_utc.hour, when_utc.minute,
                               city=place.city, nation=place.nation, lat=place.lat, lng=place.lng,
                               tz_str="Etc/UTC", online=False)
