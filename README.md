# Sun Tracker

A small, kid-friendly web page that shows how sunrise, sunset, and daylight change through the year. It has charts, data tables, and printable pages.

## How it works

The page is plain HTML, CSS, and JavaScript, with no build step and no libraries. The browser calculates every number, so there is no database or outside service to keep running.

- `site/sun.js`: the sun math, from the NOAA solar calculator formulas.
- `site/places.js`: the list of places. The first one is the default.
- `site/app.js`: draws the charts and tables and handles the buttons.
- `test/usno.json`: sunrise and sunset times from the US Naval Observatory, used to check the math.
- `site/zips/`: towns, locations, and time zones for US zip codes, split by first digit. `uv run build_zips.py` rebuilds them from [GeoNames](https://www.geonames.org) data (CC BY 4.0).

"Where I am" in the place list asks the browser for its location. Browsers only allow that over HTTPS. The location is saved in that browser and is never sent anywhere. Typed zip codes are looked up in the files above, not in an outside service.

## Run it locally

```bash
python3 -m http.server 8000 -d site
```

Then open http://localhost:8000.

## Test and deploy

```bash
node --test
./deploy.sh
```

`deploy.sh` runs the tests, then copies `site/` to `/volume1/docker/sun.zfleeman.com` on the NAS. An nginx container serves that folder on port 8770. Its compose file is in the `containers` repo under `containers/sun.zfleeman.com`.
