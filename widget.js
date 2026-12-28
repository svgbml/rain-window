'use strict';
// What the widget on the home screen of the Android app shows. Android draws it; this file supplies the content.
// The content is a list of frames with a start time, so the widget moves along with the clock without fetching anything.
const HOUR = 60 * MIN;
const line = (s) => s[0].toUpperCase() + s.slice(1);

// The fixed trips are leading. Without any, the widget shows the route that was used last, from now on.
async function widgetTrips(now, cached) {
  const list = fixedTrips(), last = recall('trip', {});
  if (!list.length) return last.from ? [{ ...empty, ...last, at: await widgetForecast(last, cached) }] : [];
  // Only the forecasts of trips that can come into view; the others are looked at later.
  const soon = Calc.frames(list, now).map((f) => f.trip);
  return Promise.all(list.map(async (f) => (soon.includes(f) ? { ...f, at: await widgetForecast(f, cached) } : f)));
}
async function widgetForecast(trip, cached) {
  const known = cached ? forecasts.get(JSON.stringify(Calc.route(trip.from, trip.to))) : await forecast(trip.from, trip.to);
  if (!known) throw new Error('no forecast');
  return known;
}
function widgetFrame({ from, trip, begin, plan }) {
  const other = (ms) => new Date(ms).toDateString() !== new Date(from).toDateString(), at = trip.at?.at;
  const day = begin && other(begin) ? `${weekday(begin)}, ` : '', stamp = at ? t('widgetStamp', { time: `${other(at) ? `${weekday(at, 'short')} ` : ''}${clock(at)}` }) : '';
  const base = { from, id: trip.id ?? '', route: line(`${day}${routeOf(trip)}`), stamp, bars: [], best: -1 };
  if (!plan) return { ...base, title: trip.start ? `${trip.start}–${trip.end}` : t('widgetOld'), sub: line(t('fixedNone')) };
  const { options, best, allDry } = plan, o = options[best];
  return { ...base, title: allDry ? t('widgetDry') : best === 0 && o.leave <= from + 5 * MIN ? t('now') : t('at', { time: clock(o.leave) }),
    sub: allDry ? t('widgetAny') : `${line(t('word_' + Calc.level(o.mm)))}${o.mm < Calc.DRY ? '' : `, ${mm(o.mm)} mm`}`,
    bars: options.map((x) => Math.round(x.mm * 1000) / 1000), best: allDry ? -1 : best, a: clock(options[0].leave), b: clock(options.at(-1).leave) };
}
// With `cached`, only forecasts that the open app already has are used, and nothing changes if one is missing.
async function updateWidget(cached) {
  if (!ANDROID?.hasWidget()) return;
  const now = Date.now(), text = { busy: t('widgetBusy'), failed: t('widgetFailed'), refresh: t('clear') };
  let trips;
  try { trips = await widgetTrips(now, cached); } catch { return; }
  const frames = Calc.frames(trips, now), shown = frames.map(widgetFrame);
  if (frames.length) shown.push({ from: now + 24 * HOUR, title: t('widgetOld'), sub: t('widgetTap'), route: t('app'), stamp: '', id: '', bars: [], best: -1 });
  else shown.push({ from: now, title: t('widgetNone'), sub: '', route: t('app'), stamp: '', id: '', bars: [], best: -1 });
  ANDROID.widget(JSON.stringify({ ...text, frames: shown }), String(frames.length ? Calc.refreshAt(frames[0], now) : 0));
}
let widgetTimer;
function renderWidget() { // called after every change of the screen
  if (!ANDROID || background) return;
  $('widgetAdd').hidden = !trip.from || example || ANDROID.hasWidget() || !ANDROID.canAddWidget();
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => updateWidget(true), 400);
}
$('widgetAdd').onclick = () => ANDROID.addWidget();
