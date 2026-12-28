'use strict';
// Only does something in the Android app, which offers RainAndroid to this page: notifications, updates and the colours of the bars.
const ANDROID = globalThis.RainAndroid ?? null;

// ---------- notifications for fixed trips ----------
function renderNotify(list) {
  const wanted = ANDROID && list.some((f) => f.notify !== 'off');
  $('leadRow').hidden = !wanted;
  $('lead').replaceChildren(...LEADS.map((n) => el('option', { value: n, selected: n === lead() }, t('leadOption', { n }))));
  const allowed = wanted && ANDROID.canNotify(), next = allowed ? Calc.alerts(list, recall('alerted', {}), lead(), Date.now()).next : 0;
  $('notifyAllow').hidden = !wanted || allowed;
  $('notifyState').textContent = wanted && !allowed ? t('notifyBlocked') : next ? t('notifyNext', { time: `${today(next) ? '' : `${weekday(next)} `}${clock(next)}` }) : '';
}
$('lead').onchange = () => { remember('lead', Number($('lead').value)); scheduleAlerts(); render(); };
const askNotify = () => { if (ANDROID && !ANDROID.canNotify()) ANDROID.askNotify(); };
$('notifyAllow').onclick = askNotify;
globalThis.appPermission = () => { scheduleAlerts(); render(); };
// Sets the alarm for the next check. A trip that is due now is checked within seconds.
function scheduleAlerts() {
  if (!ANDROID) return;
  const { due, next } = Calc.alerts(fixedTrips(), recall('alerted', {}), lead(), Date.now());
  ANDROID.schedule(String(due.length ? Date.now() + 1000 : next));
}
function alertFor(f, plan) {
  const best = plan.options[plan.best], route = routeOf(f);
  if (plan.allDry) return [t('alertDry'), t('alertRange', { route, a: clock(plan.options[0].leave), b: clock(plan.options.at(-1).leave) })];
  return [t('at', { time: clock(best.leave) }), t('alertText', { route, level: t('level_' + Calc.level(best.mm)), mm: mm(best.mm) })];
}
// Runs without a screen. If a forecast fails, the app tries again a few minutes later, as long as the trip has not passed.
async function checkAlerts() {
  const now = Date.now(), { due } = Calc.alerts(fixedTrips(), recall('alerted', {}), lead(), now);
  let failed = false;
  for (const { fixed, ...next } of due) {
    try {
      const plan = planOf(fixed, next, await forecast(fixed.from, fixed.to));
      if (!plan) throw new Error('no forecast');
      if (fixed.notify === 'always' || !plan.allDry) ANDROID.show(fixed.id, ...alertFor(fixed, plan));
      remember('alerted', { ...recall('alerted', {}), [fixed.id]: next.begin });
    } catch { failed = true; }
  }
  // A trip can also have become due during this check.
  const { due: left, next } = Calc.alerts(fixedTrips(), recall('alerted', {}), lead(), Date.now());
  const again = failed ? Date.now() + 5 * MIN : left.length ? Date.now() + 1000 : 0;
  ANDROID.schedule(String(again && next ? Math.min(again, next) : again || next));
  await updateWidget();
  ANDROID.done();
}

// ---------- updates ----------
// The release workflow puts android.json and the app on the branch "program". Android itself checks that the signature is the same.
let appNew = null, appState = null;
const [appCode, appVersion] = ANDROID ? ANDROID.version().split('|') : [];
function renderApp() {
  if (!ANDROID) return;
  const style = getComputedStyle(document.documentElement), dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = style.colorScheme === 'dark' || (style.colorScheme !== 'light' && dark);
  ANDROID.colors(...(isDark ? ['#26343e', '#10181e'] : ['#33444f', '#e6edf1']), isDark);
  $('updates').hidden = false;
  $('updateAuto').checked = recall('auto', true);
  $('updateCheck').disabled = appState === 'updateBusy';
  $('updatePage').href = `https://github.com/svgbml/${TOOL.id}/releases/latest`;
  const text = appState && t(appState, { v: appNew?.version, now: appVersion });
  $('updateState').textContent = text ?? '';
  $('update').hidden = !appNew || appNew.later;
  $('updateText').textContent = appNew ? text : '';
}
async function checkApp() {
  appState = 'updateBusy';
  renderApp();
  try {
    const r = await fetch(`https://raw.githubusercontent.com/svgbml/${TOOL.id}/program/android.json`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    const { version, code, sha256 } = await r.json();
    if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{64}$/.test(sha256) || !Number.isInteger(code)) throw new Error('android.json');
    appNew = code > Number(appCode) ? { version, sha256 } : null;
    appState = appNew ? 'appNew' : 'updateNone';
    remember('checked', Date.now());
  } catch { appState = 'updateFail'; }
  renderApp();
}
globalThis.appUpdate = (state) => { appState = state; renderApp(); }; // the app reports how the update goes
globalThis.appBack = () => { const open = document.querySelector('dialog[open]'); open?.close(); return !!open; }; // the back button closes a window first
// A tap on a notification opens its trip.
globalThis.appOpened = () => { const id = ANDROID.opened(), f = id && fixedTrips().find((x) => x.id === id); if (f) openFixed(f); };
function startApp() {
  if (!ANDROID) return;
  appOpened();
  $('updateCheck').onclick = checkApp;
  $('updateInstall').onclick = () => { if (appNew) ANDROID.update(appNew.version, appNew.sha256); };
  $('updateLater').onclick = () => { appNew.later = true; renderApp(); };
  $('theme').addEventListener('change', renderApp);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderApp);
  renderApp();
  if (recall('auto', true) && Date.now() - recall('checked', 0) > 864e5) checkApp();
  scheduleAlerts();
}
