// node flow-app.js    (needs Playwright, which is not part of the tool)
// Runs the page as it runs inside the Android app, with an invented weather service and a stand-in for the Android side:
// saving a fixed trip, the alarm, the notification from a check without a screen, and an update.
const { chromium } = require('playwright');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
const HOME = 'https://appassets.androidplatform.net/', MIN = 60000;
(async () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const browser = await chromium.launch(), context = await browser.newContext({ locale: 'nl-NL', timezoneId: 'Europe/Amsterdam', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), errors = [];
  let rain = true, down = false;
  await context.route(/./, (r) => {
    const u = new URL(r.request().url()), q = u.searchParams, cors = { 'access-control-allow-origin': '*' };
    if (u.href.startsWith(HOME)) return r.fulfill({ path: `${__dirname}/dist/${TOOL.file}` });
    if (u.host === 'raw.githubusercontent.com') return r.fulfill({ json: { version: '9.0.0', code: 90000, sha256: 'a'.repeat(64) }, headers: cors });
    if (down || u.host.includes('buienradar')) return r.abort();
    if (u.host.startsWith('geocoding')) return r.fulfill({ json: { results: [{ name: q.get('name'), latitude: q.get('name') === 'Aastad' ? 52 : 52.05, longitude: 5 }] }, headers: cors });
    const now = Math.floor(page.now / 9e5) * 900, n = q.get('latitude').split(',').length;
    if (q.has('hourly')) return r.fulfill({ json: { hourly: { time: [], precipitation_probability: [] } }, headers: cors });
    const point = { minutely_15: { time: Array.from({ length: 168 }, (_, i) => now + (i + 1) * 900), precipitation: Array.from({ length: 168 }, (_, i) => (rain && new Date((now + i * 900) * 1000).getUTCHours() < 7 ? 0.4 : 0)) } }; // rain until 8:00 in Amsterdam
    return r.fulfill({ json: n > 1 ? Array(n).fill(point) : point, headers: cors });
  });
  const page = { now: 0 };
  // Opens the page at a moment in time and returns it with the calls it makes to Android.
  const at = async (iso, path = '', allowed = true) => {
    page.now = Date.parse(iso);
    const p = await context.newPage(), calls = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.clock.install({ time: page.now });
    await p.exposeFunction('androidCall', (name, args) => calls.push([name, ...args]));
    await p.addInitScript((ok) => {
      const call = (name) => (...args) => { androidCall(name, args); };
      globalThis.RainAndroid = { version: () => '200|0.2.0', canNotify: () => ok, opened: () => globalThis.tapped ?? '', ...Object.fromEntries(['schedule', 'askNotify', 'colors', 'update', 'show', 'done'].map((n) => [n, call(n)])) };
    }, allowed);
    await p.goto(HOME + path);
    const last = (name) => calls.findLast((c) => c[0] === name);
    const until = async (test) => { for (let i = 0; i < 100 && !test(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(test(), `not reached: ${test}`); };
    return { p, calls, last, until };
  };

  // Sunday 6 January 2030, 20:00 in Amsterdam: make a fixed trip for Monday to Friday
  let a = await at('2030-01-06T19:00:00Z', '', false);
  for (const [which, name] of [['#from', 'Aastad'], ['#to', 'Beedorp']]) {
    await a.p.click(which);
    await a.p.fill('#query', name);
    await a.p.click('#find ~ #found button');
    await a.p.waitForSelector('#keep:visible');
  }
  await a.p.click('#keep');
  for (const d of [1, 2, 3, 4, 5]) await a.p.locator(`#planDays input[value="${d}"]`).check({ force: true });
  await a.p.locator('#planDays input[value="0"]').uncheck({ force: true });
  await a.p.fill('#planStart', '07:45');
  await a.p.fill('#planEnd', '07:30');
  await a.p.click('#planForm .act');
  assert.match(await a.p.innerText('#planError'), /laatste vertrektijd/);
  await a.p.fill('#planEnd', '08:30');
  await a.p.screenshot({ path: `${__dirname}/shots/app-plan.png` });
  await a.p.click('#planForm .act');
  await a.p.waitForFunction(() => /Maandag: vertrek om 08:10, droog/.test(document.getElementById('fixedList').innerText));
  assert.ok(a.last('askNotify'));
  assert.match(await a.p.innerText('#fixedList'), /ma di wo do vr 07:45–08:30/);
  assert.match(await a.p.innerText('#notifyState'), /niet toe/);
  assert.equal(Number(a.last('schedule')[1]), Date.parse('2030-01-07T06:15:00Z')); // 30 minutes before 07:45
  // the update is offered by itself
  await a.p.waitForSelector('#updateInstall:visible');
  await a.p.click('#updateInstall');
  await a.until(() => a.last('update')?.[1] === '9.0.0');
  await a.p.evaluate(() => appUpdate('appConfirm'));
  assert.match(await a.p.innerText('#updateText'), /Bevestig/);
  await a.p.click('#updateLater');
  // the trip opens in the chart, on the right day and only within its period
  await a.p.click('#fixedList button');
  await a.p.waitForFunction(() => document.getElementById('headline').textContent === 'Vertrek om 08:10');
  assert.equal(await a.p.locator('.opt').count(), 10);
  assert.match(await a.p.locator('#early').innerText(), /maandag vanaf/);
  assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide');
  await a.p.screenshot({ path: `${__dirname}/shots/app.png`, fullPage: true });
  // a tap on the notification opens the trip, also after another question
  await a.p.selectOption('#early', 'now');
  assert.notEqual(await a.p.innerText('#headline'), 'Vertrek om 08:10');
  await a.p.evaluate(() => { tapped = JSON.parse(localStorage['rain-window:fixed'])[0].id; appOpened(); });
  await a.p.waitForFunction(() => document.getElementById('headline').textContent === 'Vertrek om 08:10');
  await a.p.click('#help');
  assert.equal(await a.p.evaluate(() => appBack()), true);
  assert.equal(await a.p.evaluate(() => appBack()), false);
  await a.p.close();

  // Monday 07:15, app closed: no connection first, then the notification, and the alarm for Tuesday
  down = true;
  a = await at('2030-01-07T06:15:00Z', '?background');
  await a.until(() => a.last('done'));
  assert.ok(!a.last('show'));
  const retry = Number(a.last('schedule')[1]) - page.now;
  assert.ok(retry >= 5 * MIN && retry < 6 * MIN);
  await a.p.close();
  down = false;
  a = await at('2030-01-07T06:20:00Z', '?background');
  await a.until(() => a.last('done'));
  console.log(a.last('show').slice(2).join(' | '));
  assert.deepEqual(a.last('show').slice(2), ['Vertrek om 08:10', 'Aastad – Beedorp. Je komt droog over. Verwachte regen onderweg: 0 mm.']);
  assert.equal(Number(a.last('schedule')[1]), Date.parse('2030-01-08T06:15:00Z'));
  await a.p.close();
  // Tuesday stays dry: no notification, because only rain was asked for
  rain = false;
  a = await at('2030-01-08T06:15:00Z', '?background');
  await a.until(() => a.last('done'));
  assert.ok(!a.last('show'));
  assert.equal(Number(a.last('schedule')[1]), Date.parse('2030-01-09T06:15:00Z'));
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('No problems.');
})().catch((e) => { console.error(e); process.exit(1); });
