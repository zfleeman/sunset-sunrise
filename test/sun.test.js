// Compares our math with US Naval Observatory times saved in usno.json. Run with: node --test
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { sunDay, toDay } from "../site/sun.js";
import { PLACES } from "../site/places.js";

const usno = JSON.parse(readFileSync(new URL("usno.json", import.meta.url)));
const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

for (const row of usno) {
  test(`${row.place} on ${row.date}`, () => {
    const place = PLACES.find((p) => p.name === row.place);
    const got = sunDay(toDay(...row.date.split("-").map(Number)), place);
    for (const event of ["sunrise", "sunset"]) {
      if (row[event] === null) {
        assert.equal(got[event], null);
        continue;
      }
      // USNO rows are in standard time, so take the hour back out when clocks are on daylight saving time.
      const dst = got.offset - row.utcOffset;
      assert.ok(dst === 0 || dst === 60, `odd clock offset ${got.offset}`);
      const ours = got[event] - dst;
      assert.ok(Math.abs(ours - toMinutes(row[event])) <= 1, `${event}: ours ${ours}, USNO ${row[event]}`);
    }
  });
}

test("the 2026 winter solstice is Denver's shortest day", () => {
  const daylight = (date) => sunDay(toDay(2026, 12, date), PLACES[0]).daylight;
  assert.ok(daylight(21) < daylight(20) && daylight(21) < daylight(22));
});

test("Denver's clock offset only changes twice in a year", () => {
  let changes = 0;
  for (let d = toDay(2027, 1, 1); d < toDay(2028, 1, 1); d++) {
    if (sunDay(d, PLACES[0]).offset !== sunDay(d - 1, PLACES[0]).offset) changes++;
  }
  assert.equal(changes, 2);
});

test("Denver's clocks jump ahead on March 14, 2027", () => {
  const offset = (date) => sunDay(toDay(2027, 3, date), PLACES[0]).offset;
  assert.equal(offset(14) - offset(13), 60);
});

test("zip codes have the right town and time zone", () => {
  const expected = {
    "80202": ["Denver, CO", "America/Denver"],
    "85001": ["Phoenix, AZ", "America/Phoenix"],
    "86515": ["Window Rock, AZ", "America/Denver"], // the Navajo Nation changes its clocks, unlike the rest of Arizona
    "10001": ["New York, NY", "America/New_York"],
    "00901": ["San Juan, PR", "America/Puerto_Rico"],
  };
  for (const [zip, [name, timeZone]] of Object.entries(expected)) {
    const data = JSON.parse(readFileSync(new URL(`../site/zips/${zip[0]}.json`, import.meta.url)));
    assert.equal(data.zips[zip][0], name);
    assert.equal(data.zones[data.zips[zip][3]], timeZone);
  }
});

test("every zip code gives a usable day", () => {
  for (let digit = 0; digit < 10; digit++) {
    const { zips, zones } = JSON.parse(readFileSync(new URL(`../site/zips/${digit}.json`, import.meta.url)));
    for (const [zip, [, lat, lon, zone]] of Object.entries(zips)) {
      const { noon, daylight } = sunDay(toDay(2027, 3, 20), { lat, lon, timeZone: zones[zone] });
      // Solar noon lands near clock noon only when the location and time zone agree. Western Alaska can be past 3 PM.
      assert.ok(noon > 660 && noon < 940 && daylight > 700 && daylight < 760, `${zip}: noon ${noon}, daylight ${daylight}`);
    }
  }
});
