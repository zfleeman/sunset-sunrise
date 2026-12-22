// Sun position math from the NOAA solar calculator (Meeus, "Astronomical Algorithms").
// Dates are "day numbers": whole days since 1970-01-01. Times are minutes after midnight.

const rad = Math.PI / 180;
const sin = (deg) => Math.sin(deg * rad);
const cos = (deg) => Math.cos(deg * rad);

// The sun's center is this far below the horizon when its top edge appears, because air bends light.
const HORIZON = -0.833;

export const toDay = (year, month, date) => Date.UTC(year, month - 1, date) / 86400000;
export const fromDay = (day) => new Date(day * 86400000);

// Declination (the latitude where the sun is overhead) and equation of time (sundial minus clock, in minutes).
export function sunPosition(day, utcMinutes) {
  const t = (day + utcMinutes / 1440 + 2440587.5 - 2451545) / 36525;
  const meanLong = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const anomaly = 357.52911 + t * (35999.05029 - t * 0.0001537);
  const ecc = 0.016708634 - t * (0.000042037 + t * 0.0000001267);
  const center =
    sin(anomaly) * (1.914602 - t * (0.004817 + t * 0.000014)) +
    sin(2 * anomaly) * (0.019993 - t * 0.000101) +
    sin(3 * anomaly) * 0.000289;
  const node = 125.04 - 1934.136 * t;
  const long = meanLong + center - 0.00569 - 0.00478 * sin(node);
  const tilt = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cos(node);
  const y = Math.tan((tilt / 2) * rad) ** 2;
  const eqTime =
    (4 / rad) *
    (y * sin(2 * meanLong) -
      2 * ecc * sin(anomaly) +
      4 * ecc * y * sin(anomaly) * cos(2 * meanLong) -
      0.5 * y * y * sin(4 * meanLong) -
      1.25 * ecc * ecc * sin(2 * anomaly));
  return { declination: Math.asin(sin(tilt) * sin(long)) / rad, eqTime };
}

const formatters = {};

// Minutes a time zone is ahead of UTC at a given moment (this is what handles daylight saving time).
function zoneOffset(moment, timeZone) {
  const ms = Math.floor(moment / 60000) * 60000; // the formatter drops seconds, so drop them here too
  formatters[timeZone] ??= new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  });
  const p = {};
  for (const { type, value } of formatters[timeZone].formatToParts(ms)) p[type] = Number(value);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms) / 60000);
}

// Everything about one day in one place. sunrise and sunset are null when the sun stays up or down all day.
export function sunDay(day, { lat, lon, timeZone }) {
  const noonAt = (guess) => 720 - 4 * lon - sunPosition(day, guess).eqTime;
  const noonUtc = noonAt(noonAt(720));
  const offset = zoneOffset(day * 86400000 + noonUtc * 60000, timeZone);
  const { declination } = sunPosition(day, noonUtc);

  // Repeat a few times, since the sun moves a little between noon and the sunrise or sunset we are looking for.
  const findEvent = (side) => {
    let time = noonUtc;
    for (let i = 0; i < 4; i++) {
      const { declination: d, eqTime } = sunPosition(day, time);
      const c = (sin(HORIZON) - sin(lat) * sin(d)) / (cos(lat) * cos(d));
      if (Math.abs(c) > 1) return null;
      time = 720 - 4 * lon - eqTime + (side * 4 * Math.acos(c)) / rad;
    }
    return time;
  };
  const rise = findEvent(-1);
  const set = findEvent(1);
  const polar = rise === null || set === null;
  const alwaysUp = altitude(lat, declination, 0) > HORIZON && polar;
  return {
    day,
    offset,
    declination,
    noon: noonUtc + offset,
    sunrise: polar ? null : rise + offset,
    sunset: polar ? null : set + offset,
    daylight: polar ? (alwaysUp ? 1440 : 0) : set - rise,
    noonAltitude: altitude(lat, declination, 0),
  };
}

// How many degrees the sun is above the horizon, some minutes before or after solar noon.
export function altitude(lat, declination, minutesFromNoon) {
  return Math.asin(sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(minutesFromNoon / 4)) / rad;
}

// Today's day number in a time zone.
export function todayIn(timeZone) {
  const now = Date.now();
  return Math.floor((now + zoneOffset(now, timeZone) * 60000) / 86400000);
}

export function minutesNowIn(timeZone) {
  const now = Date.now();
  return (((now / 60000 + zoneOffset(now, timeZone)) % 1440) + 1440) % 1440;
}
