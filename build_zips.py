# /// script
# requires-python = ">=3.12"
# dependencies = ["timezonefinder"]
# ///
"""Build site/zips/0.json to 9.json, one file for each first digit, from the GeoNames postal code list.

Run with: uv run build_zips.py
"""

import csv
import io
import json
import urllib.request
import zipfile
from pathlib import Path

from timezonefinder import TimezoneFinder

URL = "https://download.geonames.org/export/zip/{}.zip"
COUNTRIES = ["US", "PR", "VI", "GU", "AS", "MP"]  # the territories use US zip codes too
OUT = Path(__file__).parent / "site" / "zips"


def read_rows(country: str) -> list[list[str]]:
    with urllib.request.urlopen(URL.format(country), timeout=60) as response:
        archive = zipfile.ZipFile(io.BytesIO(response.read()))
    text = archive.read(f"{country}.txt").decode("utf-8")
    return list(csv.reader(io.StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE))


def main() -> None:
    finder = TimezoneFinder()
    files = {str(digit): {"zones": [], "zips": {}} for digit in range(10)}
    for country in COUNTRIES:
        # Columns: country, zip, town, state, state code, county, county code, two more names, latitude, longitude
        for row in read_rows(country):
            code, town, state = row[1], row[2], row[4] if country == "US" else country
            if len(code) != 5 or not code.isdigit() or not row[9] or not row[10]:
                continue
            if state in ("", "AA", "AE", "AP"):  # military mail, which has no real place on the map
                continue
            lat, lon = float(row[9]), float(row[10])
            zone = finder.timezone_at(lat=lat, lng=lon)
            if not zone or zone.startswith("Etc/"):
                print("skipped, no time zone:", code, town)
                continue
            data = files[code[0]]
            if zone not in data["zones"]:
                data["zones"].append(zone)
            data["zips"].setdefault(code, [f"{town}, {state}", round(lat, 2), round(lon, 2), data["zones"].index(zone)])

    OUT.mkdir(exist_ok=True)
    for digit, data in files.items():
        data["zips"] = dict(sorted(data["zips"].items()))
        (OUT / f"{digit}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
        print(digit, len(data["zips"]), "zip codes")


if __name__ == "__main__":
    main()
