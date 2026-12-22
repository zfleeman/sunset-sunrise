import { PLACES } from "./places.js";
import { altitude, fromDay, minutesNowIn, sunDay, toDay, todayIn } from "./sun.js";

const $ = (id) => document.getElementById(id);
const HERE = "here"; // value of the "Where I am" choice in the place list
const ZIP = "zip"; // value of the choice added after someone types a zip code

let place = PLACES[0];
let day = todayIn(place.timeZone); // the picked day
let clock; // the picked time, in minutes after midnight
let playing = null;

// ---------- Data ----------

let cache = new Map();
function get(d) {
  if (!cache.has(d)) cache.set(d, sunDay(d, place));
  return cache.get(d);
}

// Show December through the end of the next December, so one winter solstice starts the chart and another ends it.
// Both ends are in December, so keep the same year while the picked day still fits in it. Otherwise dragging the slider
// to the end would swap in the next year under your finger, over and over.
let windowYear = null; // the year of the first December
function yearWindow() {
  if (day < toDay(windowYear, 12, 1) || day > toDay(windowYear + 1, 12, 31)) windowYear = null;
  if (windowYear === null) {
    const date = fromDay(day);
    windowYear = date.getUTCMonth() === 11 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  }
  const days = [];
  for (let d = toDay(windowYear, 12, 1); d <= toDay(windowYear + 1, 12, 31); d++) days.push(get(d));
  return days;
}

const best = (days, score) => days.reduce((a, b) => (score(b) > score(a) ? b : a));
const around = (d, distance) => Array.from({ length: distance * 2 + 1 }, (_, i) => get(d - distance + i));

// The shortest or longest day nearest to the picked day.
const nearestShortest = () => best(around(day, 183), (s) => -s.daylight);
const nearestLongest = () => best(around(day, 183), (s) => s.daylight);

// ---------- Words ----------

const format = (d, options) => fromDay(d).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
const longDate = (d) => format(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const shortDate = (d) => format(d, { month: "short", day: "numeric" });
const monthName = (d) => format(d, { month: "long", year: "numeric" });

function time(minutes) {
  if (minutes === null) return "none";
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  return `${hour % 12 || 12}:${String(m % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function duration(minutes) {
  const m = Math.round(minutes);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function change(minutes) {
  const seconds = Math.round(minutes * 60);
  const size = Math.abs(seconds);
  const words = size < 60 ? `${size} sec` : `${Math.floor(size / 60)} min ${size % 60} sec`;
  return `${seconds > 0 ? "+" : seconds < 0 ? "−" : ""}${words}`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const nearEquator = () => Math.abs(place.lat) < 15;

function drawWords() {
  const sun = get(day);
  const tomorrow = get(day + 1).daylight - sun.daylight;
  const yesterday = sun.daylight - get(day - 1).daylight;
  let headline = tomorrow > 0 ? "The days are getting longer!" : "The days are getting shorter";
  if (sun.daylight === 0) headline = "The sun does not come up today!";
  else if (sun.daylight === 1440) headline = "The sun does not set today!";
  else if (nearEquator()) headline = "Every day is almost the same length here";
  else if (yesterday < 0 && tomorrow >= 0) headline = "Shortest day! More sunshine is coming!";
  else if (yesterday > 0 && tomorrow <= 0) headline = "This is the longest day of the year!";
  $("headline").textContent = headline;
  $("subhead").textContent = `${longDate(day)} in ${place.name}`;

  const extra = sun.daylight - nearestShortest().daylight;
  const stats = [
    ["Sunrise", time(sun.sunrise)],
    ["Sunset", time(sun.sunset)],
    ["Daylight", duration(sun.daylight)],
    ["More than the shortest day", duration(extra)],
  ];
  $("stats").innerHTML = stats.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("");
  $("year-place").textContent = `${place.name}, `; // only shows on paper
  $("year-readout").textContent =
    `${shortDate(day)}: sunrise ${time(sun.sunrise)}, sunset ${time(sun.sunset)}, daylight ${duration(sun.daylight)}`;
}

// ---------- Charts ----------

// Charts are drawn at the real width of their box, so the text stays readable on every screen.
function drawSvg(id, height, label, body) {
  const width = Math.max(300, $(id).clientWidth);
  $(id).innerHTML =
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${body(width, height)}</svg>`;
}

const line = (points) => "M" + points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L");
const hourName = (h) => (h % 24 === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "AM" : "PM"}`);

function skyColor(degrees) {
  const stops = [[-14, [43, 52, 103]], [-3, [148, 116, 160]], [2, [255, 190, 130]], [14, [178, 220, 250]]];
  if (degrees <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    const [low, from] = stops[i - 1];
    const [high, to] = stops[i];
    if (degrees < high) return `rgb(${from.map((c, k) => Math.round(c + ((to[k] - c) * (degrees - low)) / (high - low)))})`;
  }
  return `rgb(${stops.at(-1)[1]})`;
}

function drawSky() {
  const sun = get(day);
  const height = altitude(place.lat, sun.declination, clock - sun.noon);
  $("clock").value = clock;
  $("clock-text").textContent =
    `${time(clock)}: the sun is ${Math.abs(Math.round(height))}° ${height >= 0 ? "above" : "below"} the horizon`;

  drawSvg("sky-chart", 380, "Path of the sun through the sky on the picked day", (w, h) => {
    const ground = h - 75;
    const x = (minutes) => (minutes / 1440) * w;
    const y = (degrees) => ground - (degrees / 90) * (ground - 25);
    const path = (s) =>
      line(Array.from({ length: 145 }, (_, i) => [x(i * 10), y(altitude(place.lat, s.declination, i * 10 - s.noon))]));
    const dark = height < -5;
    const ink = dark ? "on-dark" : "on-day";
    const stroke = dark ? "#fff" : "#1d2340";
    const degrees = [30, 60, 90]
      .map((d) => `<line x1="0" x2="${w}" y1="${y(d)}" y2="${y(d)}" stroke="${stroke}" opacity=".15"/>
        <text class="${ink}" x="8" y="${y(d) - 5}">${d}°${d === 90 ? " straight up" : ""}</text>`)
      .join("");
    const compare = nearEquator() ? "" : [[nearestLongest(), "longest day"], [nearestShortest(), "shortest day"]]
      .map(([s, name]) => {
        // Leave a label off when its line is hidden underground or is nearly the same as the picked day's line.
        const show = s.noonAltitude > 4 && Math.abs(s.noonAltitude - sun.noonAltitude) > 7;
        return `<path d="${path(s)}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="3 5" opacity=".6"/>
          ${show ? `<text class="${ink}" x="${x(s.noon)}" y="${y(s.noonAltitude) - 8}" text-anchor="middle">${name}</text>` : ""}`;
      })
      .join("");
    const events = sun.sunrise === null ? "" : [["sunrise", sun.sunrise], ["sunset", sun.sunset]]
      .map(([name, t]) => `<circle cx="${x(t % 1440)}" cy="${ground}" r="5" fill="#fff"/>
        <text class="on-dark" x="${x(t % 1440)}" y="${ground + 24}" text-anchor="middle">${name}</text>
        <text class="on-dark" x="${x(t % 1440)}" y="${ground + 43}" text-anchor="middle">${time(t)}</text>`)
      .join("");
    const hours = [6, 12, 18]
      .map((t) => `<text class="on-dark" x="${x(t * 60)}" y="${h - 9}" text-anchor="middle" opacity=".75">${hourName(t)}</text>`)
      .join("");
    return `<rect width="${w}" height="${h}" rx="10" fill="${skyColor(height)}"/>
      ${degrees}${compare}
      <path d="${path(sun)}" fill="none" stroke="#f47230" stroke-width="3"/>
      <circle cx="${x(clock)}" cy="${y(height)}" r="17" fill="#ffd968" stroke="#f47230" stroke-width="3"/>
      <path d="M0,${ground}H${w}V${h - 10}a10,10 0 0 1 -10,10H10a10,10 0 0 1 -10,-10Z" fill="#35543f" opacity=".93"/>
      ${events}${hours}`;
  });
}

const YEAR_LEFT = 74;

function drawYear() {
  const days = yearWindow();
  drawSvg("year-chart", 440, "Sunrise and sunset times for every day of the year", (w, h) => {
    const bottom = h - 30;
    const x = (d) => YEAR_LEFT + ((d - days[0].day) / (days.length - 1)) * (w - YEAR_LEFT);
    const y = (minutes) => bottom - (Math.min(1440, Math.max(0, minutes)) / 1440) * (bottom - 10);

    // Draw daylight as one shape per unbroken run of days, since the far north has days with no sunrise or sunset.
    const runs = [];
    for (const s of days) {
      if (s.daylight === 0) continue;
      const last = runs.at(-1);
      if (last && last.at(-1).day === s.day - 1) last.push(s);
      else runs.push([s]);
    }
    const daylight = runs
      .map((run) => {
        const tops = run.map((s) => [x(s.day), y(s.sunset ?? 1440)]);
        const bottoms = run.map((s) => [x(s.day), y(s.sunrise ?? 0)]).reverse();
        return `<path d="${line([...tops, ...bottoms])}Z" fill="#ffd968"/>`;
      })
      .join("");

    const hours = [0, 6, 12, 18, 24]
      .map((t) => `<text x="${YEAR_LEFT - 8}" y="${y(t * 60) + 5}" text-anchor="end">${hourName(t)}</text>
        <line x1="${YEAR_LEFT}" x2="${w}" y1="${y(t * 60)}" y2="${y(t * 60)}" stroke="#8d95b8" opacity=".35"/>`)
      .join("");
    const months = days
      .filter((s) => fromDay(s.day).getUTCDate() === 1)
      .map((s) => `<text x="${(x(s.day) + 3).toFixed(1)}" y="${h - 8}">${format(s.day, { month: w < 700 ? "narrow" : "short" })}</text>`)
      .join("");

    const middle = (x(days[0].day) + w) / 2;
    const first = days[Math.round(days.length / 2)];
    const names = first.sunset === null ? "" :
      `<text class="on-dark" x="${middle}" y="${Math.max(28, y(first.sunset) - 12)}" text-anchor="middle">Sunset</text>
       <text class="on-dark" x="${middle}" y="${y(first.sunrise) + 24}" text-anchor="middle">Sunrise</text>`;
    const clocks = days
      .filter((s) => s.offset !== get(s.day - 1).offset)
      .map((s) => `<text class="on-dark" x="${x(s.day)}" y="${bottom - 10}" text-anchor="middle">clocks ${s.offset > get(s.day - 1).offset ? "jump ahead" : "fall back"}</text>`)
      .join("");

    const s = get(day);
    const dots = s.sunrise === null ? "" : [s.sunrise, s.sunset]
      .map((t) => `<circle cx="${x(day)}" cy="${y(t)}" r="7" fill="#f47230" stroke="#fff" stroke-width="2"/>`)
      .join("");
    return `<rect x="${YEAR_LEFT}" y="10" width="${w - YEAR_LEFT}" height="${bottom - 10}" fill="#2b3467"/>
      ${daylight}${hours}${months}${names}${w > 600 ? clocks : ""}
      <line x1="${x(day)}" x2="${x(day)}" y1="10" y2="${bottom}" stroke="#f47230" stroke-width="2"/>${dots}`;
  });
}

function drawMonths() {
  const days = yearWindow();
  const bars = days
    .filter((s) => fromDay(s.day + 1).getUTCDate() === 1)
    .map((s) => {
      const lastMonth = s.day - fromDay(s.day).getUTCDate();
      return { day: s.day, gain: Math.round(s.daylight - get(lastMonth).daylight) };
    });
  const biggest = Math.max(20, ...bars.map((b) => Math.abs(b.gain)));

  drawSvg("month-chart", 300, "Minutes of daylight gained or lost each month", (w, h) => {
    const zero = (h - 24) / 2;
    const slot = w / bars.length;
    const scale = (zero - 28) / biggest;
    const size = Math.min(24, slot * 0.6);
    const small = slot < 40; // on phones, use one-letter months so labels fit
    return `${bars
      .map((b, i) => {
        const center = (i + 0.5) * slot;
        const tall = Math.max(1, Math.abs(b.gain) * scale);
        const up = b.gain >= 0;
        const r = Math.min(4, tall);
        const tip = up ? zero - tall : zero + tall;
        const toward = up ? r : -r;
        const shape = `M${center - size / 2},${zero}V${tip + toward}q0,${-toward} ${r},${-toward}h${size - 2 * r}q${r},0 ${r},${toward}V${zero}Z`;
        const picked = monthName(b.day) === monthName(day);
        return `<path d="${shape}" fill="${up ? "#f2a600" : "#4a5bb5"}"/>
          <text class="strong" x="${center}" y="${up ? tip - 8 : tip + 19}" text-anchor="middle">${b.gain === 0 ? "" : up ? "+" : "−"}${Math.abs(b.gain)}</text>
          <text class="${picked ? "strong" : ""}" x="${center}" y="${h - 6}" text-anchor="middle">${format(b.day, { month: small ? "narrow" : "short" })}</text>`;
      })
      .join("")}<line x1="0" x2="${w}" y1="${zero}" y2="${zero}" stroke="#8d95b8"/>`;
  });
}

// Side view of Earth with the sun far away on the left. The city rides around its line once a day.
function drawTilt() {
  const sun = get(day);
  const lean = Math.abs(sun.declination);
  const pole = sun.declination > 0 ? "north" : "south";
  const mine = place.lat >= 0 ? "north" : "south";
  const percent = Math.round((sun.daylight / 1440) * 100);
  const leaning =
    lean < 1.5 ? "On this day neither end leans toward the sun, so day and night are nearly equal everywhere."
    : nearEquator() ? `On this day the ${pole} end leans toward the sun, but near the middle of Earth that hardly matters.`
    : pole === mine ? "On this day our end leans toward the sun, so we get more daylight."
    : "On this day our end leans away from the sun, so we get less daylight.";
  $("tilt-text").textContent =
    `Earth is tilted, like a leaning spinning top. ${leaning} ${percent}% of this whole day is daytime.`;

  drawSvg("tilt-chart", 320, "Earth's tilt compared with the sun on the picked day", (w, h) => {
    const cx = Math.max(190, w / 2 + 20);
    const cy = h / 2;
    const r = 112;
    const a = (sun.declination * Math.PI) / 180;
    // Turn "along the axis" and "toward the sun" distances on Earth into a spot on the drawing.
    const spot = (up, side) => [cx - up * Math.sin(a) - side * Math.cos(a), cy - up * Math.cos(a) + side * Math.sin(a)];
    const lat = (place.lat * Math.PI) / 180;
    const up = r * Math.sin(lat);
    const half = r * Math.cos(lat);
    const [sunny, dark] = [spot(up, half), spot(up, -half)];
    // Where the city's line crosses from day into night (the middle of the drawing), kept inside the line.
    const cross = Math.max(-half, Math.min(half, (-up * Math.sin(a)) / Math.cos(a)));
    const edge = spot(up, cross);
    const seg = (from, to, color, width) =>
      `<line x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
    const rays = [-80, -40, 0, 40, 80]
      .map((dy) => `<path d="M${cx - r - 75},${cy + dy}h38m-7,-6l7,6l-7,6" fill="none" stroke="#f2a600" stroke-width="3" stroke-linecap="round"/>`)
      .join("");
    const north = spot(r + 30, 0);
    const [labelX, labelY] = [cx + (dark[0] - cx) * 1.08 + 4, cy + (dark[1] - cy) * 1.08 + 4];
    return `${rays}<text x="${cx - r - 75}" y="${cy - 100}">sunlight</text>
      ${seg(spot(r + 16, 0), spot(-r - 16, 0), "#565d7a", 3)}
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#9fd0f3"/>
      <path d="M${cx},${cy - r}a${r},${r} 0 0 1 0,${2 * r}Z" fill="#2b3467"/>
      ${seg(spot(0, r), spot(0, -r), "#8d95b8", 1)}
      ${sun.daylight > 0 ? seg(edge, sunny, "#f47230", 6) : ""}${sun.daylight < 1440 ? seg(edge, dark, "#b9c3f5", 6) : ""}
      <text x="${north[0]}" y="${north[1] + 5}" text-anchor="middle">N</text>
      <text class="strong" x="${labelX}" y="${labelY}">us</text>`;
  });
}

// ---------- Tables ----------

function drawCountdown() {
  const rows = [];
  for (let d = day + 1; d < day + 366 && rows.length < 5; d++) {
    const [before, now] = [get(d - 1), get(d)];
    if (before.sunset === null || now.sunset === null) continue;
    const [oldHour, newHour] = [before, now].map((s) => Math.floor(Math.round(s.sunset) / 60));
    if (oldHour === newHour) continue;
    const later = newHour > oldHour;
    const jump = now.offset !== before.offset ? " (clocks change)" : "";
    rows.push(`<tr><td>${time((later ? newHour : oldHour) * 60)} or ${later ? "later" : "earlier"}</td>
      <td>${shortDate(d)}${jump}</td><td>${plural(d - day, "day")}</td></tr>`);
  }
  $("countdown-text").textContent = rows.length
    ? "When will the sunset pass each hour? Count the days from the day you picked."
    : "Sunset stays inside the same hour all year here.";
  $("countdown-table").innerHTML = rows.length
    ? `<thead><tr><th>Sunset is at</th><th>First day</th><th>Wait</th></tr></thead><tbody>${rows.join("")}</tbody>`
    : "";
}

function drawMystery() {
  const shortest = nearestShortest();
  const nearby = around(shortest.day, 45);
  const hasMystery = !nearEquator() && nearby.every((s) => s.sunset !== null);
  $("mystery-cards").innerHTML = "";
  $("mystery-why").textContent = "";
  if (!hasMystery) {
    $("mystery-text").textContent = nearEquator()
      ? "Near the equator all days are about 12 hours long, so there is no real shortest day. Pick another place to see the mystery."
      : "This far north, the sun stays down for weeks in winter. There are many shortest days, with no daylight at all! Pick another place to see the mystery.";
    return;
  }
  const earliest = best(nearby, (s) => -s.sunset);
  const latest = best(nearby, (s) => s.sunrise);
  $("mystery-text").textContent = "You might guess that the shortest day has the earliest sunset and the latest sunrise. It doesn't! They are three different days:";
  $("mystery-cards").innerHTML = [
    ["Earliest sunset", earliest.day, time(earliest.sunset)],
    ["Shortest day", shortest.day, duration(shortest.daylight)],
    ["Latest sunrise", latest.day, time(latest.sunrise)],
  ].map(([name, d, value]) => `<li>${name}<strong>${shortDate(d)}</strong>${value}</li>`).join("");
  $("mystery-why").textContent =
    "Why? Our clocks say every day is exactly 24 hours. But from one noon sun to the next is a little more than 24 hours at this time of year, so sunrise and sunset both slide later on the clock.";
  if (place.lat < 0) $("mystery-why").textContent =
    "Why? Our clocks say every day is exactly 24 hours. But the time from one noon sun to the next is not always exactly 24 hours, so sunrise and sunset both slide on the clock.";
}

const firstOfMonth = () => day - fromDay(day).getUTCDate() + 1;

function drawMonthTable() {
  const start = firstOfMonth();
  const rows = [];
  for (let d = start; monthName(d) === monthName(start); d++) {
    const s = get(d);
    const left = s.sunrise === null ? 0 : (Math.max(0, s.sunrise) / 1440) * 100;
    const width = Math.min(100 - left, (s.daylight / 1440) * 100);
    rows.push(`<tr data-day="${d}" class="${d === day ? "picked" : ""}">
      <td><button class="day-button"><span class="weekday">${format(d, { weekday: "short" })}, </span>${shortDate(d)}</button></td>
      <td>${time(s.sunrise)}</td><td>${time(s.sunset)}</td><td>${duration(s.daylight)}</td>
      <td>${change(s.daylight - get(d - 1).daylight)}</td>
      <td class="bar"><div><i style="margin-left:${left}%;width:${width}%"></i></div></td></tr>`);
  }
  $("table-title").textContent = `The numbers for ${monthName(day)}, ${place.name}`;
  $("month-table").innerHTML = `<thead><tr><th>Day</th><th>Sunrise</th><th>Sunset</th><th>Daylight</th>
    <th>Change from day before</th><th>Midnight to midnight</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

function drawLog() {
  $("log-text").textContent =
    `${place.name}. Write down when you see the sun disappear. Is it the same as the math says? Never look straight at the sun.`;
  const rows = Array.from({ length: 28 }, (_, i) => get(day + i))
    .map((s) => `<tr><td>${format(s.day, { weekday: "short", month: "short", day: "numeric" })}</td><td>${time(s.sunset)}</td><td></td><td></td></tr>`);
  $("log-table").innerHTML =
    `<thead><tr><th>Day</th><th>The math says</th><th>I saw it at</th><th>Clouds, colors, and notes</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

// ---------- Putting it together ----------

function draw() {
  const days = yearWindow();
  $("day-slider").min = days[0].day;
  $("day-slider").max = days.at(-1).day;
  $("day-slider").value = day;
  $("day-slider").setAttribute("aria-valuetext", longDate(day));
  $("day-label").textContent = shortDate(day);
  $("date").value = fromDay(day).toISOString().slice(0, 10);
  drawWords();
  drawSky();
  drawYear();
  drawMonths();
  drawTilt();
  drawCountdown();
  drawMystery();
  drawMonthTable();
  drawLog();
}

function pickDay(d) {
  day = d;
  draw();
}

// Fast fingers can send many slider moves per screen refresh, so draw only once for each refresh.
let waiting = null;
function drawSoon(drawing) {
  cancelAnimationFrame(waiting);
  waiting = requestAnimationFrame(drawing);
}

function stop() {
  cancelAnimationFrame(playing);
  playing = null;
  $("play").textContent = "▶ Play";
}

function play() {
  const { min, max } = $("day-slider");
  const from = day >= Number(max) ? Number(min) : day;
  const began = performance.now();
  $("play").textContent = "❚❚ Pause";
  const step = (now) => {
    const next = Math.min(Number(max), from + Math.floor(Math.max(0, now - began) / 50)); // 20 days each second
    if (next !== day) pickDay(next);
    if (next >= Number(max)) stop();
    else playing = requestAnimationFrame(step);
  };
  playing = requestAnimationFrame(step);
}

// Start the clock at the real time if the sun is up, or at noon if it is dark, so there is a sun to look at.
function startClock() {
  const now = Math.round(minutesNowIn(place.timeZone)) % 1440;
  const sun = get(day);
  clock = altitude(place.lat, sun.declination, now - sun.noon) > 0 ? now : 720;
}

function usePlace(next) {
  $("welcome").hidden = true;
  place = next;
  cache = new Map();
  windowYear = null;
  day = todayIn(place.timeZone);
  startClock();
  draw();
}

function say(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
}

// Add the zip code's town to the place list, or replace the last one that was typed.
function chooseZipPlace(zipPlace) {
  const option = $("place").querySelector(`option[value=${ZIP}]`) ?? new Option("", ZIP);
  option.textContent = zipPlace.name;
  $("place").add(option);
  $("place").value = ZIP;
}

// The zip code list is split into ten files by first digit, so only a small one is downloaded.
async function useZip(zip) {
  let data;
  try {
    const response = await fetch(`zips/${zip[0]}.json`);
    if (!response.ok) throw new Error(response.status);
    data = await response.json();
  } catch {
    say("We could not load the zip code list. Check the internet and try again.");
    return;
  }
  if ($("zip").value !== zip) return; // the zip code or place changed while we were waiting
  const found = data.zips[zip];
  if (!found) {
    say(`We do not know the zip code ${zip}. Check the numbers, or try one nearby.`);
    return;
  }
  say("");
  const [name, lat, lon, zone] = found;
  const zipPlace = { name, lat, lon, timeZone: data.zones[zone] };
  localStorage.setItem("zipPlace", JSON.stringify(zipPlace));
  localStorage.setItem("place", ZIP);
  chooseZipPlace(zipPlace);
  usePlace(zipPlace);
}

// The location stays in this browser. It is never sent anywhere.
function useMyLocation() {
  say("Finding where you are…");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      say("");
      const here = {
        name: "my town",
        lat: Math.round(coords.latitude * 100) / 100,
        lon: Math.round(coords.longitude * 100) / 100,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
      localStorage.setItem("here", JSON.stringify(here));
      localStorage.setItem("place", HERE);
      usePlace(here);
    },
    () => {
      say("We could not find where you are, so pick a place from the list.");
      $("place").value = localStorage.getItem("place") ?? 0;
    },
  );
}

$("place").innerHTML = PLACES.map((p, i) => `<option value="${i}">${p.name}</option>`).join("");
// Browsers only share location on https pages.
if (window.isSecureContext && navigator.geolocation) $("place").add(new Option("Where I am", HERE));

const savedPlace = localStorage.getItem("place");
const savedHere = localStorage.getItem("here");
const savedZip = localStorage.getItem("zipPlace");
if (savedZip) chooseZipPlace(JSON.parse(savedZip));
$("place").value = 0;
if (savedPlace === HERE && savedHere && window.isSecureContext) {
  place = JSON.parse(savedHere);
  $("place").value = HERE;
} else if (savedPlace === ZIP && savedZip) {
  place = JSON.parse(savedZip);
  $("place").value = ZIP;
} else if (PLACES[savedPlace]) {
  place = PLACES[savedPlace];
  $("place").value = savedPlace;
}

$("place").addEventListener("change", (event) => {
  stop();
  $("zip").value = "";
  const choice = event.target.value;
  if (choice === HERE) return useMyLocation();
  say("");
  localStorage.setItem("place", choice);
  usePlace(choice === ZIP ? JSON.parse(localStorage.getItem("zipPlace")) : PLACES[choice]);
});
for (const id of ["zip", "welcome-zip"]) {
  $(id).addEventListener("input", (event) => {
    const zip = event.target.value.replace(/\D/g, "").slice(0, 5);
    event.target.value = zip;
    say("");
    if (zip.length < 5) return;
    $("zip").value = zip; // both boxes show the same zip code
    stop();
    useZip(zip);
  });
}
$("welcome").hidden = savedPlace !== null;
$("stay").addEventListener("click", () => {
  localStorage.setItem("place", 0);
  $("zip").value = "";
  say("");
  $("welcome").hidden = true;
});
$("date").addEventListener("change", (event) => {
  stop();
  const [y, m, d] = event.target.value.split("-").map(Number);
  // The math is good for the years around now, so ignore half-typed years like 0002.
  if (y >= 1900 && y <= 2100) pickDay(toDay(y, m, d));
});
$("day-slider").addEventListener("input", (event) => {
  stop();
  day = Number(event.target.value);
  drawSoon(draw);
});
$("today").addEventListener("click", () => {
  stop();
  windowYear = null;
  pickDay(todayIn(place.timeZone));
});
$("play").addEventListener("click", () => (playing ? stop() : play()));
$("clock").addEventListener("input", (event) => {
  clock = Number(event.target.value);
  drawSoon(draw);
});
$("year-chart").addEventListener("click", (event) => {
  stop();
  const box = $("year-chart").getBoundingClientRect();
  const { min, max } = $("day-slider");
  const share = (event.clientX - box.left - YEAR_LEFT) / (box.width - YEAR_LEFT);
  pickDay(Math.round(Number(min) + Math.min(1, Math.max(0, share)) * (max - min)));
});
$("month-table").addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-day]");
  if (!row) return;
  stop();
  pickDay(Number(row.dataset.day));
  document.querySelector("tr.picked .day-button").focus({ preventScroll: true });
});
$("prev-month").addEventListener("click", () => {
  stop();
  day = firstOfMonth() - 1;
  pickDay(firstOfMonth());
});
$("next-month").addEventListener("click", () => {
  stop();
  day = firstOfMonth() + 31;
  pickDay(firstOfMonth());
});

// Leave data-print set until the next tap or key press, because iPads can build the print preview late.
for (const kind of ["pointerdown", "keydown"]) {
  document.addEventListener(kind, () => delete document.body.dataset.print, true);
}
for (const button of document.querySelectorAll("button[data-print]")) {
  button.addEventListener("click", () => {
    stop();
    document.body.dataset.print = button.dataset.print;
    window.print();
  });
}

// iPhones send "resize" when the address bar slides away while scrolling. Only a new width needs new charts.
let drawnWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === drawnWidth) return;
  drawnWidth = window.innerWidth;
  draw();
});

startClock();
draw();
