# thoth-api

Thoth calculates astrology charts, tarot draws, gematria and numerology. This API offers every command of the `thoth` command-line tool (the CLI, `packages/cli`) as an HTTP endpoint. It is a stateless Cloudflare Worker over `packages/engine`, with no accounts and no storage. Calculations run in TypeScript on the official Swiss Ephemeris (WebAssembly, DE441 data for 1800 to 2399).

Base URL: `https://thoth-api.aklo.workers.dev`. Licence: AGPL-3.0-or-later.

## Rules for every route

- `POST` routes take a JSON object. `GET` routes take query parameters. Responses are JSON. The one exception is a chart image asked for with `Accept: image/svg+xml` (see Chart images).
- Errors are `{"error": "..."}`. Bad input is `400`, an unknown route `404`, more than 60 requests a minute from one address `429`, anything else `500`.
- CORS is open (`Access-Control-Allow-Origin: *`). Responses are not cached.
- Request fields are the CLI's flags with underscores: `--natal-date` is `natal_date`.
- Dates are `YYYY-MM-DD`, clock times `HH:MM` (24 hour).
- The API never looks a place up. The CLI's `--city` lookup is replaced by three fields:
  - `lat` and `lng` in decimal degrees (north and east positive). `latitude` and `longitude` are accepted too.
  - `timezone`, an IANA name such as `America/New_York`, for the clock time you give. `tz` is accepted too.
  - Or skip the clock time and zone and give a UTC instant: `utc` (or `natal_utc`, `utc1`, `utc2`, `transit_utc`), for example `1990-06-15T18:30:00Z`.
- `city` and `return_city` are optional labels. They are echoed back and never looked up.
- Dates before 06:00 UT on 1 January 1800 or after 31 December 2399 fail with `400 Installed ephemeris covers 1800–2399.` The planet data covers those 600 years (the first six hours are lost to Pluto's light-time), and the API does not switch to a lower-precision ephemeris outside them.
- The seven routes whose CLI command takes `--svg` can return the chart as an SVG image: send `"svg": true`. See Chart images. `svg_file` (`--svg-file`) returns `400`, because the API cannot write a file for you.
- Signs are three-letter codes (`Ari` to `Pis`). `position` is degrees within the sign, `abs_position` degrees from 0° Aries.
- Planet tables use lower-case keys (`sun`, `mean_lilith`, `true_north_lunar_node`). Aspect lists use the names of Kerykeion, the Python astrology library the CLI is built on: `Sun`, `Mean_Lilith`, `True_North_Lunar_Node`, `True_South_Lunar_Node`, `Ascendant`, `Descendant`, `Medium_Coeli` (midheaven), `Imum_Coeli`.
- Charts are tropical, apparent geocentric, with Placidus houses, the true node, mean Lilith and Chiron. Beyond 66° of latitude the houses are those of 66°, as in the CLI.

Where a command falls back on the clock in the CLI, the API does the same. With no date and no time, the moment is now. A date without a time means noon UTC on that date, so a dated question has the same answer whenever it is asked (`ephemeris`, `moon`, `transit`'s `transit_date`). `horary` is the exception: a part left out comes from the present moment on the clock of the place.

## Endpoints

| CLI command | Endpoint |
|---|---|
| `thoth chart` | `POST /v1/chart` |
| `thoth transit` | `POST /v1/transit` |
| `thoth transit-scan` | `POST /v1/transit-scan` |
| `thoth solar-return` | `POST /v1/solar-return` |
| `thoth lunar-return` | `POST /v1/lunar-return` |
| `thoth synastry` | `POST /v1/synastry` |
| `thoth composite` | `POST /v1/composite` |
| `thoth score` | `POST /v1/score` |
| `thoth progressions` | `POST /v1/progressions` |
| `thoth solar-arc` | `POST /v1/solar-arc` |
| `thoth horary` | `POST /v1/horary` |
| `thoth electional` | `POST /v1/electional` |
| `thoth ephemeris` | `POST /v1/ephemeris` |
| `thoth ephemeris-range` | `POST /v1/ephemeris-range` |
| `thoth ephemeris-multi` | `POST /v1/ephemeris-multi` |
| `thoth moon`, `thoth moon --extended` | `POST /v1/moon` |
| `thoth tarot` | `POST /v1/tarot` |
| `thoth tarot-card` | `GET /v1/tarot/card` |
| `thoth tarot-deck` | `GET /v1/tarot/deck` |
| `thoth tarot-spreads` | `GET /v1/tarot/spreads` |
| `thoth gematria` | `POST /v1/gematria` |
| `thoth gematria-lookup` | `GET /v1/gematria/lookup` |
| `thoth numerology` | `POST /v1/numerology` |
| `thoth numerology-year` | `POST /v1/numerology/year` |
| `thoth key` | `GET /v1/key` |
| `thoth core-version` | `GET /v1/version` |

Routes that predate this table and are not CLI commands: `GET /v1/health`, `GET /v1/sky`, `POST /v1/horizon`, `POST /v1/natal`, `POST /v1/transits`, `GET /v1/thoth`. They are described at the end.

In the examples, `…` marks output cut for length.

## Chart images

Seven routes can draw their chart as an SVG image. They are the seven commands that take `--svg` in the CLI.

| Route | Drawing |
|---|---|
| `/v1/chart` | One wheel: the natal chart |
| `/v1/transit` | Two wheels: the natal chart inside, the transit sky outside |
| `/v1/solar-return`, `/v1/lunar-return` | One wheel: the return chart |
| `/v1/synastry` | Two wheels: person 1 inside, person 2 outside |
| `/v1/composite` | One wheel: the composite chart |
| `/v1/progressions` | One wheel: the progressed chart on its own, as in the CLI |

There are two ways to ask for it.

- Send `"svg": true` in the body. The response is the usual JSON with one more field, `svg`: the image as a string.
- Send the header `Accept: image/svg+xml`. The response is the image alone, with `Content-Type: image/svg+xml; charset=utf-8`. You do not need `svg` in the body. Errors are still JSON.

```sh
curl -X POST https://thoth-api.aklo.workers.dev/v1/chart -H 'Content-Type: application/json' -H 'Accept: image/svg+xml' -o chart.svg \
  -d '{"date":"1990-06-15","time":"14:30","timezone":"America/New_York","lat":40.7128,"lng":-74.006,"name":"A"}'
```

What the image shows:

- The zodiac ring with the twelve signs. The Ascendant is on the left and the signs run counter-clockwise.
- The Placidus house cusps and house numbers of the inner (or only) chart. Its four angles are named on the rim: `AC`, `MC`, `DC`, `IC`.
- Fourteen points for each chart: Sun to Pluto, Chiron, mean Lilith and the two nodes. Each has a tick at its exact longitude, its symbol, its whole degrees within the sign, and `℞` when retrograde. Symbols that would overlap are moved apart; a thin line joins each one to its tick.
- Aspect lines in the centre, coloured by aspect: conjunction pale grey, sextile green, quintile violet, square amber, trine blue, opposition red.
- A title and one line of dates. Names are escaped, and long names are cut short.

Which aspects get a line:

- `/v1/chart`: the aspects in `aspects` (within 8°).
- `/v1/transit` and `/v1/synastry`: the aspects between the two charts, within `orb`.
- The return, composite and progressed charts: that chart's own aspects within 8°. These are not in the JSON.
- A line is drawn only when the image shows both of its ends. Those are the fourteen points, and the Ascendant and Midheaven of the inner chart. Aspects to the Descendant or the IC, and aspects from the angles of the outer chart, are in the JSON and have no line.

The image is 800 by 840 units on a dark background and scales to any size. It is 8 to 13 KB. It has no script, style sheet or link in it, and it loads nothing from outside. The symbols are Unicode characters drawn with the viewer's own fonts (`Noto Sans Symbols 2`, `Apple Symbols`, `Segoe UI Symbol`, `DejaVu Sans`), so their shapes differ a little from one device to another. The same request always gives the same image.

On any other route, `"svg": true` or `Accept: image/svg+xml` returns `400`.

### POST /v1/chart

Mirrors `thoth chart`. A natal chart.

| Field | Required | Meaning |
|---|---|---|
| `date`, `time`, `timezone` | yes, or `utc` | Birth date, clock time and zone |
| `lat`, `lng` | yes | Birthplace |
| `name` | no | Default `Subject` |
| `city` | no | Label echoed in `location.city` |
| `full` | no | `true` adds `full`: every point and house unrounded with speed and declination, all aspects with `aspect_movement` (`Applying`, `Separating` or `Static`), and the settings used. Field names are Kerykeion's |
| `svg` | no | `true` adds `svg`, the chart as an image. See Chart images. The same field works on the six other routes listed there |

```sh
curl -X POST https://thoth-api.aklo.workers.dev/v1/chart -H 'Content-Type: application/json' \
  -d '{"date":"1990-06-15","time":"14:30","timezone":"America/New_York","lat":40.7128,"lng":-74.006,"name":"A"}'
```

```json
{"name":"A","datetime":{"year":1990,"month":6,"day":15,"hour":14,"minute":30},
 "location":{"lat":40.7128,"lng":-74.006,"city":null},
 "planets":{"sun":{"sign":"Gem","position":24.3882,"abs_position":84.3882,"house":"Ninth House","retrograde":false},"…":"…"},
 "houses":{"1":{"sign":"Lib","position":13.6954},"…":"…"},
 "aspects":[{"planet1":"Moon","planet2":"Venus","aspect":"sextile","orb":0.11},"…"],
 "elements":{"Fire":1,"Earth":2,"Air":2,"Water":2},"modes":{"Cardinal":3,"Fixed":1,"Mutable":3},
 "lunar_phase":{"name":"Last Quarter","emoji":"🌗"},
 "ascendant":{"sign":"Lib","position":13.6954},"midheaven":{"sign":"Can","position":15.9221}}
```

`planets` holds `sun` to `pluto`, `chiron`, `mean_lilith`, `true_north_lunar_node` and `true_south_lunar_node`. `aspects` lists conjunction, opposition, trine, sextile, square and quintile within 8°.

### POST /v1/transit

Mirrors `thoth transit`. The sky on a date against a natal chart, seen from the natal place.

| Field | Required | Meaning |
|---|---|---|
| `natal_date`, `natal_time`, `timezone` | yes, or `natal_utc` | Birth |
| `lat`, `lng` | yes | Birthplace |
| `transit_date` | no | Noon UTC on that date. Default now |
| `transit_time` | no | Default the current time. `transit_utc` gives an instant instead |
| `orb` | no | Degrees, default 3 |

```json
{"natal_date":"1990-06-15","natal_time":"14:30","timezone":"America/New_York","lat":40.7128,"lng":-74.006,"transit_date":"2026-03-10","transit_time":"09:30"}
```

returns

```json
{"natal":{"datetime":"1990-06-15","city":null},
 "transit":{"datetime":"2026-03-10",
  "planets":{"sun":{"sign":"Pis","position":19.9809,"abs_position":349.9809,"house":"Eleventh House","retrograde":false},"…":"…"},
  "lunar_phase":{"name":"Last Quarter","emoji":"🌗"}},
 "aspects":[{"transit_planet":"Mercury","natal_planet":"Neptune","aspect":"sextile","orb":0.07},"…"]}
```

Aspects are sorted by orb. Node, Lilith and angle names are shortened to `NN`, `SN`, `Lilith`, `ASC`, `DSC`, `MC`, `IC`.

### POST /v1/transit-scan

Mirrors `thoth transit-scan`. Transit aspects over a date range, read at noon UTC on each day or week.

| Field | Required | Meaning |
|---|---|---|
| `natal_date`, `natal_time`, `timezone`, `lat`, `lng` | yes | As for `/v1/transit` (`natal_utc` works here and on every route with natal fields) |
| `from`, `to` | yes | Range, at most 4000 steps |
| `orb` | no | Default 1 |
| `step` | no | `day` (default) or `week` |

```json
{"type":"Transit Scan","natal":{"date":"1990-06-15"},
 "scan_range":{"start":"2026-01-01","end":"2026-01-31","step":"day","orb":1},
 "hits":[{"date":"2026-01-01","transit_planet":"Sun","aspect":"square","natal_planet":"Mars","orb":0.054},"…"],
 "total_hits":207}
```

An aspect is listed on the first day it is within orb. In a long scan the same aspect can be listed again later, on a day it is still or again within orb, because the scan forgets what it has listed after every 100 or so aspects. The CLI does the same.

### POST /v1/solar-return

Mirrors `thoth solar-return`. The chart for the moment the Sun returns to its natal longitude, searched from 1 January of `year`.

| Field | Required | Meaning |
|---|---|---|
| `natal_date`, `natal_time`, `timezone`, `lat`, `lng` | yes | Birth |
| `year` | yes | Return year (`return_year` is accepted) |
| `return_lat`, `return_lng`, `return_timezone` | no | Where the return is spent. Default the birthplace |

```json
{"type":"Solar Return","natal_date":"1990-06-15","return_year":2026,
 "exact_datetime":"2026-06-15T07:23:25-04:00","location":{"city":null,"lat":40.7128,"lng":-74.006},
 "planets":{"sun":{"sign":"Gem","position":24.3882,"house":"Twelfth House","retrograde":false},"…":"…"},
 "houses":{"1":{"sign":"Can","position":19.3958},"…":"…"},
 "ascendant":{"sign":"Can","position":19.3958},"midheaven":{"sign":"Ari","position":0.6654},
 "lunar_phase":{"name":"New Moon","emoji":"🌑"}}
```

### POST /v1/lunar-return

Mirrors `thoth lunar-return`. The next time the Moon returns to its natal longitude after `from`.

| Field | Required | Meaning |
|---|---|---|
| `natal_date`, `natal_time`, `timezone`, `lat`, `lng` | yes | Birth |
| `from` | yes | Search from 00:00 UTC on this date |
| `return_lat`, `return_lng`, `return_timezone` | no | Default the birthplace |

```json
{"type":"Lunar Return","natal_date":"1990-06-15","natal_moon":{"sign":"Pis","position":18.9901},
 "search_from":"2026-03-01","exact_datetime":"2026-03-18T05:00:27-04:00",
 "location":{"city":null,"lat":40.7128,"lng":-74.006},
 "planets":{"sun":{"sign":"Pis","position":27.7721,"house":"Second House","retrograde":false},"…":"…"},
 "houses":{"1":{"sign":"Aqu","position":8.1721},"…":"…"},
 "ascendant":{"sign":"Aqu","position":8.1721},"midheaven":{"sign":"Sco","position":29.2588}}
```

### POST /v1/synastry

Mirrors `thoth synastry`. Aspects between two charts.

| Field | Required | Meaning |
|---|---|---|
| `date1`, `time1`, `timezone1`, `lat1`, `lng1` | yes (`utc1` replaces date, time and zone) | Person 1 |
| `date2`, `time2`, `timezone2`, `lat2`, `lng2` | yes (`utc2` likewise) | Person 2 |
| `name1`, `name2` | no | Default `Person 1`, `Person 2` |
| `orb` | no | Default 6 |

```json
{"type":"Synastry",
 "person1":{"name":"A","date":"1990-06-15","planets":{"sun":{"sign":"Gem","position":24.3882,"abs_position":84.3882,"house":"Ninth House","retrograde":false},"…":"…"}},
 "person2":{"name":"B","date":"1988-11-02","planets":{"…":"…"}},
 "aspects":[{"planet1":"Venus","planet2":"Mean_Lilith","aspect":"trine","orb":0.02},"…"],
 "aspect_count":90}
```

### POST /v1/composite

Mirrors `thoth composite`. The midpoint chart of two people. Same fields as `/v1/synastry`, without `orb`.

```json
{"type":"Composite","method":"midpoint",
 "person1":{"name":"A","date":"1990-06-15"},"person2":{"name":"B","date":"1988-11-02"},"name":"A + B",
 "planets":{"sun":{"sign":"Vir","position":2.2591,"abs_position":152.2591,"house":"Tenth House"},"…":"…"},
 "houses":{"1":{"sign":"Sco","position":3.32},"…":"…"},
 "ascendant":{"sign":"Sco","position":3.32},"midheaven":{"sign":"Leo","position":15.0606}}
```

### POST /v1/score

Mirrors `thoth score`. A compatibility score by Ciro Discepolo's method, as Kerykeion implements it. Same fields as `/v1/synastry`, without `orb`. A person given without a zone is read as UTC, and without `lat`/`lng` as Greenwich, which is what the CLI does when no city is given.

```json
{"type":"Relationship Score",
 "person1":{"name":"A","date":"1990-06-15","sun":"Gem","moon":"Pis","ascendant":"Lib"},
 "person2":{"name":"B","date":"1988-11-02","sun":"Sco","moon":"Leo","ascendant":"Sco"},
 "score":{"value":12,"description":"Important","is_destiny_sign":false},
 "breakdown":[{"rule":"sun_moon_other","description":"Sun-Moon sextile","points":4,"details":"Sun-Moon sextile (orbit: 4.16°)"},"…"],
 "aspects":[{"planet1":"Sun","planet2":"Moon","aspect":"sextile","orb":4.16},"…"]}
```

Points come from aspects between the two charts: Sun to Sun conjunction, opposition or square 8 (11 within 2°); Sun to Moon conjunction the same; any other Sun to Sun or Sun to Moon aspect 4 (quintiles are never counted); Sun or Moon to the other's Ascendant 4; Venus to Mars 4. `is_destiny_sign` is true, and worth 5, when both Suns are in cardinal, both in fixed or both in mutable signs. `description` is `Minimal` below 5, `Medium` below 10, `Important` below 15, `Very Important` below 20, `Exceptional` below 30, then `Rare Exceptional`.

### POST /v1/progressions

Mirrors `thoth progressions`. Secondary progressions, a day for a year.

| Field | Required | Meaning |
|---|---|---|
| `natal_date`, `natal_time`, `timezone`, `lat`, `lng` | yes | Birth |
| `target_date` | yes | The date to progress to |

```json
{"type":"Secondary Progressions","method":"day-for-a-year","natal_date":"1990-06-15","target_date":"2026-03-10",
 "age_at_target":35.73,"progressed_date":"1990-07-21",
 "progressed_planets":{"sun":{"sign":"Can","position":28.4754,"abs_position":118.4754,"house":"Twelfth House","retrograde":false},"…":"…"},
 "natal_planets":{"…":"…"},
 "progressed_to_natal_aspects":[{"progressed":"Ascendant","natal":"Mean_Lilith","aspect":"square","orb":0.09},"…"],
 "progressed_ascendant":{"sign":"Leo","position":25.0732},"progressed_midheaven":{"sign":"Tau","position":18.2026}}
```

The progressed chart is cast for the birth clock time plus (whole days lived ÷ 365.25) days, on the birth zone's clock. Aspects are those within 2°.

### POST /v1/solar-arc

Mirrors `thoth solar-arc`. Every natal point moved by the progressed Sun's distance from the natal Sun. Same fields as `/v1/progressions`.

```json
{"type":"Solar Arc Directions","method":"Naibod (1°/year)","natal_date":"1990-06-15","target_date":"2026-03-10",
 "age_at_target":35.73,"solar_arc":34.0871,
 "directed_planets":{"sun":{"sign":"Can","position":28.4754,"abs_position":118.4754,"natal_sign":"Gem","natal_position":24.3882},"…":"…"},
 "directed_ascendant":{"sign":"Sco","position":17.7825,"abs_position":227.7825,"natal_sign":"Lib","natal_position":13.6954},
 "directed_midheaven":{"sign":"Leo","position":20.0092,"abs_position":140.0092,"natal_sign":"Can","natal_position":15.9221},
 "directed_to_natal_aspects":[{"directed":"Mars","natal":"Pluto","aspect":"opposition","orb":0.07},"…"]}
```

The `method` label is the CLI's and does not describe the calculation: the arc is not 1° a year (Naibod) but the distance the progressed Sun has moved from the natal Sun. At most the 20 tightest aspects are listed.

### POST /v1/horary

Mirrors `thoth horary`. A chart for the moment a question is asked.

| Field | Required | Meaning |
|---|---|---|
| `question` | yes | Up to 500 characters |
| `date`, `time` | no | Default now |
| `lat`, `lng`, `timezone` | no | With none of them the chart is cast for New York, as in the CLI. With `lat`/`lng`, give `timezone` (or `utc`) |

```json
{"type":"Horary Chart","question":"Will the work ship?","cast_time":{"datetime":"2026-03-10 14:45","city":null},
 "planetary_hour":"Mars","day_ruler":"Mars",
 "querent":{"house":1,"sign":"Leo","ruler":"Sun","ruler_position":{"sign":"Pis","position":20.1994,"house":"Ninth House","retrograde":false}},
 "moon":{"sign":"Sag","position":13.4454,"house":"Fifth House","void_of_course":false,"degrees_until_sign_change":16.55,
  "aspects":[{"planet":"Mercury","aspect":"square","orb":0.13,"applying":true},"…"]},
 "strictures":["Early Ascendant (< 3°) — Question may be premature or poorly formulated"],
 "houses":{"1":{"sign":"Leo","position":1.5272,"ruler":"Sun","topic":"Self, body, the querent"},"…":"…"},
 "planets":{"sun":{"sign":"Pis","position":20.1994,"house":"Ninth House","retrograde":false},"…":"…"},
 "ascendant":{"sign":"Leo","position":1.5272},"midheaven":{"sign":"Ari","position":17.0339}}
```

These three follow the CLI's simplified rules. The planetary hour is counted from the clock hour, not from sunrise. A Moon aspect is `applying` when the Moon is behind the planet in the zodiac by less than 180°. `void_of_course` is true when none of the Moon's listed aspects is applying.

### POST /v1/electional

Mirrors `thoth electional`. A day-by-day scan for choosing a date.

| Field | Required | Meaning |
|---|---|---|
| `start`, `end` | yes | `end` must be after `start`. At most 730 days |
| `step` | no | `day` (default), `week`, `hour` or `month` |
| `lat`, `lng`, `city`, `nation` | no | Only used for the `location` label |

```json
{"range":{"start":"2026-03-01","end":"2026-03-14","days":13,"step":"day","location":null},
 "dailyData":[{"date":"2026-03-01","moon":{"sign":"Leo","degree":9.1169,"phase":"Waxing Gibbous","phaseIcon":"🌔"},
   "planets":{"mercury":{"sign":"Pis","degree":21.9733,"retrograde":true},"…":"…"},
   "aspects":[{"planet1":"moon","planet2":"pluto","aspect":"opposition","symbol":"☍","orb":4.6},"…"],
   "vocMoon":true,"quality":"neutral"},"…"],
 "keyDates":[{"date":"2026-03-03","event":"Moon enters Vir","quality":"ingress"},"…"],
 "retrogradeWindows":{"mercury":{"start":"2026-03-01","sign":"Pis","end":"2026-03-14"},"…":"…"},
 "summary":{"excellentDays":["2026-03-05","…"],"goodDays":["2026-03-03","…"],"avoidDays":[],"vocMoonDays":["2026-03-01","…"]}}
```

Each entry of `dailyData` is the sky at one step, starting at 00:00 UTC on `start`. With `step: "hour"` there are 24 entries for each date.

`aspects` are those among the Moon and the planets from Mercury to Pluto, with orbs of 8° (conjunction, opposition), 6° (square, trine) and 4° (sextile). `vocMoon` is true when the Moon has no aspect closer than 3°. `quality` comes from a sum: each trine or sextile adds 1, each square takes 1, each opposition takes 0.5, a trine or sextile adds a further 1 if it involves Jupiter and 0.5 if it involves Venus, and Mercury retrograde takes 2. A sum of 4 or more is `excellent`, 2 or more `good`, 0 or more `neutral`, −2 or more `challenging`, below that `difficult` (listed under `avoidDays`). These are the CLI's rules.

### POST /v1/ephemeris

Mirrors `thoth ephemeris`. One body at one moment.

| Field | Required | Meaning |
|---|---|---|
| `body` | yes | `sun`, `moon`, `mercury`, `venus`, `mars`, `jupiter`, `saturn`, `uranus`, `neptune`, `pluto`, `chiron`, `mean_lilith` (`lilith`), `true_north_lunar_node` (`north_node`), `true_south_lunar_node` (`south_node`) |
| `date`, `time`, `timezone` | no | Default now, UTC. `utc` gives an instant instead |

```json
{"body":"saturn","datetime":"2026-03-10","sign":"Ari","position":2.8616,"abs_position":2.8616,"retrograde":false}
```

### POST /v1/ephemeris-range

Mirrors `thoth ephemeris-range`. One body at noon UTC on each step, with the steps where its sign or direction changed.

| Field | Required | Meaning |
|---|---|---|
| `body` | yes | As for `/v1/ephemeris` |
| `from`, `to` | yes | At most 5000 steps |
| `step` | no | `day`, `week` or `month` (30 days, the default) |

```json
{"body":"mercury","range":{"start":"2026-01-01","end":"2026-06-30","step":"week"},
 "positions":[{"date":"2026-01-01","sign":"Sag","position":29.4151,"abs_position":269.4151,"retrograde":false},"…"],
 "sign_changes":[{"date":"2026-01-08","from":"Sag","to":"Cap"},"…"],
 "retrograde_stations":[{"date":"2026-02-26","station":"retrograde","sign":"Pis","position":22.5615},
                        {"date":"2026-03-26","station":"direct","sign":"Pis","position":9.9628}]}
```

The dates under `sign_changes` and `retrograde_stations` are the first step after the change, not the moment of it.

### POST /v1/ephemeris-multi

Mirrors `thoth ephemeris-multi`. Several bodies from 00:00 UTC on `from`.

| Field | Required | Meaning |
|---|---|---|
| `from`, `to` | yes | At most 730 points, or 8760 with `step: "hour"` |
| `bodies` | no | Comma-separated string or array. Default `sun,moon,mercury,venus,mars,jupiter,saturn`. Also `ascendant`, `medium_coeli`, `descendant`, `imum_coeli` |
| `step` | no | `hour`, `day` (default), `week`, `month` (30 days) |
| `lat`, `lng` | no | Only used for the four angles. Default Greenwich |

```json
{"type":"Multi-Body Ephemeris","bodies":["sun","moon"],"range":{"start":"2026-03-01","end":"2026-03-10","step":"day"},
 "positions":[{"datetime":"2026-03-01T00:00:00+00:00",
   "sun":{"sign":"Pis","position":10.406,"abs_position":340.406,"retrograde":false},
   "moon":{"sign":"Leo","position":9.1169,"abs_position":129.1169,"retrograde":false}},"…"],
 "total_points":10}
```

### POST /v1/moon

Mirrors `thoth moon`, and `thoth moon --extended` with `"extended": true`.

| Field | Required | Meaning |
|---|---|---|
| `date`, `time`, `timezone` | no | Default now, UTC |
| `lat`, `lng` | no | Used by `extended` for sunrise and sunset. Default New York |
| `extended` | no | `true` for sunrise and sunset, phases and eclipses |

```json
{"datetime":"2026-03-10","moon":{"sign":"Sag","position":10.8474,"abs_position":250.8474},
 "phase":{"name":"Waning Gibbous","angle":260.87,"illumination":44.9,"illuminated_fraction":57.9}}
```

`angle` is how far the Moon is ahead of the Sun. Use `illuminated_fraction` for the lit share of the disc, in percent. `illumination` is kept for parity with the CLI, whose figure `|180 − angle| ÷ 180` runs backwards (it reads 100 at new moon). `phase.name` cuts the cycle into eight 45° slices starting at the new moon, so it can differ from `phase_name` in the extended response.

With `{"extended":true,"date":"2026-03-10","time":"09:30","timezone":"America/New_York","lat":40.7128,"lng":-74.006}`:

```json
{"type":"Moon Extended","datetime":"2026-03-10","location":{"lat":40.7128,"lng":-74.006,"timezone":"America/New_York"},
 "sun":{"sunrise":"07:15","sunset":"18:57","solar_noon":"13:06","day_length":"11:42",
  "next_solar_eclipse":{"date":"Wed, 12 Aug 2026 17:45:59 +0000","type":"Total Solar Eclipse"}},
 "moon":{"sign":"Sag","phase_name":"Last Quarter","major_phase":"Last Quarter","stage":"waning","illumination":"58%","age_days":21,
  "emoji":"🌗","moonrise":null,"moonset":null,
  "next_lunar_eclipse":{"date":"Fri, 28 Aug 2026 04:12:57 +0000","type":"Partial Lunar Eclipse"}},
 "upcoming_phases":{"new_moon":{"last":"Tue, 17 Feb 2026 12:01:09 +0000","next":"Thu, 19 Mar 2026 01:23:29 +0000","days_until_next":8},
  "first_quarter":{"…":"…"},"full_moon":{"…":"…"},"last_quarter":{"…":"…"}}}
```

Sunrise, sunset and solar noon are on the clock of `timezone`. Eclipses are the next anywhere on Earth, at the time of greatest eclipse. `age_days` is days since the last new moon. `moonrise` and `moonset` are always `null`, as in the CLI.

### POST /v1/tarot

Mirrors `thoth tarot`. Cards are drawn with the Web Crypto random source, without replacement.

| Field | Required | Meaning |
|---|---|---|
| `spread` | no | `single` (default), `3-card`, `celtic`, `horseshoe`, `relationship`, `decision`, `clarifier` |
| `question` | no | Up to 500 characters, echoed back |
| `reversals` | no | Default `true`. `false` draws every card upright |
| `count` | no | 1 to 78, for a spread of your own: give any `spread` name that is not in the list and `count` cards are drawn into positions `Card 1`, `Card 2`, … Ignored for a listed spread |

```json
{"spread":"single","cards":[{"number":71,"name":"Eight of Pentacles","arcana":"minor","suit":"pentacles","rank":"eight","element":"Earth",
  "domain":"material, work, body, resources","sephira":"Hod","theme":"movement, speed, change",
  "keywords_upright":["skill","craftsmanship","diligence","mastery"],"keywords_reversed":["perfectionism","lack of ambition"],
  "reversed":false,"position":1,"position_name":"The Card","glyph":"🃈"}],
 "spread_name":"Single Card","total_cards":1,"type":"Tarot Draw","timestamp":"2026-12-03T10:16:31.449Z",
 "entropy_source":"Web Crypto getRandomValues; unbiased sampling without replacement","question":null}
```

The engine reverses about one card in seven, where the CLI reverses half. `glyph` is the card's Unicode playing-card character.

### GET /v1/tarot/card

Mirrors `thoth tarot-card`. `?card=` takes a number from 0 to 77 or a name. Part of a name finds the first card that contains it. Example: `GET /v1/tarot/card?card=tower`.

```json
{"number":16,"name":"The Tower","arcana":"major","hebrew":"פ (Peh)","path":27,"planet":"Mars",
 "keywords_upright":["sudden change","upheaval","revelation","chaos","awakening"],
 "keywords_reversed":["fear of change","avoiding disaster","delaying inevitable"]}
```


Every card comes with `study`: `image` (each drawn symbol and its meaning), `meaning` and `other` (the drawn and the opposite orientation), `keywords`, and `correspondences`, a list of `{label, value, meaning}` rows (Number, Element or Astrology, Hebrew letter, Tree of Life, Thoth deck, and for the minor arcana Suit and Kabbalistic world). Trumps also carry `hebrew` and `tree` (`path`, `from`, `to`). Add `reversed=true` to read it reversed.

```bash
curl 'https://thoth-api.aklo.workers.dev/v1/tarot/card?card=chariot'
```

### GET /v1/tarot/deck

Mirrors `thoth tarot-deck`. `?filter=` is optional: `major`, `minor`, `wands`, `cups`, `swords` or `pentacles`. Any other value returns all 78 cards, as in the CLI.

```json
{"type":"Tarot Deck","filter":"cups","count":14,"cards":[{"number":36,"name":"Ace of Cups","…":"…"},"…"]}
```

### GET /v1/tarot/spreads

Mirrors `thoth tarot-spreads`. No parameters.

```json
{"type":"Tarot Spreads","spreads":[{"id":"single","name":"Single Card","count":1,"positions":["The Card"],
  "description":"A single card for quick insight or daily guidance."},"…"]}
```

### POST /v1/gematria

Mirrors `thoth gematria`.

| Field | Required | Meaning |
|---|---|---|
| `text` | yes | Up to 200 characters |
| `system` | no | One of `hebrew-standard`, `hebrew-ordinal`, `hebrew-reduced`, `greek`, `english-ordinal`, `english-reduced`, `english-sumerian`, `english-reverse` |
| `compare` | no | A second text (`thoth gematria --compare`). The response becomes `{"text1":…,"text2":…,"shared_values":[…]}` |

```json
{"text":"Thoth","systems":[{"name":"Hebrew Standard","value":870,"key":"hebrew-standard"},"…"],"transliteration":"תעת","notable":[]}
```

### GET /v1/gematria/lookup

Mirrors `thoth gematria-lookup`. `?number=` is required. `?system=` (`hebrew`, `greek` or `english`) and `?limit=` are optional. Example: `GET /v1/gematria/lookup?number=93`.

```json
{"number":93,"matches":[{"word":"θελημα","transliteration":"Thelema","meaning":"Will","system":"greek"},
                        {"word":"αγαπη","transliteration":"Agape","meaning":"Love","system":"greek"}]}
```

### POST /v1/numerology

Mirrors `thoth numerology`. Give `name`, `date` (birth date) or both.

```json
{"name_analysis":{"name":"Ada Lovelace","letters":[{"letter":"A","value":1,"type":"vowel"},"…"],"expression":{"…":"…"},"soul_urge":{"…":"…"},"personality":{"…":"…"}},
 "life_path":{"date":"1815-12-10","month":{"value":12,"reduced":3},"day":{"value":10,"reduced":1},"year":{"value":1815,"reduced":6},
  "life_path":1,"steps":"Month: 12 → 3, Day: 10 → 1, Year: 1815 → 6 | 3 + 1 + 6 = 10 → 1"}}
```

### POST /v1/numerology/year

Mirrors `thoth numerology-year`. `date` (birth date) is required. `target_date` defaults to today.

```json
{"birth_date":"1990-06-15","target_date":"2026-03-10",
 "personal_year":{"value":4,"steps":"Birth Month (6) + Birth Day (15) + Year (2026) → 6 + 6 + 1 = 13 → 4"},
 "personal_month":{"value":7,"steps":"Personal Year (4) + Month (3) → 4 + 3 = 7"},
 "personal_day":{"value":8,"steps":"Personal Month (7) + Day (10) → 7 + 1 = 8"}}
```

### GET /v1/key

Mirrors `thoth key`, the symbol reference. The CLI prints it in colour. The API returns the same entries as data: `planets`, `points`, `signs`, `houses`, `aspects`, `elements`, `modalities`, `other`, `dignities`.

```json
{"title":"THOTH KEY — Complete Reference",
 "planets":[{"symbol":"☉","name":"Sun","meaning":"Identity, vitality, ego, life force","rules":["Leo"],"sephira":"Tiphareth","color":"#FFD700"},"…"],
 "…":"…"}
```

### GET /v1/version

Mirrors `thoth core-version`. The CLI reports the version of its Python calculation core. The API reports the engine it runs on.

```json
{"version":"0.1.0","engine":"thoth-engine","swiss_ephemeris":"2.10.03","data":"DE441","years":"1800-2399","chiron":true,"fallback_allowed":false}
```

## Differences from the CLI

Checked against thoth-cli 0.2.29 on 3 December 2026: 26 commands and 6,035 values; planets agree within 0.011°.

The API follows the CLI's rules and JSON shapes. It differs where the CLI depends on the network or on the machine it runs on, and in a few places where the CLI's output is wrong.

- The CLI calculates with a Python core (`packages/core`, Kerykeion on pyswisseph). That core has no planet data files, so Swiss Ephemeris falls back to its built-in Moshier approximation. The API reads DE441. In the engine's tests (see Develop) the two agree within 0.006° on every planet and point compared, and within 2 seconds on returns, on the next phases and on eclipses. The angles of a return chart follow its time, so those 2 seconds show as up to 0.013° on the ascendant.
- The API does not look places up by name (see the rules above). The CLI looks up a city, or the zone of bare coordinates, online (GeoNames).
- For dates before a zone adopted standard time, the API uses the zone's exact local mean time. The CLI rounds it to the minute: Ulm in 1879 is +0:53:28, which the CLI reads as +0:53.
- In the CLI's `moon --extended`, `last` under `upcoming_phases` is wrong when that phase last happened more than 15 days ago, because the search returns the opposite phase. `age_days` is counted from the last new moon and is wrong with it. The API returns the real last occurrence.
- `/v1/moon` adds `illuminated_fraction` next to the CLI's `illumination`.
- `/v1/lunar-return` adds `lat` and `lng` to `location`.
- `/v1/tarot` reverses one card in seven where the CLI reverses half, and each card carries a `glyph`.
- The true node's speed passes through zero twice a month. Near those moments `retrograde` for the nodes can differ from the CLI.
- `/v1/ephemeris-range` and `/v1/ephemeris-multi` return `400` for a body name they do not know. The CLI leaves the body out of the output.
- Chart images are drawn by the API itself. The CLI's images come from Kerykeion, so the two look different. The same seven commands have one.
- With `--svg` the CLI prints only `svg` and `type` in place of the chart data. The API returns the chart data and adds `svg`.
- `--svg-file` writes a file. The API returns `400` for `svg_file`; save the `svg` field or the image response yourself.
- The CLI refuses `--full` together with `--svg`. The API accepts both.

## Other routes

`/v1/natal` and `/v1/transits` are a simpler pair with their own shapes: full sign names, degrees and minutes, the five major aspects. Use `/v1/chart` and `/v1/transit` for the CLI's output.

| Route | Fields | Returns |
|---|---|---|
| `GET /v1/health` | none | `{"ok":true,"engine":"2.10.03"}` |
| `GET /v1/sky` | `?at=` ISO instant, default now | Ten planets with sign, position and retrograde |
| `POST /v1/horizon` | `at`, `latitude`, `longitude`, `altitude` (metres above sea level, optional) | Where each planet stands in the sky (degrees above the horizon, azimuth), and Placidus houses |
| `POST /v1/natal` | `utc`, `latitude`, `longitude` | A natal chart with full sign names and degrees and minutes |
| `POST /v1/transits` | `utc`, `latitude`, `longitude`, `at` | Transits to that chart, with `applying` |
| `GET /v1/thoth` | `?card=` card name | The card's title, Hebrew letter and sign or planet in Crowley's Thoth tarot deck |

## Develop

From the repository root, with Node 22.6 or later and a C compiler (one engine test builds the Swiss Ephemeris C sources to check the WebAssembly against them):

```sh
cd packages/engine && npm test
cd packages/api && npx wrangler dev --ip 127.0.0.1 --port 8790
```

`npm test` includes the comparison with the Python core and with thoth-cli 0.2.27. The reference output is in `packages/engine/tests/fixtures/`, next to the scripts that regenerate it: `make-core-reference.py` (run with the Python core installed) and `make-cli-reference.mjs` (run against a built CLI).
