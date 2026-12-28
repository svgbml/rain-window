'use strict';
// Trips at fixed times, such as every school day between 07:45 and 08:30. Shows the advice for the next time of each trip.
// Uses forecast(), change() and render() of app.js.
const LEADS = [15, 30, 60], DAYS = [1, 2, 3, 4, 5, 6, 0];
const advice = new Map(); // id of a fixed trip: { at, text }
const fixedTrips = () => recall('fixed', []);
const lead = () => recall('lead', 30);
const routeOf = (f) => (f.to ? `${f.from.name} – ${f.to.name}` : f.from.name);
const planOf = (f, next, answer) => Calc.plan(answer.places, next.first, Math.max(0, (next.end - next.first) / 60 / MIN), f.minutes);

async function loadFixed() {
  for (const f of fixedTrips()) {
    const next = Calc.nextTime(f, Date.now());
    let text;
    try {
      const plan = next && planOf(f, next, await forecast(f.from, f.to));
      if (!plan) text = () => t('fixedNone');
      else {
        const best = plan.options[plan.best];
        text = () => (plan.allDry ? t('fixedAny') : t('fixedBest', { time: clock(best.leave), word: t('word_' + Calc.level(best.mm)) }));
      }
    } catch { text = () => t('fixedFail'); }
    advice.set(f.id, text);
    renderFixed();
  }
}
function renderFixed() {
  const list = fixedTrips(), now = Date.now();
  $('fixed').hidden = !list.length || example;
  $('fixedList').replaceChildren(...list.map((f) => {
    const next = Calc.nextTime(f, now), when = !next || today(next.begin) ? '' : `${weekday(next.begin)}: `, says = advice.get(f.id)?.() ?? '…';
    const line = when + says;
    return el('li', {}, el('button', { type: 'button', onclick: () => openFixed(f) }, el('strong', {}, line[0].toUpperCase() + line.slice(1)),
      el('span', {}, `${routeOf(f)}, ${DAYS.filter((d) => f.days.includes(d)).map(dayName).join(' ')} ${f.start}–${f.end}`)),
    el('button', { type: 'button', ariaLabel: `${t('fixedEdit')}: ${routeOf(f)}`, onclick: () => openPlan(f) }, t('fixedEdit')));
  }));
  renderNotify(list);
  renderWidget();
}
const dayName = (d) => weekday(new Date(2023, 0, 1 + d).getTime(), 'short'); // 1 January 2023 was a Sunday
function openFixed(f) {
  const next = Calc.nextTime(f, Date.now());
  change({ from: f.from, to: f.to, mode: f.mode, early: f.start, first: next?.begin ?? null, hours: hoursOf(f) }, true);
  if (trip.minutes !== f.minutes) change({ minutes: f.minutes });
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
const toMinutes = (c) => c.split(':').reduce((h, m) => h * 60 + Number(m), 0);
const hoursOf = (f) => ((toMinutes(f.end) - toMinutes(f.start) + 1440) % 1440) / 60;

// ---------- making and changing one ----------
let editing = null;
function openPlan(f) {
  editing = f;
  $('planRoute').textContent = t('planRoute', { mode: t('mode_' + f.mode), from: f.from.name, to: f.to?.name ?? t('noTo'), n: f.minutes });
  $('planDays').replaceChildren(...DAYS.map((d) => el('label', { className: 'day' }, el('input', { type: 'checkbox', value: d, checked: f.days.includes(d) }), el('span', {}, dayName(d)))));
  $('planStart').value = f.start;
  $('planEnd').value = f.end;
  $('planNotify').replaceChildren(...['rain', 'always', 'off'].map((n) => el('option', { value: n, selected: n === f.notify }, t('notify_' + n))));
  $('planNotifyRow').hidden = !ANDROID;
  $('planDelete').hidden = !f.id;
  $('planError').textContent = '';
  $('plan').showModal();
}
$('keep').onclick = () => {
  const o = plan.options[Number($('chart').dataset.i)], from = clock24(trip.early ? period().first : o.leave);
  openPlan({ from: trip.from, to: trip.to, mode: trip.mode, minutes: trip.minutes, days: [new Date(o.leave).getDay()], start: from, end: clock24(o.leave + 60 * MIN), notify: 'rain' });
};
$('planForm').onsubmit = (e) => {
  e.preventDefault();
  const days = [...$('planDays').querySelectorAll('input:checked')].map((i) => Number(i.value)), f = { ...editing, days, start: $('planStart').value, end: $('planEnd').value, notify: $('planNotify').value };
  if (!days.length) { $('planError').textContent = t('planNoDay'); return; }
  if (!(hoursOf(f) > 0 && hoursOf(f) <= 12)) { $('planError').textContent = t('planShort'); return; }
  const list = fixedTrips();
  if (f.id) saveFixed(list.map((x) => (x.id === f.id ? f : x))); else saveFixed([...list, { ...f, id: `${Date.now()}` }]);
  if (f.notify !== 'off') askNotify();
};
$('planDelete').onclick = () => saveFixed(fixedTrips().filter((x) => x.id !== editing.id));
$('planCancel').onclick = () => $('plan').close();
function saveFixed(list) {
  remember('fixed', list);
  advice.clear();
  $('plan').close();
  renderFixed();
  loadFixed();
  scheduleAlerts();
}
