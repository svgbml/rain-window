'use strict';
// The calculation, without anything from the screen, so that test.js can run it.
// All times are in milliseconds since 1970. A "slot" is a piece of time with the rain that falls in it at one place: { start, mm }.
// Radar gives slots of 5 minutes, the weather model slots of 15; Calc.merge turns both into one list of 5 minutes.
const MIN = 60000, SLOT = 5 * MIN, QUARTER = 15 * MIN;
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
  slots: (answer) => [answer].flat().map((p) => p.minutely_15.time.map((s, i) => ({ start: s * 1000 - QUARTER, mm: p.minutely_15.precipitation[i] })).filter((s) => s.mm !== null)),
  chances: (answer) => [answer].flat()[0].hourly.time.map((s, i) => ({ start: s * 1000 - 60 * MIN, p: [answer].flat()[0].hourly.precipitation_probability[i] })).filter((c) => c.p !== null),
  // Buienradar covers the Netherlands and the area around it.
  inRadar: (p) => p.lat >= 50 && p.lat <= 54 && p.lon >= 1 && p.lon <= 9,
  // Lines such as "087|14:10": 000 is dry, otherwise 10^((value - 109) / 32) mm per hour, for the 5 minutes from that time.
  // The clock is that of the Netherlands. Only its minutes are used, so the time zone of the device does not matter.
  radar(text, now) {
    const lines = [...text.matchAll(/^(\d{1,3})\|\d{2}:(\d{2})\s*$/gm)];
    if (!lines.length) return [];
    const first = Math.round((now - lines[0][2] * MIN) / (60 * MIN)) * 60 * MIN + lines[0][2] * MIN;
    return lines.map(([, v], i) => ({ start: first + i * SLOT, mm: Number(v) ? 10 ** ((v - 109) / 32) / 12 : 0 }));
  },
  // The radar where it is available, the model for the rest. Without a model, the first radar value also counts for the 10 minutes before it.
  merge(model, radar) {
    const all = new Map(model.flatMap((q) => [0, 1, 2].map((i) => [q.start + i * SLOT, q.mm / 3])));
    if (!model.length && radar.length) for (const back of [2, 1]) all.set(radar[0].start - back * SLOT, radar[0].mm);
    for (const s of radar) all.set(s.start, s.mm);
    const list = [...all].sort((a, b) => a[0] - b[0]).map(([start, mm]) => ({ start, mm }));
    const gap = list.findIndex((s, i) => i && s.start !== list[i - 1].start + SLOT);
    return gap < 0 ? list : list.slice(0, gap);
  },
  // Expected mm that falls on you when you leave at `leave`; null if the forecast does not cover the trip.
  tripRain(places, leave, minutes) {
    let mm = 0;
    for (let m = 0; m < minutes; m++) {
      const place = places[Math.round((m + 0.5) / minutes * (places.length - 1))], at = leave + (m + 0.5) * MIN;
      const slot = place.length ? place[Math.floor((at - place[0].start) / SLOT)] : null;
      if (!slot || at < slot.start || at >= slot.start + SLOT) return null;
      mm += slot.mm / 5;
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
      options.push({ leave, mm, score: mm / 2 + near(-QUARTER) / 4 + near(QUARTER) / 4 });
    }
    if (!options.length) return null;
    const lowest = Math.min(...options.map((o) => o.score)), best = options.findIndex((o) => o.score <= lowest + Calc.DRY);
    const complete = options.at(-1).leave + step > first + hours * 60 * MIN;
    let dryFrom = best, dryTo = best;
    const dry = (i) => options[i] && options[i].mm < Calc.DRY;
    if (dry(best)) { while (dry(dryFrom - 1)) dryFrom--; while (dry(dryTo + 1)) dryTo++; }
    return { options, best, dry: dry(best), dryFrom, dryTo, allDry: complete && options.every((_, i) => dry(i)), complete };
  },
  // A fixed trip: { days: [1, 5], start: "07:45", end: "08:30" }, with 0 for Sunday. Returns the first period that has not ended yet:
  // begin and end as set, and first: the earliest departure that is still possible.
  nextTime(fixed, now) {
    const at = (day, clock) => { const d = new Date(now), [h, m] = clock.split(':').map(Number); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d; };
    for (let day = -1; day <= 7; day++) {
      const begin = at(day, fixed.start), end = at(fixed.end < fixed.start ? day + 1 : day, fixed.end).getTime();
      if (fixed.days.includes(begin.getDay()) && end > now) return { begin: begin.getTime(), end, first: Math.max(begin.getTime(), Calc.firstLeave('', now)) };
    }
    return null;
  },
  // Which fixed trips need a notification now, and when to look again (0: never). `done` holds the begin of the last period handled per trip.
  alerts(list, done, lead, now) {
    const due = [], later = [];
    for (const f of list) {
      if (f.notify === 'off') continue;
      let next = Calc.nextTime(f, now);
      if (next && done[f.id] === next.begin) next = Calc.nextTime(f, next.end);
      if (!next) continue;
      const when = next.begin - lead * MIN;
      if (when <= now) due.push({ fixed: f, ...next }); else later.push(when);
    }
    return { due, next: later.length ? Math.min(...later) : 0 };
  },
  // What the widget shows during the next 24 hours: [{ from, trip, begin, plan }]. Each frame counts until the next one starts.
  // `trips` holds fixed trips, or one trip without days: that one always starts now or at `early`. trip.at is its forecast, if known.
  // A new frame starts when the advice changes, or when the first departure has moved by 15 minutes.
  frames(trips, now) {
    const frames = [], state = (at) => {
      const list = trips.map((trip) => (trip.days ? { trip, ...Calc.nextTime(trip, at) } : { trip, begin: Calc.firstLeave(trip.early, at) })).filter((x) => x.begin);
      if (!list.length) return null;
      const { trip, begin, first = begin, end } = list.reduce((a, b) => (b.begin < a.begin ? b : a));
      return { from: at, trip, begin, first, plan: trip.at ? Calc.plan(trip.at.places, first, trip.days ? Math.max(0, (end - first) / 60 / MIN) : trip.hours, trip.minutes) : null };
    };
    const advice = ({ trip, begin, plan }) => [trip.id, trip.days && begin, plan && [plan.allDry, plan.options[plan.best].leave, Calc.level(plan.options[plan.best].mm)]].join();
    // A departure stays possible for one minute after its time.
    for (let at = now; at < now + 24 * 60 * MIN; at = Math.floor(at / SLOT) * SLOT + SLOT + MIN) {
      const next = state(at), last = frames.at(-1);
      if (next && (!last || advice(next) !== advice(last) || next.first - last.first >= QUARTER)) frames.push(next);
    }
    return frames;
  },
  // When the widget needs a new forecast. Rain changes quickly, so every half hour from 3 hours before a fixed trip and for a trip from now on;
  // otherwise every 3 hours. The forecast reaches about 42 hours ahead, so for a trip after that there is nothing to fetch yet.
  refreshAt({ trip, begin }, now) {
    const HOUR = 60 * MIN;
    if (!trip.days || begin - now <= 3 * HOUR) return now + 30 * MIN;
    return Math.max(now + 30 * MIN, Math.min(now + 3 * HOUR, begin - 3 * HOUR), begin - 40 * HOUR);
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
