'use strict';
// The calculation, without anything from the screen, so that test.js can run it.
// All times are in milliseconds since 1970. A "slot" is 15 minutes of rain at one place: { start, mm }.
const MIN = 60000, SLOT = 15 * MIN;
const Calc = {
  DRY: 0.05, // mm during the whole trip; less than this counts as dry
  SPEED: { bike: 16, walk: 5 }, // km/h, only used to suggest a duration
  km(a, b) {
    const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  },
  // Real roads are longer than a straight line; 1.25 is a rough factor.
  suggestMinutes: (a, b, mode) => Math.min(360, Math.max(5, Math.round(Calc.km(a, b) * 1.25 / Calc.SPEED[mode] * 12) * 5)),
  // Points about 2 km apart on the straight line, which is the size of a square in the weather model. At most 10.
  // Rounded to 2 decimals (about 1 km), so the weather service does not get an exact address.
  route(a, b) {
    const n = b ? Math.min(10, Math.max(2, Math.ceil(Calc.km(a, b) / 2) + 1)) : 1;
    return Array.from({ length: n }, (_, i) => {
      const f = n > 1 ? i / (n - 1) : 0, at = (k) => Math.round((a[k] + (b ? (b[k] - a[k]) * f : 0)) * 100) / 100;
      return { lat: at('lat'), lon: at('lon') };
    });
  },
  // Open-Meteo gives seconds, and each value is the sum of the time before it. Returns one list of slots per point.
  slots: (answer) => [answer].flat().map((p) => p.minutely_15.time.map((s, i) => ({ start: s * 1000 - SLOT, mm: p.minutely_15.precipitation[i] })).filter((s) => s.mm !== null)),
  chances: (answer) => [answer].flat()[0].hourly.time.map((s, i) => ({ start: s * 1000 - 60 * MIN, p: [answer].flat()[0].hourly.precipitation_probability[i] })).filter((c) => c.p !== null),
  // Expected mm that falls on you when you leave at `leave`; null if the forecast does not cover the trip.
  tripRain(places, leave, minutes) {
    let mm = 0;
    for (let m = 0; m < minutes; m++) {
      const place = places[Math.round((m + 0.5) / minutes * (places.length - 1))], at = leave + (m + 0.5) * MIN;
      const slot = place.length ? place[Math.floor((at - place[0].start) / SLOT)] : null;
      if (!slot || at < slot.start || at >= slot.start + SLOT) return null;
      mm += slot.mm / 15;
    }
    return mm;
  },
  // Highest chance of rain in the hours that the trip touches; null if unknown.
  tripChance(chances, leave, minutes) {
    const hit = chances.filter((c) => c.start < leave + minutes * MIN && c.start + 60 * MIN > leave).map((c) => c.p);
    return hit.length ? Math.max(...hit) : null;
  },
  step: (hours) => (hours <= 4 ? 5 : hours <= 6 ? 10 : 15), // minutes between two departures
  // Compares all departures from `first` during `hours`. Returns null if nothing is covered by the forecast.
  // A shower can come earlier or later than forecast, so a departure also counts half for the rain 15 minutes before and after it.
  // Among departures that are practically equal, the earliest wins.
  plan(places, first, hours, minutes) {
    const step = Calc.step(hours) * MIN, options = [];
    for (let leave = first; leave <= first + hours * 60 * MIN; leave += step) {
      const mm = Calc.tripRain(places, leave, minutes);
      if (mm === null) break;
      const near = (d) => Calc.tripRain(places, leave + d, minutes) ?? mm;
      options.push({ leave, mm, score: mm / 2 + near(-SLOT) / 4 + near(SLOT) / 4 });
    }
    if (!options.length) return null;
    const lowest = Math.min(...options.map((o) => o.score)), best = options.findIndex((o) => o.score <= lowest + Calc.DRY);
    let dryFrom = best, dryTo = best;
    const dry = (i) => options[i] && options[i].mm < Calc.DRY;
    if (dry(best)) { while (dry(dryFrom - 1)) dryFrom--; while (dry(dryTo + 1)) dryTo++; }
    return { options, best, dry: dry(best), dryFrom, dryTo, allDry: options.every((_, i) => dry(i)), complete: options.at(-1).leave + step > first + hours * 60 * MIN };
  },
  level: (mm) => (mm < Calc.DRY ? 'dry' : mm < 0.3 ? 'drops' : mm < 1 ? 'wet' : 'soaked'),
  // "17:30" becomes the next moment that the clock shows 17:30; empty means now, rounded up to 5 minutes.
  firstLeave(clock, now) {
    if (!clock) return Math.ceil(now / (5 * MIN)) * 5 * MIN;
    const d = new Date(now), [h, m] = clock.split(':').map(Number);
    d.setHours(h, m, 0, 0);
    if (d < now - MIN) d.setDate(d.getDate() + 1);
    return d.getTime();
  },
};
globalThis.Calc = Calc;
