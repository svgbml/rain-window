// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'calc', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- the rain window ----------

const T0 = Date.UTC(2030, 0, 1, 12), Q = 15 * 60000;
const quarters = (...mm) => mm.map((x, i) => ({ start: T0 + i * Q, mm: x }));
const place = (...mm) => Calc.merge(quarters(...mm), []);

test('answers of the weather service: a value belongs to the 15 minutes before its time', () => {
  const s = T0 / 1000, one = { minutely_15: { time: [s + 900, s + 1800, s + 2700], precipitation: [0.3, 0, null] } };
  assert.deepEqual(Calc.slots(one), [quarters(0.3, 0)]);
  assert.equal(Calc.slots([one, one]).length, 2);
  assert.deepEqual(Calc.chances({ hourly: { time: [s + 3600], precipitation_probability: [40] } }), [{ start: T0, p: 40 }]);
});

test('radar: values, times in any time zone, and lines that are not data', () => {
  const now = T0 + 5 * 60000, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9);
  const r = Calc.radar('000|13:10\r\n077|13:15\r\n109|13:20\r\n', now); // the Dutch clock, while T0 is 12:00 UTC
  assert.deepEqual(r.map((s) => (s.start - T0) / 60000), [10, 15, 20]);
  near(r[0].mm, 0); near(r[1].mm, 0.1 / 12); near(r[2].mm, 1 / 12);
  assert.equal(Calc.radar('000|00:00\n000|00:05', T0 - 2 * 60000)[0].start, T0); // just before the hour
  assert.equal(Calc.radar('055|12:55\n', T0 + 60000)[0].start, T0 - 5 * 60000); // just after the hour
  assert.deepEqual(Calc.radar('<html>error</html>', now), []);
});

test('radar goes before the model, and each works without the other', () => {
  const radar = [5, 10].map((m) => ({ start: T0 + m * 60000, mm: 0.5 }));
  assert.deepEqual(Calc.merge(quarters(0.3, 0), radar).map((s) => Math.round(s.mm * 10) / 10), [0.1, 0.5, 0.5, 0, 0, 0]);
  assert.equal(Calc.merge([], radar)[0].start, T0 - 5 * 60000);
  assert.deepEqual(Calc.merge([], []), []);
});

test('rain during a trip: parts of a quarter, and nothing outside the forecast', () => {
  const p = [place(0.3, 0.6, 0)], near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(Calc.tripRain(p, T0, 15), 0.3);
  near(Calc.tripRain(p, T0 + 5 * 60000, 20), 0.3 * 10 / 15 + 0.6 * 10 / 15);
  assert.equal(Calc.tripRain(p, T0 + 30 * 60000, 20), null);
  assert.equal(Calc.tripRain(p, T0 - 60000, 5), null);
  assert.equal(Calc.tripRain([[]], T0, 5), null);
});

test('rain on a route: the place moves along with the time', () => {
  // The shower is at the start in the first quarter and at the end in the second: you ride along with it, or behind it.
  const route = [place(1, 0, 0, 0), place(0, 1, 0, 0)];
  assert.ok(Calc.tripRain(route, T0, 30) > 1.9);
  assert.equal(Calc.tripRain(route, T0 + Q, 30), 0);
});

test('the plan picks the dry gap, keeps a margin and names the dry period', () => {
  const plan = Calc.plan([place(1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1)], T0, 2, 15);
  const at = (i) => (plan.options[i].leave - T0) / 60000;
  assert.ok(plan.dry && !plan.allDry && plan.complete);
  assert.deepEqual([at(plan.dryFrom), at(plan.dryTo)], [30, 90]);
  assert.equal(at(plan.best), 45); // 15 minutes after the shower
});

test('the plan: always dry, always rain, and a forecast that ends', () => {
  const dry = Calc.plan([place(...Array(12).fill(0))], T0, 2, 15);
  assert.ok(dry.allDry && dry.best === 0);
  const wet = Calc.plan([place(2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2)], T0, 2, 15);
  assert.ok(!wet.dry && wet.options[wet.best].mm <= 1.01);
  const short = Calc.plan([place(0, 0, 0)], T0, 2, 15);
  assert.ok(!short.complete && !short.allDry && short.options.length === 7);
  assert.equal(Calc.plan([place(0)], T0, 2, 60), null);
});

test('route: 2 km steps, at most 10 points, rounded', () => {
  const a = { lat: 52.12345, lon: 5.12345 };
  assert.deepEqual(Calc.route(a, null), [{ lat: 52.12, lon: 5.12 }]);
  assert.equal(Calc.route(a, { lat: 52.14, lon: 5.13 }).length, 2);
  assert.equal(Calc.route(a, { lat: 53, lon: 6 }).length, 10);
  assert.ok(Math.abs(Calc.km({ lat: 52, lon: 5 }, { lat: 53, lon: 5 }) - 111.2) < 0.1);
  assert.equal(Calc.suggestMinutes({ lat: 52, lon: 5 }, { lat: 52.09, lon: 5 }, 'bike'), 45);
});

test('earliest departure: rounded up to 5 minutes, or the next time the clock shows it', () => {
  const now = new Date(2030, 0, 1, 14, 2, 30).getTime();
  assert.equal(Calc.firstLeave('', now), new Date(2030, 0, 1, 14, 5).getTime());
  assert.equal(Calc.firstLeave('17:30', now), new Date(2030, 0, 1, 17, 30).getTime());
  assert.equal(Calc.firstLeave('08:00', now), new Date(2030, 0, 2, 8, 0).getTime());
});

test('fixed trips: the next period, a period that is running, and one past midnight', () => {
  const at = (d, h, m = 0) => new Date(2030, 0, d, h, m).getTime(), school = { days: [1, 3], start: '07:45', end: '08:30' }; // 7 January 2030 is a Monday
  assert.deepEqual(Calc.nextTime(school, at(5, 12)), { begin: at(7, 7, 45), end: at(7, 8, 30), first: at(7, 7, 45) });
  assert.equal(Calc.nextTime(school, at(7, 8, 2)).first, at(7, 8, 5));
  assert.equal(Calc.nextTime(school, at(7, 8, 30)).begin, at(9, 7, 45));
  assert.equal(Calc.nextTime({ days: [1], start: '23:30', end: '00:30' }, at(8, 0, 10)).begin, at(7, 23, 30));
  assert.equal(Calc.nextTime({ ...school, days: [] }, at(5, 12)), null);
  // The clock goes forward on 31 March 2030; the time on the clock stays the same.
  assert.equal(new Date(Calc.nextTime({ days: [1], start: '07:45', end: '08:30' }, new Date(2030, 2, 30, 12).getTime()).begin).getHours(), 7);
});

test('notifications: once per period, and the alarm for the next one', () => {
  const at = (d, h, m = 0) => new Date(2030, 0, d, h, m).getTime();
  const list = [{ id: 'a', days: [1, 3], start: '07:45', end: '08:30', notify: 'rain' }, { id: 'b', days: [1], start: '17:00', end: '18:00', notify: 'off' }];
  assert.deepEqual(Calc.alerts(list, {}, 30, at(7, 7)), { due: [], next: at(7, 7, 15) });
  const now = Calc.alerts(list, {}, 30, at(7, 7, 15));
  assert.deepEqual([now.due.length, now.due[0].begin, now.next], [1, at(7, 7, 45), 0]);
  assert.deepEqual(Calc.alerts(list, { a: at(7, 7, 45) }, 30, at(7, 7, 16)), { due: [], next: at(9, 7, 15) });
  assert.equal(Calc.alerts([list[1]], {}, 30, at(7, 7)).next, 0);
});

test('chance of rain: the highest of the hours that the trip touches', () => {
  const c = [10, 60, 30].map((p, i) => ({ start: T0 + i * 36e5, p }));
  assert.equal(Calc.tripChance(c, T0 + 50 * 60000, 20), 60);
  assert.equal(Calc.tripChance(c, T0, 60), 10);
  assert.equal(Calc.tripChance([], T0, 60), null);
});

test('the example has a dry gap later on', () => {
  const now = Date.now(), plan = Calc.plan(Calc.slots(Example.rain(now)).map((m) => Calc.merge(m, [])), Calc.firstLeave('', now), Example.trip.hours, Example.trip.minutes);
  assert.ok(plan.dry && plan.best > 0 && plan.complete);
});

const MIN = 60000, SLOT = 5 * MIN;
test('the widget moves along with the clock', () => {
  const now = new Date(2030, 0, 7, 7, 0).getTime(), at = (h, m, d = 7) => new Date(2030, 0, d, h, m).getTime();
  // Monday, rain until 8:00, then dry
  const places = [Array.from({ length: 40 * 12 }, (_, i) => ({ start: now + i * SLOT, mm: now + i * SLOT < at(8, 0) ? 0.3 : 0 }))];
  const trip = { id: 'a', days: [1, 2], start: '07:45', end: '08:30', minutes: 20, at: { places } }, back = { ...trip, id: 'b', start: '17:00', end: '18:00', at: undefined };
  const show = (list, from) => Calc.frames(list, from).map((f) => [f.trip.id, f.from, f.plan?.options[f.plan.best].leave]);
  const frames = show([back, trip], now);
  assert.deepEqual(frames[0], ['a', now, at(8, 15)]);
  assert.ok(frames.some(([id, from]) => id === 'b' && from >= at(8, 30) && from <= at(8, 31))); // the next trip takes over
  assert.deepEqual(frames.at(-1).slice(0, 1), ['a']); // Tuesday morning
  for (const [id, from, leave] of frames) if (id === 'a') assert.ok(leave >= from - MIN);
  // a trip from now on: the best time never lies in the past
  const free = show([{ minutes: 20, hours: 2, early: '', at: { places } }], now);
  assert.ok(free.length > 20 && free.every(([, from, leave]) => leave === undefined || leave >= from - MIN));
  assert.deepEqual(Calc.frames([], now), []);
});

test('the widget only asks for a new forecast when that is useful', () => {
  const now = Date.now(), H = 60 * MIN, wait = (hours) => (Calc.refreshAt({ trip: { days: [1] }, begin: now + hours * H }, now) - now) / H;
  assert.deepEqual([-0.2, 2, 3.2, 5, 20, 60].map(wait), [0.5, 0.5, 0.5, 2, 3, 20]);
  assert.equal(Calc.refreshAt({ trip: {}, begin: now + 9 * H }, now) - now, 0.5 * H);
});

test('the Android app belongs to this version', () => {
  const info = JSON.parse(read('android/release/android.json')), apk = fs.readFileSync(`${__dirname}/android/release/Rain-Window.apk`);
  assert.equal(info.version, TOOL.version);
  assert.equal(info.code, TOOL.version.split('.').reduce((n, x) => n * 100 + Number(x), 0));
  assert.equal(info.sha256, require('node:crypto').createHash('sha256').update(apk).digest('hex'));
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('fixed.js') + read('android.js') + read('widget.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('fixed.js') + read('android.js') + read('widget.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
