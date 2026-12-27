// node flow.js    (needs Playwright, which is not part of the tool)
// Plays the whole use in a real browser against an invented weather service: choose places, read the advice, pick another time, and what happens on errors.
// With --live it uses the real services instead, for two large cities.
const { chromium } = require('playwright');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
const live = process.argv.includes('--live');
(async () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 390, height: 844 } }), page = await context.newPage(), errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let mode = 'ok';
  const json = (r, body, status = 200) => r.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*' } });
  await context.route(/^https:\/\/raw\.githubusercontent\.com\//, (r) => r.abort());
  if (!live) await context.route(/buienradar\.nl/, (r) => { // rain for 30 minutes, then dry; the clock is that of the Netherlands
    if (mode === 'abroad') return r.abort();
    const start = Math.ceil(Date.now() / 3e5) * 3e5, clock = (ms) => new Date(ms).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
    return r.fulfill({ body: Array.from({ length: 24 }, (_, i) => `${i < 6 ? '120' : '000'}|${clock(start + i * 3e5)}`).join('\r\n'), headers: { 'access-control-allow-origin': '*' } });
  });
  if (!live) await context.route(/open-meteo\.com/, (r) => {
    const u = new URL(r.request().url()), q = u.searchParams;
    asked.push(u);
    if (u.host.startsWith('geocoding')) return json(r, q.get('name') === 'Nergens' ? {} : { results: [{ name: q.get('name'), latitude: q.get('name') === 'Aastad' ? 52.001 : 52.051, longitude: 5.004, country: 'Voorbeeldland' }] });
    if (mode === 'busy') return json(r, { error: true, reason: 'limit' }, 429);
    if (mode === 'abroad' && q.has('models')) return json(r, { error: true, reason: 'No data is available for this location' }, 400);
    const now = Math.floor(Date.now() / 9e5) * 900, n = q.get('latitude').split(',').length;
    if (q.has('hourly')) return json(r, { hourly: { time: [now + 3600], precipitation_probability: [55] } });
    const point = { minutely_15: { time: Array.from({ length: 168 }, (_, i) => now + (i + 1) * 900), precipitation: Array.from({ length: 168 }, (_, i) => (i < 4 ? 0.5 : 0)) } };
    return json(r, n > 1 ? Array(n).fill(point) : point);
  });
  await page.goto(`file://${__dirname}/dist/${TOOL.file}`);
  const place = async (which, name) => {
    await page.click(which);
    await page.fill('#query', name);
    await page.locator('#found button').first().click();
  };
  const ready = () => page.waitForFunction(() => document.getElementById('status').textContent.includes('fetched at') && !document.body.classList.contains('busy'));
  await place('#from', live ? 'Utrecht' : 'Aastad');
  await ready();
  await place('#to', live ? 'Amersfoort' : 'Beedorp');
  await ready();
  const text = (s) => page.locator(s).innerText();
  console.log([await text('#headline'), await text('#outcome'), await text('#detail'), await text('#status')].join('\n'));
  if (!live) {
    assert.equal(await page.locator('.opt').count(), 49);
    assert.match(await text('#headline'), /^Leave at/);
    assert.match(await text('#outcome'), /arrive dry/);
    assert.equal(await page.inputValue('#minutes'), '25');
    const route = asked.findLast((u) => u.searchParams.has('models')).searchParams;
    assert.equal(route.get('latitude'), '52,52.02,52.03,52.05'); // rounded, along the route
  }
  // choose another time with the keyboard, and go back
  await page.focus('#chart');
  await page.keyboard.press('Home');
  if (!live) assert.match(await text('#outcome'), /soaked|wet/);
  if (await page.isVisible('#back')) await page.click('#back');
  // the question is kept after a restart
  await page.reload();
  await ready();
  assert.match(await text('#from'), live ? /Utrecht/ : /Aastad/);
  if (!live) {
    mode = 'busy';
    await page.reload();
    await ready(); // the radar alone is enough for 2 hours
    assert.match(await text('#status'), /only see the rain radar/);
    assert.match(await text('#headline'), /^Leave at/);
    mode = 'abroad';
    await page.reload();
    await ready();
    assert.match(await text('#status'), /less precise/);
    await context.route(/open-meteo|buienradar/, (r) => r.abort());
    await page.reload();
    await page.waitForSelector('#retry:visible');
    assert.match(await text('#status'), /failed/);
    await context.unroute(/open-meteo|buienradar/);
    await page.click('#retry');
    await ready();
    await page.click('#to');
    await page.fill('#query', 'Nergens');
    await page.waitForFunction(() => /Nothing found/.test(document.getElementById('findState').textContent));
    await page.click('#stay');
    await ready();
    await page.selectOption('#early', 'at');
    assert.ok(await page.isVisible('#clock'));
    await page.selectOption('#hours', '12');
    assert.equal(await page.locator('.opt').count(), 49);
  }
  await page.screenshot({ path: `${__dirname}/shots/flow${live ? '-live' : ''}.png` });
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('No problems.');
})().catch((e) => { console.error(e); process.exit(1); });
