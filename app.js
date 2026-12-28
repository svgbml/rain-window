'use strict';
// The screen. kit.js supplies $, el, t, num, recall, remember and start. Its Clear button (here "Refresh") loads the page again.
const HOURS = [2, 3, 4, 6, 12], REFRESH = 10 * MIN, API = 'https://api.open-meteo.com/v1/forecast', RADAR = 'https://gpsgadget.buienradar.nl/data/raintext', GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const background = location.search === '?background'; // the Android app checks the fixed trips without a screen
const empty = { from: null, to: null, mode: 'bike', minutes: 30, early: '', first: null, hours: 4 };
let trip = { ...empty, ...recall('trip', {}) };
let data = null;     // { places, chances, radar, model, coarse, at } of the current route
let example = false, busy = false, problem = null, picked = null, plan = null, target = 'from', request = 0;

const clock = (ms) => new Date(ms).toLocaleTimeString(lang === 'nl' ? 'nl-NL' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
const mm = (n) => num(n, n < 1 ? 2 : 1);
const save = () => { if (!example) remember('trip', trip); };

// ---------- weather ----------
async function ask(params) {
  const r = await fetch(`${API}?${new URLSearchParams(params)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw Object.assign(new Error(body?.reason ?? r.status), { status: r.status });
  return body;
}
async function askRadar(point) {
  if (!Calc.inRadar(point)) return [];
  try {
    const r = await fetch(`${RADAR}?${new URLSearchParams(point)}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    return r.ok ? Calc.radar(await r.text(), Date.now()) : [];
  } catch { return []; }
}
// ICON-D2 has real 15-minute values for the Netherlands and its neighbours. Elsewhere the service chooses a model.
async function askModel(at) {
  const rain = { ...at, minutely_15: 'precipitation', forecast_minutely_15: 168 };
  try {
    const near = await ask({ ...rain, models: 'icon_d2' }).then(Calc.slots).catch((e) => { if (e.status !== 400) throw e; return []; });
    if (near.length && near.every((p) => p.length)) return { model: near, coarse: false };
    return { model: Calc.slots(await ask(rain)), coarse: true };
  } catch (error) { return { model: null, coarse: false, error }; }
}
const forecasts = new Map(); // answers of the last minutes, per route
async function forecast(from, to, fresh) {
  const points = Calc.route(from, to), key = JSON.stringify(points), known = forecasts.get(key);
  if (!fresh && known && Date.now() - known.at < REFRESH) return known;
  const at = { latitude: points.map((p) => p.lat).join(), longitude: points.map((p) => p.lon).join(), timeformat: 'unixtime' };
  // The first two hours come from the rain radar, the rest from a weather model. One of the two is enough for an answer.
  const chance = ask({ latitude: points[0].lat, longitude: points[0].lon, timeformat: 'unixtime', hourly: 'precipitation_probability', forecast_hours: 43 }).then(Calc.chances).catch(() => []);
  const [radars, { model, coarse, error }, chances] = await Promise.all([Promise.all(points.map(askRadar)), askModel(at), chance]);
  const radar = radars.every((r) => r.length);
  if (!model && !radar) throw error;
  const answer = { places: points.map((_, i) => Calc.merge(model?.[i] ?? [], radars[i])), chances, radar, model: !!model, coarse, at: Date.now() };
  forecasts.set(key, answer);
  return answer;
}
async function load(fresh) {
  if (!trip.from || example) return;
  const mine = ++request;
  busy = true; problem = null;
  render();
  try {
    const answer = await forecast(trip.from, trip.to, fresh === true);
    if (mine !== request) return; // the route changed in the meantime
    data = answer;
  } catch (e) {
    if (mine !== request) return;
    problem = e.status === 429 ? 'loadBusy' : 'loadFail';
  }
  busy = false;
  render();
}

// ---------- the answer ----------
// The day of a fixed trip can be later than the next time the clock shows it. If the period has already begun, only the rest counts.
function period() {
  const now = Date.now(), end = trip.first + trip.hours * 60 * MIN;
  if (!trip.first || end <= now) return { first: Calc.firstLeave(trip.early, now), hours: trip.hours };
  const first = Math.max(trip.first, Calc.firstLeave('', now));
  return { first, hours: Math.max(0, (end - first) / 60 / MIN) };
}
const today = (ms) => new Date(ms).toDateString() === new Date().toDateString();
const weekday = (ms, weekday = 'long') => new Date(ms).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', { weekday });
function render() { // called at the start and after every change
  const { from, to, mode, minutes, early, hours } = trip, now = period(), { first } = now;
  $('mode').replaceChildren(...['bike', 'walk'].map((m) => el('option', { value: m, selected: m === mode }, t('mode_' + m))));
  $('hours').replaceChildren(...[...new Set([...HOURS, hours])].sort((a, b) => a - b).map((n) => el('option', { value: n, selected: n === hours }, HOURS.includes(n) ? t('hours', { n }) : t('span', { n: num(n * 60) }))));
  $('early').replaceChildren(el('option', { value: 'now', selected: !early }, t('early_now')), el('option', { value: 'at', selected: !!early }, early && !today(first) ? `${weekday(first)} ${t('early_at')}` : t('early_at')));
  $('from').textContent = from?.name ?? t('pickFrom');
  $('to').textContent = to?.name ?? t('noTo');
  $('swap').hidden = !from || !to;
  $('clock').hidden = !early;
  if (document.activeElement !== $('clock')) $('clock').value = early;
  if (document.activeElement !== $('minutes')) $('minutes').value = minutes;
  for (const [id, key] of [['mode', 'mode'], ['hours', 'hoursLabel'], ['early', 'earlyLabel'], ['clock', 'earlyClock'], ['minutes', 'minutesLabel'], ['swap', 'swap'], ['query', 'search'], ['chart', 'chart']]) $(id).ariaLabel = t(key);
  $('swap').title = t('swap');
  $('query').placeholder = t('search');

  plan = data && Calc.plan(data.places, first, now.hours, minutes);
  document.body.classList.toggle('busy', busy && !!plan);
  $('start').hidden = !!from;
  $('result').hidden = !plan;
  $('retry').hidden = !problem;
  $('exampleStop').hidden = !example;
  const notes = [];
  if (example) notes.push(t('exampleNote'));
  else if (busy && !data) notes.push(t('loading'));
  else if (problem) notes.push(t(problem), ...(data ? [t('stale', { time: clock(data.at) })] : []));
  if (data && !plan) notes.push(t('noCover'));
  if (plan && !plan.complete) notes.push(t('short', { time: clock(plan.options.at(-1).leave) }));
  if (data && !example && !problem) notes.push(t('fetched', { time: clock(data.at) }), t(!data.radar ? 'srcModel' : data.model ? 'srcBoth' : 'srcRadar'), ...(data.coarse ? [t('coarse')] : []));
  $('status').textContent = notes.join(' ');
  renderApp();
  $('keep').hidden = !plan || example;
  if (plan) renderPlan();
  renderFixed();
}
function renderPlan() {
  const { options } = plan, top = Math.max(0.5, ...options.map((o) => o.mm)) * 1.08;
  const unit = [0.25, 0.5, 1, 2, 5, 10, 20, 50].find((u) => top / u <= 4) ?? 100;
  $('grid').replaceChildren(...Array.from({ length: Math.floor(top / unit) }, (_, i) => {
    const line = el('span', {}, `${num((i + 1) * unit)} mm`);
    line.style.bottom = `${100 - (i + 1) * unit / top * 100}%`;
    return line;
  }));
  $('bars').replaceChildren(...options.map((o, i) => {
    const bar = el('i');
    bar.style.height = o.mm < 0.005 ? '0' : `max(2px,${o.mm / top * 100}%)`;
    return el('div', { className: i === plan.best ? 'opt best' : 'opt', title: t('option', { time: clock(o.leave), mm: mm(o.mm) }) }, bar);
  }));
  // Whole hours on the axis, or half hours when the period is short.
  const every = (trip.hours <= 1.5 ? 15 : trip.hours <= 3 ? 30 : trip.hours <= 6 ? 60 : 120) * MIN, span = options.length, shift = new Date(options[0].leave).getTimezoneOffset() * MIN;
  $('axis').replaceChildren(...options.flatMap((o, i) => {
    if (i && ((o.leave - shift) % every || i < span * 0.13 || i > span * 0.95)) return [];
    const label = el('span', {}, clock(o.leave));
    label.style.left = i ? `${(i + 0.5) / span * 100}%` : '0';
    return [label];
  }));
  $('rows').replaceChildren(...options.map((o) => el('tr', {}, el('th', { scope: 'row' }, clock(o.leave)), el('td', { className: 'n' }, mm(o.mm)), el('td', {}, t('word_' + Calc.level(o.mm))))));
  renderPick();
}
function renderPick() {
  const { options, best } = plan, found = picked === null ? -1 : options.findIndex((o) => o.leave === picked), i = found < 0 ? best : found, o = options[i];
  [...$('bars').children].forEach((b, k) => b.classList.toggle('on', k === i));
  const isBest = i === best, time = clock(o.leave);
  $('headline').textContent = !isBest ? t('atPicked', { time }) : plan.allDry ? t('any') : best === 0 && !trip.early ? t('now') : t('at', { time });
  $('outcome').textContent = t('level_' + Calc.level(o.mm));
  const chance = Calc.tripChance(data.chances, o.leave, trip.minutes);
  $('detail').textContent = [isBest && !plan.dry && t('noDry'), isBest && plan.dry && !plan.allDry && plan.dryTo > plan.dryFrom && t('window', { a: clock(options[plan.dryFrom].leave), b: clock(options[plan.dryTo].leave) }),
    t('rain', { mm: mm(o.mm), time: clock(o.leave + trip.minutes * MIN) }), i > 0 && !plan.allDry && t('compare', { mm: mm(options[0].mm) }), chance !== null && t('chance', { p: num(chance) })].filter(Boolean).join(' ');
  $('back').hidden = isBest;
  const c = $('chart');
  c.ariaValueMin = 0; c.ariaValueMax = options.length - 1; c.ariaValueNow = i;
  c.ariaValueText = `${t('option', { time, mm: mm(o.mm) })}${isBest ? `, ${t('bestMark')}` : ''}`;
  c.dataset.i = i;
}
const pick = (i) => { picked = plan.options[Math.max(0, Math.min(plan.options.length - 1, i))].leave; renderPick(); };
const pickAt = (e) => { const b = $('bars').getBoundingClientRect(); pick(Math.floor((e.clientX - b.left) / b.width * plan.options.length)); };
$('chart').onpointerdown = (e) => { if (e.button === 0) { pickAt(e); $('chart').setPointerCapture(e.pointerId); } };
$('chart').onpointermove = (e) => { if (e.buttons & 1) pickAt(e); };
$('chart').onkeydown = (e) => {
  const i = Number($('chart').dataset.i), to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i + 6, PageDown: i - 6, Home: 0, End: 1e9 }[e.key];
  if (to !== undefined) { e.preventDefault(); pick(to); }
};
$('back').onclick = () => { picked = null; renderPick(); $('chart').focus(); };

// ---------- the question ----------
function change(part, reload) {
  const route = 'from' in part || 'to' in part;
  trip = { ...trip, ...part };
  if ((route || 'mode' in part) && trip.from && trip.to) trip.minutes = Calc.suggestMinutes(trip.from, trip.to, trip.mode);
  if ('early' in part && !('first' in part)) trip.first = null;
  picked = null;
  save();
  if (reload && !example) { data = null; load(); } else render();
}
$('mode').onchange = () => change({ mode: $('mode').value });
$('hours').onchange = () => change({ hours: Number($('hours').value) });
$('minutes').onchange = () => { const n = Math.round(Number($('minutes').value)); if (n >= 1) change({ minutes: Math.min(360, n) }); $('minutes').value = trip.minutes; };
$('early').onchange = () => { change({ early: $('early').value === 'now' ? '' : clock24(Calc.firstLeave('', Date.now()) + 60 * MIN) }); if (trip.early) $('clock').focus(); };
$('clock').onchange = () => { if ($('clock').value) change({ early: $('clock').value }); };
$('swap').onclick = () => change({ from: trip.to, to: trip.from }, true);
const clock24 = (ms) => { const d = new Date(ms); return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'); };

// ---------- choosing a place ----------
const recents = () => recall('places', []);
const same = (a, b) => a.name === b.name && a.lat === b.lat && a.lon === b.lon;
function choose(place) {
  if (place) remember('places', [place, ...recents().filter((p) => !same(p, place) && p.name !== t('hereName'))].slice(0, 8));
  $('places').close();
  if (example) { example = false; trip = { ...empty, ...recall('trip', {}) }; }
  change({ [target]: place }, true);
}
function renderRecents() {
  const list = recents();
  $('recentTitle').hidden = !list.length;
  $('recent').replaceChildren(...list.map((p) => el('li', {}, el('button', { type: 'button', onclick: () => choose(p) }, p.name),
    el('button', { type: 'button', ariaLabel: t('forget', p), title: t('forget', p), onclick: () => { remember('places', recents().filter((q) => !same(p, q))); renderRecents(); } }, '×'))));
}
function openPlaces(which) {
  target = which;
  $('placesTitle').textContent = t(which === 'from' ? 'placeFrom' : 'placeTo');
  $('stay').hidden = which === 'from';
  $('query').value = '';
  $('findState').textContent = '';
  $('found').replaceChildren();
  renderRecents();
  $('places').showModal();
  $('query').focus();
}
$('from').onclick = () => openPlaces('from');
$('to').onclick = () => openPlaces('to');
$('stay').onclick = () => choose(null);
let timer, search = 0;
async function find() {
  clearTimeout(timer);
  const name = $('query').value.trim(), mine = ++search;
  if (name.length < 2) { $('found').replaceChildren(); $('findState').textContent = ''; return; }
  $('findState').textContent = t('searching');
  let list = null;
  try {
    const r = await fetch(`${GEO}?${new URLSearchParams({ name, count: 8, language: lang })}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    if (r.ok) list = (await r.json()).results ?? [];
  } catch { /* shown below */ }
  if (mine !== search) return;
  $('findState').textContent = list === null ? t('searchFail') : list.length ? '' : t('noPlace');
  $('found').replaceChildren(...(list ?? []).map((p) => el('li', {}, el('button', { type: 'button', onclick: () => choose({ name: p.name, lat: p.latitude, lon: p.longitude }) }, [p.name, p.admin1, p.country].filter(Boolean).join(', ')))));
}
$('query').oninput = () => { clearTimeout(timer); timer = setTimeout(find, 350); };
$('find').onsubmit = (e) => { e.preventDefault(); find(); };
$('here').onclick = () => {
  $('findState').textContent = t('hereBusy');
  const fail = () => { $('findState').textContent = t('hereFail'); };
  if (!navigator.geolocation) return fail();
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const round = (n) => Math.round(n * 100) / 100;
    if ($('places').open) choose({ name: t('hereName'), lat: round(coords.latitude), lon: round(coords.longitude) });
  }, fail, { timeout: 15000, maximumAge: 300000 });
};

// ---------- example, and keeping the forecast fresh ----------
$('example').onclick = () => {
  const now = Date.now();
  request++; busy = false; problem = null; picked = null;
  example = true; trip = { ...Example.trip };
  data = { places: Calc.slots(Example.rain(now)).map((m) => Calc.merge(m, [])), radar: false, model: true, chances: Calc.chances(Example.chance(now)), coarse: false, at: now };
  render();
};
$('exampleStop').onclick = () => { example = false; data = null; trip = { ...empty, ...recall('trip', {}) }; render(); load(); };
$('retry').onclick = () => load(true);
const tick = () => { if (document.hidden) return; if (data && !example && !busy && Date.now() - data.at > REFRESH) load(true); else if (!$('places').open) render(); };
setInterval(tick, MIN);
document.addEventListener('visibilitychange', tick);
if (background) { start(); checkAlerts(); } else { start(); load(); loadFixed(); startApp(); }
