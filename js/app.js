/* Gym Tracker — all data lives in this browser's localStorage. */
'use strict';

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => ymd(new Date());
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const weekdayOf = (s) => parseYmd(s).getDay();
const prettyDate = (s) => parseYmd(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const longDate = (s) => parseYmd(s).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? '' : +v);
const round1 = (n) => Math.round(n * 10) / 10;
const uid = () => Math.random().toString(36).slice(2, 9);
const e1rm = (w, r) => (w > 0 && r > 0 ? round1(r === 1 ? w : w * (1 + r / 30)) : 0);
const fmtNum = (n) => (n >= 1000 ? Math.round(n).toLocaleString() : String(round1(n)));
const fmtTime = (ts) => (ts ? `${pad(new Date(ts).getHours())}:${pad(new Date(ts).getMinutes())}` : '');
const fmtClock = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};
const setsTxt = (n) => `${n} set${n === 1 ? "" : "s"}`;
const minutesBetween = (a, b) => (a && b ? Math.max(0, Math.round((b - a) / 60000)) : 0);

/* ---------- state ---------- */
const KEY = 'gymtracker.v1';
const VERSION = 2;

function defaultState() {
  return {
    version: VERSION,
    settings: { restSeconds: 90, sound: true, vibrate: true, autoTimer: false },
    customExercises: {},
    presets: JSON.parse(JSON.stringify(DEFAULT_PRESETS)),
    schedule: { ...DEFAULT_SCHEDULE },
    // 'YYYY-MM-DD' -> { presetId, exercises:[{exId,target,sets:[{w,r,done,t}]}], cardio:[{id,type,min,km,steps,kcal,start,end}], notes, session:{start,end} }
    logs: {},
    bodyweight: {},     // 'YYYY-MM-DD' -> kg
    active: null,       // running workout: { date, idx }
    activeCardio: null, // running cardio:  { date, type, start }
  };
}

function migrate(s) {
  const d = defaultState();
  const out = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  if ((s.version || 1) < 2) out.settings.autoTimer = false; // rest timer is now started manually
  out.version = VERSION;
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrate(JSON.parse(raw)) : defaultState();
  } catch (e) {
    console.error(e);
    return defaultState();
  }
}

let S = load();
let saveFailed = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    saveFailed = false;
  } catch (e) {
    if (!saveFailed) toast('⚠️ Could not save — storage blocked or full. Export a backup!');
    saveFailed = true;
  }
}

const ui = {
  tab: 'home',
  date: todayStr(),
  moreTab: 'plan',
  editPreset: null,
  progressEx: null,
  progressRange: 90,
  exportFrom: addDays(todayStr(), -29),
  exportTo: todayStr(),
  modal: null,
};

/* ---------- exercise lookups ---------- */
const allExercises = () => ({ ...BUILTIN_EXERCISES, ...S.customExercises });
const ex = (id) => allExercises()[id] || { id, name: id, equipment: 'other', primary: [], secondary: [], unit: 'reps' };
const musclesText = (e) => e.primary.map((m) => MUSCLES[m]).join(', ');

function presetName(id) {
  if (!id) return 'Rest Day';
  return S.presets[id]?.name || 'Deleted preset';
}

function musclesFor(exIds) {
  const primary = new Set(), secondary = new Set();
  exIds.forEach((id) => {
    const e = ex(id);
    e.primary.forEach((m) => primary.add(m));
    e.secondary.forEach((m) => secondary.add(m));
  });
  return { primary: [...primary], secondary: [...secondary].filter((m) => !primary.has(m)) };
}

function presetOptions(selected) {
  return [`<option value="">Rest Day</option>`]
    .concat(Object.values(S.presets).map((p) => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}</option>`))
    .join('');
}

/* ---------- day logs ---------- */
function plannedPresetId(date) {
  const log = S.logs[date];
  if (log && 'presetId' in log) return log.presetId;
  const p = S.schedule[weekdayOf(date)];
  return p && S.presets[p] ? p : null;
}

function exercisesFromPreset(presetId) {
  const p = S.presets[presetId];
  if (!p) return [];
  return p.items.map((it) => ({
    exId: it.exId,
    target: { sets: it.sets, reps: it.reps },
    sets: Array.from({ length: it.sets }, () => ({ w: '', r: '', done: false })),
  }));
}

/* Stored log, or a virtual one built from the plan (saved only once edited). */
function getDay(date) {
  if (S.logs[date]) return S.logs[date];
  const presetId = plannedPresetId(date);
  return { presetId, exercises: exercisesFromPreset(presetId), cardio: [], notes: '', virtual: true };
}

function ensureDay(date) {
  if (!S.logs[date]) {
    const v = getDay(date);
    delete v.virtual;
    S.logs[date] = v;
  }
  S.logs[date].cardio = S.logs[date].cardio || [];
  return S.logs[date];
}

const setHasData = (s) => num(s.w) !== '' || num(s.r) !== '';
const setCounts = (s) => s.done || (num(s.r) !== '' && +s.r > 0);
const strengthDone = (log) => !!log && (log.exercises.some((e) => e.sets.some(setCounts)) || !!log.session?.end);

function dayHasData(log) {
  if (!log) return false;
  return log.exercises.some((e) => e.sets.some(setHasData)) || (log.cardio || []).length > 0 || !!log.notes || !!log.session;
}

/* Most recent earlier session that included this exercise. */
function lastSession(exId, beforeDate) {
  const dates = Object.keys(S.logs).filter((d) => d < beforeDate).sort().reverse();
  for (const d of dates) {
    const e = S.logs[d].exercises.find((x) => x.exId === exId && x.sets.some(setCounts));
    if (e) return { date: d, sets: e.sets.filter(setCounts) };
  }
  return null;
}

function workoutMinutes(log) {
  const s = log?.session;
  if (!s?.start) return 0;
  return minutesBetween(s.start, s.end || Date.now());
}

function daySummary(log) {
  let sets = 0, reps = 0, volume = 0, exercises = 0;
  log.exercises.forEach((e) => {
    const done = e.sets.filter(setCounts);
    if (done.length) exercises++;
    done.forEach((s) => {
      sets++;
      reps += +s.r || 0;
      if (ex(e.exId).unit !== 'sec') volume += (+s.w || 0) * (+s.r || 0);
    });
  });
  const cardio = log.cardio || [];
  const cardioMin = round1(cardio.reduce((a, c) => a + (+c.min || 0), 0));
  const wMin = log.session?.end ? workoutMinutes(log) : 0;
  return {
    exercises, sets, reps, volume: round1(volume),
    workoutMin: wMin,
    start: log.session?.start || null,
    end: log.session?.end || null,
    cardioCount: cardio.length,
    cardioTypes: [...new Set(cardio.map((c) => c.type))].join(', '),
    cardioMin,
    cardioKm: round1(cardio.reduce((a, c) => a + (+c.km || 0), 0)),
    steps: cardio.reduce((a, c) => a + (+c.steps || 0), 0),
    kcal: cardio.reduce((a, c) => a + (+c.kcal || 0), 0),
    activeMin: round1(wMin + cardioMin),
  };
}

/* ---------- toast / modal ---------- */
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.add('hidden'), 2600);
}

function openModal(ctx) { ui.modal = ctx; renderModal(); }
function closeModal() {
  ui.modal = null;
  $('#modal').classList.add('hidden');
  $('#modal').innerHTML = '';
}

/* ---------- rest timer (started manually) ---------- */
const timer = { end: 0, total: 0, iv: null };
let audioCtx;

function beep() {
  if (!S.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880;
      o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.25, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.2);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
    });
  } catch (e) { /* audio not available */ }
}

function startTimer(sec = S.settings.restSeconds) {
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch (e) {}
  timer.total = sec;
  timer.end = Date.now() + sec * 1000;
  clearInterval(timer.iv);
  timer.iv = setInterval(tickTimer, 250);
  tickTimer();
}
function stopTimer() {
  clearInterval(timer.iv);
  timer.iv = null;
  $('#timer').classList.add('hidden');
}
function adjustTimer(delta) {
  if (!timer.iv) return startTimer(Math.max(5, delta));
  timer.end += delta * 1000;
  timer.total = Math.max(1, timer.total + delta);
  tickTimer();
}
function tickTimer() {
  const left = Math.max(0, Math.round((timer.end - Date.now()) / 1000));
  const el = $('#timer');
  el.classList.remove('hidden');
  const pct = timer.total ? (left / timer.total) * 100 : 0;
  el.innerHTML = `
    <div class="timer-bar" style="width:${pct}%"></div>
    <span class="timer-label">Rest</span>
    <span class="timer-time">${Math.floor(left / 60)}:${pad(left % 60)}</span>
    <button data-action="timer-adj" data-v="-15">−15s</button>
    <button data-action="timer-adj" data-v="15">+15s</button>
    <button data-action="timer-stop" aria-label="Stop timer">✕</button>`;
  if (left <= 0) {
    clearInterval(timer.iv);
    timer.iv = null;
    beep();
    if (S.settings.vibrate && navigator.vibrate) navigator.vibrate([300, 150, 300]);
    el.innerHTML = `<span class="timer-label">Rest over — next set! 💪</span><button data-action="timer-stop">OK</button>`;
    el.classList.add('done');
    setTimeout(() => el.classList.remove('done'), 600);
  }
}

/* ---------- live clocks (workout session + cardio stopwatch) ---------- */
function updateClocks() {
  const now = Date.now();
  const w = S.active && S.logs[S.active.date]?.session;
  document.querySelectorAll('[data-clock="workout"]').forEach((el) => { el.textContent = w ? fmtClock(now - w.start) : '0:00'; });
  const c = S.activeCardio;
  document.querySelectorAll('[data-clock="cardio"]').forEach((el) => { el.textContent = c ? fmtClock(now - c.start) : '0:00'; });
}
setInterval(updateClocks, 1000);

function renderTopbar() {
  const parts = [];
  if (S.active) parts.push(`<button class="pill" data-action="goto-session">🏋️ <span data-clock="workout"></span></button>`);
  if (S.activeCardio) parts.push(`<button class="pill cardio" data-action="goto-cardio">🏃 <span data-clock="cardio"></span></button>`);
  $('#topbar-extra').innerHTML = parts.join('');
}

/* ---------- workout session ---------- */
function startWorkout(date) {
  if (S.active && S.active.date !== date) { toast('Finish the running workout first'); return; }
  const log = ensureDay(date);
  if (!log.exercises.length) { toast('Pick a workout or add exercises first'); ui.tab = 'workout'; ui.date = date; render(); return; }
  if (!log.session || !log.session.start) log.session = { start: Date.now(), end: null };
  else log.session.end = null; // continue an earlier session
  S.active = { date, idx: S.active?.idx || firstUnfinished(log) };
  ui.date = date;
  ui.tab = 'workout';
  save();
  render();
  window.scrollTo(0, 0);
}

function firstUnfinished(log) {
  const i = log.exercises.findIndex((e) => !e.sets.length || e.sets.some((s) => !s.done));
  return i < 0 ? 0 : i;
}

function finishWorkout(endTs) {
  if (!S.active) return;
  const date = S.active.date;
  const log = ensureDay(date);
  log.session.end = Math.max(log.session.start, endTs || Date.now());
  S.active = null;
  save();
  ui.tab = 'workout';
  ui.date = date;
  render();
  openModal({ type: 'summary', date });
}

function lastSetTime(log) {
  return Math.max(0, ...log.exercises.flatMap((e) => e.sets.map((s) => s.t || 0)));
}

function newPRs(date) {
  const log = S.logs[date];
  if (!log) return [];
  const out = [];
  log.exercises.forEach((e) => {
    const prev = prFor(e.exId, date);
    if (!prev) return;
    const best = e.sets.filter(setCounts).reduce((b, s) => {
      const sc = e1rm(+s.w || 0, +s.r || 0);
      return sc > b.e1rm ? { w: +s.w || 0, r: +s.r || 0, e1rm: sc } : b;
    }, { e1rm: 0 });
    if (best.e1rm > prev.e1rm) out.push({ name: ex(e.exId).name, ...best });
  });
  return out;
}

/* ---------- cardio stopwatch ---------- */
function startCardio(type) {
  if (S.activeCardio) { toast('A cardio session is already running'); return; }
  S.activeCardio = { date: todayStr(), type, start: Date.now() };
  ui.date = S.activeCardio.date;
  save();
  render();
}

/* ---------- render: shell ---------- */
function render() {
  document.querySelectorAll('.bottomnav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const views = { home: viewHome, workout: viewWorkout, cardio: viewCardio, progress: viewProgress, more: viewMore };
  $('#main').innerHTML = views[ui.tab]();
  renderTopbar();
  updateClocks();
  if (ui.modal) renderModal();
}

function dateBar() {
  const date = ui.date;
  const isToday = date === todayStr();
  return `
  <section class="datebar">
    <button class="icon" data-action="day-prev" aria-label="Previous day">‹</button>
    <div class="datebox">
      <input type="date" value="${date}" data-action="date-pick">
      <div class="datelabel">${isToday ? 'Today · ' : ''}${WEEKDAYS[weekdayOf(date)]}</div>
    </div>
    <button class="icon" data-action="day-next" aria-label="Next day">›</button>
    ${isToday ? '' : '<button class="chip" data-action="day-today">Today</button>'}
  </section>`;
}

/* ---------- view: home ---------- */
function viewHome() {
  const today = todayStr();
  const log = getDay(today);
  const { primary, secondary } = musclesFor(log.exercises.map((e) => e.exId));
  const sum = daySummary(log);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // workout status
  let action;
  if (S.active && S.active.date === today) {
    action = `<button class="btn big" data-action="goto-session">▶ Resume workout · <span data-clock="workout"></span></button>`;
  } else if (log.session?.end) {
    action = `<div class="done-banner">✓ Completed · ${sum.workoutMin} min · ${setsTxt(sum.sets)} · ${fmtNum(sum.volume)} kg</div>
      <div class="row gap"><button class="btn ghost grow" data-action="goto-workout" data-date="${today}">View workout</button>
      <button class="btn ghost grow" data-action="start-workout" data-date="${today}">Continue session</button></div>`;
  } else if (log.exercises.length) {
    action = `<button class="btn big" data-action="start-workout" data-date="${today}">▶ Start workout</button>`;
  } else {
    action = `<p class="muted">Rest day 😴 Recover well — or choose a workout above to train anyway.</p>`;
  }

  const exList = log.exercises.slice(0, 8).map((e) => {
    const done = e.sets.length && e.sets.every((s) => s.done);
    return `<li class="${done ? 'ok' : ''}">${done ? '✓ ' : ''}${esc(ex(e.exId).name)} <span class="muted small">${e.target ? `${e.target.sets}×${e.target.reps}` : `${e.sets.length} sets`}</span></li>`;
  }).join('');

  // week strip (Mon..Sun of this week)
  const wd = weekdayOf(today);
  const monday = addDays(today, -((wd + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const strip = week.map((d) => {
    const L = S.logs[d];
    const pid = plannedPresetId(d);
    const done = strengthDone(L);
    const cardio = (L?.cardio || []).length > 0;
    const label = pid ? presetName(pid).split(/[ +]/)[0] : 'Rest';
    return `<button class="wday ${d === today ? 'now' : ''} ${done ? 'done' : ''}" data-action="goto-workout" data-date="${d}">
      <span class="wd">${WEEKDAYS[weekdayOf(d)].slice(0, 3)}</span>
      <span class="wmark">${done ? '✓' : d < today && pid ? '·' : ''}</span>
      <span class="wlabel">${esc(label)}</span>
      ${cardio ? '<span class="wcardio">🏃</span>' : ''}
    </button>`;
  }).join('');

  const weekLogs = week.filter((d) => S.logs[d] && d <= today).map((d) => daySummary(S.logs[d]));
  const wk = weekLogs.reduce((a, s) => ({
    workouts: a.workouts + (s.sets ? 1 : 0), vol: a.vol + s.volume, cmin: a.cmin + s.cardioMin, steps: a.steps + s.steps, active: a.active + s.activeMin,
  }), { workouts: 0, vol: 0, cmin: 0, steps: 0, active: 0 });

  const bwDates = Object.keys(S.bodyweight).sort();
  const lastBw = bwDates.length ? S.bodyweight[bwDates[bwDates.length - 1]] : null;

  return `
  <section class="hero">
    <div class="muted small">${longDate(today)}</div>
    <h2>${hello} 💪</h2>
  </section>

  <section class="card today-card">
    <div class="row between wrap">
      <div>
        <div class="muted small">Today's workout</div>
        <h2 class="wname">${esc(presetName(log.presetId))}</h2>
      </div>
      ${S.active?.date === today ? '' : `<select data-action="day-preset" data-date="${today}" aria-label="Change today's workout">${presetOptions(log.presetId)}</select>`}
    </div>
    ${log.exercises.length ? `<div class="map-wrap">
      ${ANATOMY.svg(primary, secondary)}
      <div class="map-side">
        <div class="legend"><span class="key hit"><i></i>Target</span><span class="key sec"><i></i>Assisting</span></div>
        <div class="chips">${primary.map((m) => `<span class="tag hit">${MUSCLES[m]}</span>`).join('')}</div>
        <ol class="exlist">${exList}</ol>
      </div>
    </div>` : ''}
    ${action}
  </section>

  <section class="card">
    <div class="row between">
      <div><div class="muted small">Today's cardio</div>
      <div><b>${sum.cardioMin}</b> min · <b>${sum.cardioKm}</b> km · <b>${sum.steps.toLocaleString()}</b> steps</div></div>
      ${S.activeCardio ? `<button class="btn" data-action="goto-cardio">🏃 <span data-clock="cardio"></span></button>`
        : `<button class="btn ghost" data-action="goto-cardio">🏃 Cardio</button>`}
    </div>
  </section>

  <section class="card">
    <div class="row between"><h3>This week</h3><span class="muted small">${wk.workouts} workout${wk.workouts === 1 ? '' : 's'}</span></div>
    <div class="weekstrip">${strip}</div>
    <div class="stats">
      <div><b>${fmtNum(round1(wk.vol))}</b><span>kg lifted</span></div>
      <div><b>${round1(wk.active)}</b><span>active min</span></div>
      <div><b>${round1(wk.cmin)}</b><span>cardio min</span></div>
      <div><b>${wk.steps.toLocaleString()}</b><span>steps</span></div>
    </div>
  </section>

  <section class="card">
    <div class="row between wrap gap">
      <div><div class="muted small">Body weight</div><b>${lastBw ? lastBw + ' kg' : '—'}</b> ${S.bodyweight[today] ? '<span class="muted small">(logged today)</span>' : ''}</div>
      <form class="row gap-s" data-action="bw-add">
        <input type="hidden" name="date" value="${today}">
        <input type="number" name="kg" inputmode="decimal" step="0.1" min="20" max="400" placeholder="kg" value="${S.bodyweight[today] ?? ''}" required class="kg-input">
        <button class="btn" type="submit">Save</button>
      </form>
    </div>
  </section>

  <div class="quick">
    <button class="btn ghost" data-action="goto-more" data-sub="plan">🗓️ Plan &amp; presets</button>
    <button class="btn ghost" data-action="goto-more" data-sub="export">📤 Export Excel</button>
  </div>`;
}

/* ---------- view: workout ---------- */
function viewWorkout() {
  if (S.active && S.active.date === ui.date) return viewSession(ui.date, ensureDay(ui.date));
  const date = ui.date;
  const log = getDay(date);
  const scheduled = S.schedule[weekdayOf(date)];
  const isToday = date === todayStr();
  const { primary, secondary } = musclesFor(log.exercises.map((e) => e.exId));
  const sum = daySummary(log);

  let banner = '';
  if (S.active) {
    banner = `<button class="btn big" data-action="goto-session">▶ Workout in progress (${prettyDate(S.active.date)}) · <span data-clock="workout"></span></button>`;
  } else if (log.session?.end) {
    banner = `<div class="done-banner">✓ Session ${fmtTime(log.session.start)}–${fmtTime(log.session.end)} · ${sum.workoutMin} min · ${setsTxt(sum.sets)} · ${fmtNum(sum.volume)} kg</div>
      ${isToday ? `<button class="btn ghost" data-action="start-workout" data-date="${date}">Continue session</button>` : ''}`;
  } else if (isToday && log.exercises.length) {
    banner = `<button class="btn big" data-action="start-workout" data-date="${date}">▶ Start workout</button>`;
  } else if (!isToday && log.exercises.length) {
    banner = `<p class="muted small">Not today — you can still fill in sets here manually.</p>`;
  }

  return `
  ${dateBar()}
  <section class="card">
    <div class="row between wrap">
      <label class="field grow">
        <span>Workout</span>
        <select data-action="day-preset" data-date="${date}">${presetOptions(log.presetId)}</select>
      </label>
      ${log.presetId !== scheduled && (scheduled || log.presetId) ? `<div class="muted small">Scheduled: ${esc(presetName(scheduled))}</div>` : ''}
    </div>
    <div class="map-wrap">
      ${ANATOMY.svg(primary, secondary)}
      <div class="map-side">
        <div class="legend"><span class="key hit"><i></i>Target</span><span class="key sec"><i></i>Assisting</span></div>
        <div class="chips">${primary.map((m) => `<span class="tag hit">${MUSCLES[m]}</span>`).join('')}${secondary.map((m) => `<span class="tag sec">${MUSCLES[m]}</span>`).join('')}</div>
        ${!log.exercises.length ? `<p class="muted">${log.presetId ? 'No exercises yet.' : 'Rest day 😴 — pick a workout above to train anyway.'}</p>` : ''}
        <div class="stats" id="day-summary">${summaryHtml(sum)}</div>
      </div>
    </div>
    ${banner}
  </section>

  ${log.exercises.map((e, i) => exerciseCard(e, i, date)).join('')}

  <div class="row gap wrap">
    <button class="btn ghost" data-action="open-add-ex" data-ctx="day">＋ Add exercise</button>
    <button class="btn ghost" data-action="goto-cardio">🏃 Cardio for this day</button>
  </div>

  <section class="card">
    <h3>Notes</h3>
    <textarea data-action="day-notes" rows="2" placeholder="How did it feel? Energy, sleep, pain…">${esc(log.notes || '')}</textarea>
  </section>`;
}

function viewSession(date, log) {
  const n = log.exercises.length;
  const idx = Math.max(0, Math.min(S.active.idx || 0, n - 1));
  S.active.idx = idx;
  const allDone = (x) => x.sets.length > 0 && x.sets.every((s) => s.done);
  const totalSets = log.exercises.reduce((a, x) => a + x.sets.length, 0);
  const doneSets = log.exercises.reduce((a, x) => a + x.sets.filter((s) => s.done).length, 0);
  const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;
  const chips = log.exercises.map((x, k) =>
    `<button class="chip ${k === idx ? 'on' : ''} ${allDone(x) ? 'ok' : ''}" data-action="sess-go" data-i="${k}">${allDone(x) ? '✓' : k + 1} ${esc(ex(x.exId).name)}</button>`).join('');
  const cur = log.exercises[idx];
  const curDone = cur && allDone(cur);

  return `
  <section class="card session-head">
    <div class="row between">
      <div>
        <div class="muted small">${esc(presetName(log.presetId))} · started ${fmtTime(log.session.start)}</div>
        <div class="clock" data-clock="workout">0:00</div>
      </div>
      <button class="btn good" data-action="finish-open">Finish</button>
    </div>
    <div class="progress"><i style="width:${pct}%"></i></div>
    <div class="muted small">${n ? `Exercise ${idx + 1} of ${n}` : 'No exercises'} · ${doneSets}/${totalSets} sets done</div>
    <div class="chips scroll" id="sess-chips">${chips}</div>
  </section>

  ${cur ? exerciseCard(cur, idx, date, { session: true }) : '<div class="empty">Add an exercise to continue.</div>'}

  <button class="btn big rest ${curDone ? '' : 'pulse-soft'}" data-action="timer-start">⏱ Start rest · ${S.settings.restSeconds}s</button>
  <div class="row gap sessnav">
    <button class="btn ghost grow" data-action="sess-prev" ${idx === 0 ? 'disabled' : ''}>‹ Previous</button>
    ${idx < n - 1
      ? `<button class="btn grow ${curDone ? 'glow' : ''}" data-action="sess-next">Next: ${esc(ex(log.exercises[idx + 1].exId).name)} ›</button>`
      : `<button class="btn good grow" data-action="finish-open">Finish workout ✓</button>`}
  </div>
  <button class="btn small ghost" data-action="open-add-ex" data-ctx="day">＋ Add exercise to this session</button>`;
}

function summaryHtml(sum) {
  return `
    <div><b>${sum.sets}</b><span>sets</span></div>
    <div><b>${fmtNum(sum.volume)}</b><span>kg volume</span></div>
    <div><b>${sum.workoutMin || '—'}</b><span>workout min</span></div>
    <div><b>${sum.cardioMin}</b><span>cardio min</span></div>`;
}

function exerciseCard(e, i, date, opts = {}) {
  const info = ex(e.exId);
  const last = lastSession(e.exId, date);
  const isSec = info.unit === 'sec';
  const best = prFor(e.exId, date);
  const rows = e.sets.map((s, j) => {
    const prev = last?.sets[j] || last?.sets[last.sets.length - 1];
    const prevTxt = prev ? (isSec ? `${prev.w ? prev.w + 'kg×' : ''}${prev.r}s` : `${prev.w || 0}×${prev.r}`) : '—';
    const phW = prev?.w ?? '';
    const phR = e.target?.reps ?? prev?.r ?? '';
    return `
      <tr class="${s.done ? 'done' : ''}">
        <td class="setno">${j + 1}</td>
        <td class="prev">${prevTxt}</td>
        <td><input type="number" inputmode="decimal" step="0.5" min="0" placeholder="${esc(phW)}" value="${esc(s.w)}" data-action="set-w" data-i="${i}" data-j="${j}"></td>
        <td><input type="number" inputmode="numeric" step="1" min="0" placeholder="${esc(phR)}" value="${esc(s.r)}" data-action="set-r" data-i="${i}" data-j="${j}"></td>
        <td><button class="check ${s.done ? 'on' : ''}" data-action="set-done" data-i="${i}" data-j="${j}" aria-label="Mark set done">✓</button></td>
        <td><button class="icon small" data-action="set-del" data-i="${i}" data-j="${j}" aria-label="Delete set">✕</button></td>
      </tr>`;
  }).join('');

  return `
  <section class="card excard ${opts.session ? 'focus' : ''}">
    <div class="row between top">
      <div class="grow">
        <h3 class="exname">${esc(info.name)}</h3>
        <div class="muted small">${EQUIPMENT[info.equipment] || ''} · ${esc(musclesText(info))}${e.target ? ` · target ${e.target.sets}×${e.target.reps}${isSec ? 's' : ''}` : ''}</div>
        ${best ? `<div class="pr small">🏆 PR ${best.w}kg × ${best.r}${isSec ? 's' : ''} · e1RM ${best.e1rm}kg</div>` : ''}
        <div class="row gap-s actions">
          ${opts.session ? '' : `<button class="icon" data-action="ex-up" data-i="${i}" title="Move up" aria-label="Move up">↑</button>`}
          <button class="icon" data-action="swap-ex" data-ctx="day" data-i="${i}" title="Swap (machine busy?)" aria-label="Swap exercise">⇄</button>
          <button class="icon" data-action="ex-del" data-i="${i}" title="Remove" aria-label="Remove exercise">🗑</button>
        </div>
      </div>
      ${opts.session ? `<div class="mini-map">${ANATOMY.svg(info.primary, info.secondary)}</div>` : ''}
    </div>
    <table class="sets">
      <thead><tr><th>Set</th><th>Last time</th><th>kg</th><th>${isSec ? 'Sec' : 'Reps'}</th><th></th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <button class="btn small ghost" data-action="set-add" data-i="${i}">＋ Add set</button>
  </section>`;
}

/* ---------- view: cardio ---------- */
function viewCardio() {
  const date = ui.date;
  const log = getDay(date);
  const isToday = date === todayStr();
  const sum = daySummary(log);
  const typeOpts = (sel) => CARDIO_TYPES.map((t) => `<option ${t === sel ? 'selected' : ''}>${t}</option>`).join('');

  let live;
  if (S.activeCardio) {
    const c = S.activeCardio;
    live = `
    <section class="card live">
      <div class="muted small">${esc(c.type)} · started ${fmtTime(c.start)}${c.date !== date ? ` (${prettyDate(c.date)})` : ''}</div>
      <div class="clock big" data-clock="cardio">0:00</div>
      <div class="row gap">
        <button class="btn good grow" data-action="cardio-stop">■ Stop &amp; save</button>
        <button class="btn ghost" data-action="cardio-discard">Discard</button>
      </div>
    </section>`;
  } else if (isToday) {
    live = `
    <section class="card live">
      <h3>Start a cardio session</h3>
      <div class="row gap wrap">
        <select id="cardio-type" class="grow">${typeOpts(S.settings.lastCardio || 'Treadmill')}</select>
        <button class="btn" data-action="cardio-start">▶ Start</button>
      </div>
      <p class="muted small">Times it live. When you stop, add km, steps and calories from the machine or your phone.</p>
    </section>`;
  } else live = '';

  // link to same-day strength workout
  const ls = daySummary(log);
  const link = strengthDone(log)
    ? `<div class="linkbox">🏋️ <b>${esc(presetName(log.presetId))}</b>${ls.start ? ` · ${fmtTime(ls.start)}${ls.end ? '–' + fmtTime(ls.end) : ''}` : ''}${ls.workoutMin ? ` · ${ls.workoutMin} min` : ''} · ${setsTxt(ls.sets)} · ${fmtNum(ls.volume)} kg
        <div class="muted small">Total active time this day: <b>${ls.activeMin} min</b> (workout + cardio)</div></div>`
    : `<div class="linkbox muted">No strength workout logged on this day.</div>`;

  const rows = (log.cardio || []).map((c, k) => `
    <tr>
      <td>${c.start ? fmtTime(c.start) : '—'}</td><td>${esc(c.type)}</td><td>${c.min || '—'}</td><td>${c.km || '—'}</td>
      <td>${c.steps ? (+c.steps).toLocaleString() : '—'}</td><td>${c.kcal || '—'}</td>
      <td><button class="icon small" data-action="cardio-del" data-k="${k}" aria-label="Delete">✕</button></td>
    </tr>`).join('');

  // 30-day stats + charts
  const today = todayStr();
  const moStart = addDays(today, -29);
  const c30 = Object.keys(S.logs).filter((d) => d >= moStart && d <= today).map((d) => daySummary(S.logs[d]))
    .reduce((a, s) => ({ n: a.n + s.cardioCount, min: a.min + s.cardioMin, km: a.km + s.cardioKm, steps: a.steps + s.steps }), { n: 0, min: 0, km: 0, steps: 0 });
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const stepPts = last14.map((d) => ({ x: d, y: S.logs[d] ? daySummary(S.logs[d]).steps : 0 }));
  const minPts = last14.map((d) => ({ x: d, y: S.logs[d] ? daySummary(S.logs[d]).cardioMin : 0 }));

  return `
  ${dateBar()}
  ${live}
  <section class="card">
    <h3>${isToday ? 'Today' : prettyDate(date)}</h3>
    ${link}
    <div class="stats">
      <div><b>${sum.cardioMin}</b><span>cardio min</span></div>
      <div><b>${sum.cardioKm}</b><span>km</span></div>
      <div><b>${sum.steps.toLocaleString()}</b><span>steps</span></div>
      <div><b>${sum.kcal || 0}</b><span>kcal</span></div>
    </div>
    ${rows ? `<div class="tablewrap"><table class="sets cardio"><thead><tr><th>Start</th><th>Type</th><th>Min</th><th>km</th><th>Steps</th><th>kcal</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">No cardio logged on this day yet.</p>'}
  </section>

  <section class="card">
    <h3>＋ Log cardio manually</h3>
    <form class="cardio-form" data-action="cardio-add">
      <select name="type">${typeOpts(S.settings.lastCardio || 'Treadmill')}</select>
      <label class="field"><span>Start time</span><input name="time" type="time"></label>
      <label class="field"><span>Minutes</span><input name="min" type="number" inputmode="decimal" step="any" min="0" placeholder="30"></label>
      <label class="field"><span>Distance (km)</span><input name="km" type="number" inputmode="decimal" step="any" min="0" placeholder="3.5"></label>
      <label class="field"><span>Steps</span><input name="steps" type="number" inputmode="numeric" step="1" min="0" placeholder="5000"></label>
      <label class="field"><span>kcal</span><input name="kcal" type="number" inputmode="numeric" step="1" min="0" placeholder="opt."></label>
      <button class="btn" type="submit">Add</button>
    </form>
  </section>

  <section class="card">
    <h3>Last 30 days</h3>
    <div class="stats">
      <div><b>${c30.n}</b><span>sessions</span></div>
      <div><b>${round1(c30.min)}</b><span>minutes</span></div>
      <div><b>${round1(c30.km)}</b><span>km</span></div>
      <div><b>${c30.steps.toLocaleString()}</b><span>steps</span></div>
    </div>
    <div class="muted small">Steps — last 14 days</div>
    ${CHARTS.bars(stepPts)}
    <div class="muted small">Cardio minutes — last 14 days</div>
    ${CHARTS.bars(minPts, { unit: ' min' })}
  </section>`;
}

/* ---------- PRs ---------- */
function prFor(exId, beforeDate = '9999-12-31') {
  let best = null;
  Object.entries(S.logs).forEach(([d, log]) => {
    if (d >= beforeDate) return;
    log.exercises.forEach((e) => {
      if (e.exId !== exId) return;
      e.sets.filter(setCounts).forEach((s) => {
        const w = +s.w || 0, r = +s.r || 0;
        const score = ex(exId).unit === 'sec' ? r + w : e1rm(w, r) || r / 100;
        if (!best || score > best.score) best = { w, r, e1rm: e1rm(w, r), date: d, score };
      });
    });
  });
  return best;
}

function allPRs(from = '0000-00-00', to = '9999-12-31') {
  const map = {};
  Object.entries(S.logs).forEach(([d, log]) => {
    if (d < from || d > to) return;
    log.exercises.forEach((e) => {
      e.sets.filter(setCounts).forEach((s) => {
        const w = +s.w || 0, r = +s.r || 0;
        const m = (map[e.exId] = map[e.exId] || { exId: e.exId, maxW: 0, maxWReps: 0, maxWDate: '', bestE1: 0, bestE1Date: '', maxReps: 0, sessions: new Set() });
        m.sessions.add(d);
        if (w > m.maxW || (w === m.maxW && r > m.maxWReps)) { m.maxW = w; m.maxWReps = r; m.maxWDate = d; }
        const est = e1rm(w, r);
        if (est > m.bestE1) { m.bestE1 = est; m.bestE1Date = d; }
        if (r > m.maxReps) m.maxReps = r;
      });
    });
  });
  return Object.values(map).map((m) => ({ ...m, sessions: m.sessions.size })).sort((a, b) => ex(a.exId).name.localeCompare(ex(b.exId).name));
}

/* ---------- view: progress ---------- */
function viewProgress() {
  const prs = allPRs();
  const withData = prs.map((p) => p.exId);
  if (!ui.progressEx || !withData.includes(ui.progressEx)) ui.progressEx = withData[0] || null;

  const since = ui.progressRange ? addDays(todayStr(), -ui.progressRange + 1) : '0000-00-00';
  const dates = Object.keys(S.logs).sort();
  const sessions = dates.filter((d) => strengthDone(S.logs[d]));

  const wkStart = addDays(todayStr(), -6), moStart = addDays(todayStr(), -29);
  const wk = sessions.filter((d) => d >= wkStart).length;
  const mo = sessions.filter((d) => d >= moStart).length;
  const moSums = dates.filter((d) => d >= moStart).map((d) => daySummary(S.logs[d]));
  const moVol = moSums.reduce((a, s) => a + s.volume, 0);
  const timed = moSums.filter((s) => s.workoutMin);
  const avgMin = timed.length ? Math.round(timed.reduce((a, s) => a + s.workoutMin, 0) / timed.length) : '—';

  let exChart = '<div class="empty">Log some sets to see your progress graph.</div>';
  let exPR = '';
  if (ui.progressEx) {
    const isSec = ex(ui.progressEx).unit === 'sec';
    const top = [], est = [];
    dates.filter((d) => d >= since).forEach((d) => {
      const e = S.logs[d].exercises.filter((x) => x.exId === ui.progressEx).flatMap((x) => x.sets.filter(setCounts));
      if (!e.length) return;
      if (isSec) { top.push({ x: d, y: Math.max(...e.map((s) => +s.r || 0)) }); return; }
      top.push({ x: d, y: Math.max(...e.map((s) => +s.w || 0)) });
      est.push({ x: d, y: Math.max(...e.map((s) => e1rm(+s.w || 0, +s.r || 0))) });
    });
    exChart = isSec
      ? CHARTS.line([{ name: 'Longest hold (s)', cls: 's1', points: top }], { unit: 's' })
      : CHARTS.line([{ name: 'Heaviest set (kg)', cls: 's1', points: top }, { name: 'Est. 1RM (kg)', cls: 's2', points: est }], { unit: 'kg' });
    const p = prs.find((x) => x.exId === ui.progressEx);
    exPR = `<div class="stats">
      <div><b>${p.maxW}kg</b><span>heaviest × ${p.maxWReps}</span></div>
      <div><b>${p.bestE1}kg</b><span>best est. 1RM</span></div>
      <div><b>${p.maxReps}</b><span>most ${isSec ? 'sec' : 'reps'}</span></div>
      <div><b>${p.sessions}</b><span>sessions</span></div>
    </div>`;
  }

  const recent = [...dates].reverse().filter((d) => dayHasData(S.logs[d])).slice(0, 15).map((d) => {
    const s = daySummary(S.logs[d]);
    const bits = [];
    if (s.sets) bits.push(`${setsTxt(s.sets)} · ${fmtNum(s.volume)} kg`);
    if (s.workoutMin) bits.push(`⏱ ${s.workoutMin} min`);
    if (s.cardioMin || s.steps) bits.push(`🏃 ${s.cardioMin} min${s.steps ? ` · ${s.steps.toLocaleString()} steps` : ''}`);
    return `<button class="hist" data-action="goto-workout" data-date="${d}">
      <span><b>${prettyDate(d)}</b><br><span class="muted small">${esc(presetName(S.logs[d].presetId))}</span></span>
      <span class="muted small">${bits.join('<br>')}</span>
    </button>`;
  }).join('');

  const prRows = prs.map((p) => `<tr><td>${esc(ex(p.exId).name)}</td><td>${p.maxW}×${p.maxWReps}</td><td>${p.bestE1 || '—'}</td><td class="muted">${p.maxWDate}</td></tr>`).join('');

  return `
  <section class="card">
    <div class="stats">
      <div><b>${wk}</b><span>workouts (7d)</span></div>
      <div><b>${mo}</b><span>workouts (30d)</span></div>
      <div><b>${fmtNum(round1(moVol))}</b><span>kg lifted (30d)</span></div>
      <div><b>${avgMin}</b><span>avg workout min</span></div>
    </div>
  </section>
  <section class="card">
    <h3>Exercise progress</h3>
    <div class="row gap wrap">
      <select data-action="progress-ex" class="grow">${withData.map((id) => `<option value="${id}" ${id === ui.progressEx ? 'selected' : ''}>${esc(ex(id).name)}</option>`).join('') || '<option>No data yet</option>'}</select>
      <select data-action="progress-range">${[[30, '30 days'], [90, '90 days'], [365, '1 year'], [0, 'All time']].map(([v, l]) => `<option value="${v}" ${v === ui.progressRange ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    ${exChart}
    ${exPR}
  </section>
  <section class="card">
    <h3>🏆 Personal records</h3>
    ${prRows ? `<div class="tablewrap"><table class="sets pr-table"><thead><tr><th>Exercise</th><th>Heaviest</th><th>e1RM</th><th>Date</th></tr></thead><tbody>${prRows}</tbody></table></div>` : '<div class="empty">No records yet.</div>'}
  </section>
  <section class="card">
    <h3>History</h3>
    <div class="histlist">${recent || '<div class="empty">No workouts logged yet.</div>'}</div>
  </section>`;
}

/* ---------- view: more (plan / body / export / settings) ---------- */
function viewMore() {
  const tabs = [['plan', '🗓️ Plan'], ['body', '⚖️ Body'], ['export', '📤 Export'], ['settings', '⚙️ Settings']];
  const seg = `<div class="seg">${tabs.map(([k, l]) => `<button class="${ui.moreTab === k ? 'on' : ''}" data-action="more-tab" data-sub="${k}">${l}</button>`).join('')}</div>`;
  const body = { plan: viewPlan, body: viewBody, export: viewExport, settings: viewSettings }[ui.moreTab]();
  return seg + body;
}

function viewPlan() {
  if (ui.editPreset && S.presets[ui.editPreset]) return viewPresetEditor(S.presets[ui.editPreset]);
  ui.editPreset = null;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const week = order.map((d) => `
    <div class="weekrow ${d === new Date().getDay() ? 'now' : ''}">
      <span class="wd">${WEEKDAYS[d].slice(0, 3)}</span>
      <select data-action="schedule-set" data-d="${d}">${presetOptions(S.schedule[d])}</select>
    </div>`).join('');

  const presets = Object.values(S.presets).map((p) => {
    const { primary } = musclesFor(p.items.map((i) => i.exId));
    const days = order.filter((d) => S.schedule[d] === p.id).map((d) => WEEKDAYS[d].slice(0, 3)).join(', ');
    return `
      <div class="preset">
        <div class="grow">
          <div class="pname">${esc(p.name)}</div>
          <div class="muted small">${p.items.length} exercises${days ? ` · ${days}` : ''}</div>
          <div class="chips">${primary.map((m) => `<span class="tag hit">${MUSCLES[m]}</span>`).join('')}</div>
        </div>
        <div class="col gap-s">
          <button class="btn small" data-action="preset-edit" data-id="${esc(p.id)}">Edit</button>
          <button class="btn small ghost" data-action="preset-dup" data-id="${esc(p.id)}">Duplicate</button>
        </div>
      </div>`;
  }).join('');

  return `
  <section class="card">
    <h3>Weekly schedule</h3>
    <p class="muted small">Each day's workout loads automatically on Home and in Workout.</p>
    <div class="week">${week}</div>
  </section>
  <section class="card">
    <div class="row between"><h3>My presets</h3><button class="btn small" data-action="preset-new">＋ New preset</button></div>
    <div class="presets">${presets || '<p class="muted">No presets yet.</p>'}</div>
  </section>
  <section class="card">
    <div class="row between"><h3>Exercise library</h3><button class="btn small ghost" data-action="open-custom-ex">＋ Custom exercise</button></div>
    <p class="muted small">${Object.keys(allExercises()).length} exercises · ${Object.keys(S.customExercises).length} custom.
    Use ⇄ on any exercise to swap it for one that hits the same muscle when a machine is busy.</p>
    ${Object.values(S.customExercises).map((c) => `<div class="row between libitem"><span>${esc(c.name)} <span class="muted small">· ${EQUIPMENT[c.equipment]} · ${esc(musclesText(c))}</span></span><button class="icon small" data-action="custom-del" data-id="${esc(c.id)}" aria-label="Delete">✕</button></div>`).join('')}
  </section>`;
}

function viewPresetEditor(p) {
  const { primary, secondary } = musclesFor(p.items.map((i) => i.exId));
  const items = p.items.map((it, i) => {
    const e = ex(it.exId);
    return `
    <div class="pitem">
      <div class="grow">
        <div class="pname">${esc(e.name)}</div>
        <div class="muted small">${EQUIPMENT[e.equipment]} · ${esc(musclesText(e))}</div>
      </div>
      <label class="mini"><span>Sets</span><input type="number" min="1" max="20" value="${it.sets}" data-action="pitem-sets" data-i="${i}"></label>
      <label class="mini"><span>${e.unit === 'sec' ? 'Sec' : 'Reps'}</span><input type="number" min="1" max="600" value="${it.reps}" data-action="pitem-reps" data-i="${i}"></label>
      <div class="row gap-s">
        <button class="icon small" data-action="pitem-up" data-i="${i}" aria-label="Move up">↑</button>
        <button class="icon small" data-action="swap-ex" data-ctx="preset" data-i="${i}" aria-label="Swap">⇄</button>
        <button class="icon small" data-action="pitem-del" data-i="${i}" aria-label="Remove">✕</button>
      </div>
    </div>`;
  }).join('');
  return `
  <section class="card">
    <div class="row between">
      <button class="btn small ghost" data-action="preset-close">‹ Back</button>
      <button class="btn small danger" data-action="preset-del" data-id="${esc(p.id)}">Delete preset</button>
    </div>
    <label class="field"><span>Preset name</span><input type="text" value="${esc(p.name)}" data-action="preset-name" maxlength="40"></label>
    <div class="map-wrap compact">${ANATOMY.svg(primary, secondary)}</div>
  </section>
  <section class="card">
    <h3>Exercises (in order)</h3>
    <div class="pitems">${items || '<p class="muted">Add exercises below.</p>'}</div>
    <button class="btn" data-action="open-add-ex" data-ctx="preset">＋ Add exercise</button>
  </section>`;
}

function viewBody() {
  const entries = Object.entries(S.bodyweight).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const pts = entries.map(([x, y]) => ({ x, y: +y }));
  const latest = entries[entries.length - 1];
  const first = entries[0];
  const last7 = entries.filter(([d]) => d >= addDays(todayStr(), -6)).map(([, w]) => +w);
  const avg7 = last7.length ? round1(last7.reduce((a, b) => a + b, 0) / last7.length) : '—';
  const change = latest && first ? round1(latest[1] - first[1]) : 0;
  const rows = [...entries].reverse().map(([d, w], i, arr) => {
    const prev = arr[i + 1];
    const diff = prev ? round1(w - prev[1]) : null;
    return `<tr><td>${prettyDate(d)}</td><td><b>${w}</b> kg</td><td class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff === null ? '' : (diff > 0 ? '+' : '') + diff}</td>
      <td><button class="icon small" data-action="bw-del" data-date="${d}" aria-label="Delete">✕</button></td></tr>`;
  }).join('');
  return `
  <section class="card">
    <h3>⚖️ Log body weight</h3>
    <form class="row gap wrap" data-action="bw-add">
      <input type="date" name="date" value="${todayStr()}" max="${todayStr()}" required>
      <input type="number" name="kg" inputmode="decimal" step="0.1" min="20" max="400" placeholder="Weight (kg)" value="${S.bodyweight[todayStr()] ?? ''}" required>
      <button class="btn" type="submit">Save</button>
    </form>
  </section>
  <section class="card">
    <div class="stats">
      <div><b>${latest ? latest[1] : '—'}</b><span>current kg</span></div>
      <div><b>${avg7}</b><span>7-day avg</span></div>
      <div><b>${entries.length ? (change > 0 ? '+' : '') + change : '—'}</b><span>kg since start</span></div>
    </div>
    ${CHARTS.line([{ name: 'Body weight', cls: 's1', points: pts }], { unit: 'kg' })}
  </section>
  <section class="card">
    <h3>Entries</h3>
    ${rows ? `<div class="tablewrap"><table class="sets"><thead><tr><th>Date</th><th>Weight</th><th>Δ</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No entries yet.</div>'}
  </section>`;
}

function rangeData(from, to) {
  const days = Object.keys(S.logs).filter((d) => d >= from && d <= to && dayHasData(S.logs[d])).sort();
  const bw = Object.keys(S.bodyweight).filter((d) => d >= from && d <= to).sort();
  let sets = 0, cardio = 0;
  days.forEach((d) => { const s = daySummary(S.logs[d]); sets += s.sets; cardio += s.cardioCount; });
  return { days, bw, sets, cardio };
}

function viewExport() {
  const r = rangeData(ui.exportFrom, ui.exportTo);
  const quick = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 3 months'], [365, 'Last year'], [0, 'All time']];
  return `
  <section class="card">
    <h3>📤 Export to Excel</h3>
    <div class="row gap wrap">
      <label class="field"><span>From</span><input type="date" value="${ui.exportFrom}" data-action="exp-from"></label>
      <label class="field"><span>To</span><input type="date" value="${ui.exportTo}" data-action="exp-to"></label>
    </div>
    <div class="chips">${quick.map(([n, l]) => `<button class="chip" data-action="exp-quick" data-n="${n}">${l}</button>`).join('')}</div>
    <p class="muted small">In range: <b>${r.days.length}</b> logged days · <b>${r.sets}</b> sets · <b>${r.cardio}</b> cardio sessions · <b>${r.bw.length}</b> body-weight entries</p>
    <button class="btn big" data-action="export-xlsx">⬇ Export Excel (.xlsx)</button>
    <p class="muted small">Sheets: <b>Daily Report</b> (workout + cardio combined per day) · Sessions (every workout &amp; cardio session with times) · Workout Log (every set) · Cardio · Body Weight · PRs</p>
  </section>`;
}

function viewSettings() {
  return `
  <section class="card">
    <h3>⚙️ Settings</h3>
    <label class="field"><span>Rest timer length (seconds)</span><input type="number" min="10" max="600" step="5" value="${S.settings.restSeconds}" data-action="set-rest"></label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="autoTimer" ${S.settings.autoTimer ? 'checked' : ''}> Also start rest timer automatically when I tick a set</label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="sound" ${S.settings.sound ? 'checked' : ''}> Beep when rest is over</label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="vibrate" ${S.settings.vibrate ? 'checked' : ''}> Vibrate when rest is over (phones)</label>
  </section>
  <section class="card">
    <h3>💾 Backup</h3>
    <p class="muted small">Your data is stored only on this device. Download a backup regularly, and use Restore to move data to another phone or PC.</p>
    <div class="row gap wrap">
      <button class="btn ghost" data-action="backup">Download backup (.json)</button>
      <label class="btn ghost filebtn">Restore backup<input type="file" accept="application/json,.json" data-action="restore" hidden></label>
      <button class="btn danger" data-action="reset">Reset all data</button>
    </div>
  </section>`;
}

/* ---------- Excel export ---------- */
function exportExcel() {
  if (typeof XLSX === 'undefined') { toast('Excel library failed to load.'); return; }
  let { exportFrom: from, exportTo: to } = ui;
  if (from > to) [from, to] = [to, from];
  const { days, bw } = rangeData(from, to);
  if (!days.length && !bw.length) { toast('Nothing logged in that date range.'); return; }

  const wd = (d) => WEEKDAYS[weekdayOf(d)];
  const report = [['Date', 'Day', 'Workout', 'Workout Start', 'Workout End', 'Workout (min)', 'Exercises', 'Sets', 'Total Reps', 'Volume (kg)',
    'Cardio Sessions', 'Cardio Types', 'Cardio (min)', 'Distance (km)', 'Steps', 'Calories (kcal)', 'Total Active (min)', 'Body Weight (kg)', 'Notes']];
  const sessions = [['Date', 'Day', 'Session', 'Name', 'Start', 'End', 'Duration (min)', 'Sets', 'Volume (kg)', 'Distance (km)', 'Steps', 'Calories (kcal)']];
  const log = [['Date', 'Day', 'Workout', 'Exercise', 'Equipment', 'Target Muscles', 'Set', 'Weight (kg)', 'Reps / Sec', 'Volume (kg)', 'Est. 1RM (kg)', 'Completed', 'Time']];
  const cardio = [['Date', 'Day', 'Start', 'End', 'Type', 'Duration (min)', 'Distance (km)', 'Steps', 'Calories (kcal)', 'Pace (min/km)', 'Same-day Workout']];

  days.forEach((d) => {
    const L = S.logs[d];
    const s = daySummary(L);
    const wName = presetName(L.presetId);
    const daySessions = [];

    L.exercises.forEach((e) => {
      const info = ex(e.exId);
      e.sets.forEach((st, j) => {
        if (!setHasData(st)) return;
        const w = num(st.w), r = num(st.r);
        const isSec = info.unit === 'sec';
        log.push([d, wd(d), wName, info.name, EQUIPMENT[info.equipment], musclesText(info), j + 1,
          w === '' ? 0 : w, r === '' ? 0 : r, isSec ? 0 : round1((+w || 0) * (+r || 0)), isSec ? '' : e1rm(+w || 0, +r || 0) || '', st.done ? 'Yes' : 'No', fmtTime(st.t)]);
      });
    });
    if (s.sets || L.session) {
      daySessions.push({ sort: s.start || 0, row: [d, wd(d), 'Strength', wName, fmtTime(s.start), fmtTime(s.end), s.workoutMin || '', s.sets, s.volume, '', '', ''] });
    }
    (L.cardio || []).forEach((c) => {
      const pace = c.min && c.km ? round1(c.min / c.km) : '';
      const end = c.end || (c.start && c.min ? c.start + c.min * 60000 : null);
      cardio.push([d, wd(d), fmtTime(c.start), fmtTime(end), c.type, num(c.min), num(c.km), num(c.steps), num(c.kcal), pace, s.sets ? wName : '']);
      daySessions.push({ sort: c.start || Number.MAX_SAFE_INTEGER, row: [d, wd(d), 'Cardio', c.type, fmtTime(c.start), fmtTime(end), num(c.min), '', '', num(c.km), num(c.steps), num(c.kcal)] });
    });
    daySessions.sort((a, b) => a.sort - b.sort).forEach((x) => sessions.push(x.row));

    report.push([d, wd(d), s.sets ? wName : (L.presetId ? wName + ' (not done)' : 'Rest Day'), fmtTime(s.start), fmtTime(s.end), s.workoutMin || '',
      s.exercises, s.sets, s.reps, s.volume, s.cardioCount, s.cardioTypes, s.cardioMin, s.cardioKm, s.steps, s.kcal, s.activeMin,
      S.bodyweight[d] ?? '', L.notes || '']);
  });

  // totals row for the report
  if (report.length > 1) {
    const col = (i) => report.slice(1).reduce((a, r) => a + (+r[i] || 0), 0);
    report.push(['TOTAL', '', `${report.length - 1} days`, '', '', col(5), '', col(7), col(8), round1(col(9)), col(10), '', round1(col(12)), round1(col(13)), col(14), col(15), round1(col(16)), '', '']);
  }

  const bwRows = [['Date', 'Day', 'Weight (kg)', 'Change (kg)']];
  bw.forEach((d, i) => bwRows.push([d, wd(d), +S.bodyweight[d], i ? round1(S.bodyweight[d] - S.bodyweight[bw[i - 1]]) : '']));

  const prRows = [['Exercise', 'Heaviest (kg)', 'Reps @ Heaviest', 'Date', 'Best Est. 1RM (kg)', 'Date', 'Most Reps', 'Sessions']];
  allPRs(from, to).forEach((p) => prRows.push([ex(p.exId).name, p.maxW, p.maxWReps, p.maxWDate, p.bestE1, p.bestE1Date, p.maxReps, p.sessions]));

  const wb = XLSX.utils.book_new();
  const add = (rows, name, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    // store YYYY-MM-DD text as real Excel dates (serial numbers, timezone-safe)
    Object.keys(ws).forEach((ref) => {
      const c = ws[ref];
      if (ref[0] === '!' || !c || c.t !== 's' || !/^\d{4}-\d\d-\d\d$/.test(c.v)) return;
      const [y, m, d] = c.v.split('-').map(Number);
      ws[ref] = { t: 'n', v: (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5, z: 'dd-mmm-yyyy' };
    });
    ws['!cols'] = widths.map((w) => ({ wch: w }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: rows[0].length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add(report, 'Daily Report', [12, 11, 18, 13, 12, 13, 10, 6, 10, 12, 15, 20, 12, 13, 9, 14, 16, 16, 40]);
  add(sessions, 'Sessions', [12, 11, 10, 20, 8, 8, 14, 6, 12, 13, 9, 14]);
  add(log, 'Workout Log', [12, 11, 16, 28, 11, 26, 5, 11, 10, 12, 13, 10, 7]);
  add(cardio, 'Cardio', [12, 11, 8, 8, 18, 14, 13, 9, 14, 13, 18]);
  add(bwRows, 'Body Weight', [12, 11, 12, 12]);
  add(prRows, 'PRs', [28, 13, 15, 12, 18, 12, 10, 9]);

  XLSX.writeFile(wb, `GymLog_${from}_to_${to}.xlsx`);
  toast('Excel file downloaded ✅');
}

/* ---------- modals ---------- */
function renderModal() {
  const m = ui.modal;
  if (!m) return;
  const el = $('#modal');
  el.classList.remove('hidden');
  const views = { add: modalPicker, swap: modalPicker, custom: modalCustom, finish: modalFinish, summary: modalSummary, cardioStop: modalCardioStop };
  el.innerHTML = `<div class="sheet">${views[m.type](m)}</div>`;
  const search = $('#pick-search');
  if (search && m.focus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

function modalFinish() {
  const log = S.logs[S.active.date];
  const s = daySummary(log);
  const lastT = lastSetTime(log);
  const showLast = lastT && Date.now() - lastT > 10 * 60000 && lastT > log.session.start;
  const remaining = log.exercises.reduce((a, e) => a + e.sets.filter((x) => !x.done).length, 0);
  return `
    <div class="row between"><h3>Finish workout?</h3><button class="icon" data-action="modal-close" aria-label="Close">✕</button></div>
    <div class="clock" data-clock="workout"></div>
    <p class="muted small">${setsTxt(s.sets)} done · ${fmtNum(s.volume)} kg${remaining ? ` · <b>${remaining}</b> sets not ticked` : ''}</p>
    <button class="btn big good" data-action="finish-now">✓ Finish now</button>
    ${showLast ? `<button class="btn ghost" data-action="finish-at-last">Forgot to stop? End at last set (${fmtTime(lastT)})</button>` : ''}
    <button class="btn ghost" data-action="modal-close">Keep going</button>`;
}

function modalSummary(m) {
  const log = S.logs[m.date];
  const s = daySummary(log);
  const prs = newPRs(m.date);
  return `
    <div class="center">
      <div class="big-emoji">🎉</div>
      <h3>Workout complete!</h3>
      <div class="muted">${esc(presetName(log.presetId))} · ${fmtTime(s.start)}–${fmtTime(s.end)}</div>
    </div>
    <div class="stats">
      <div><b>${s.workoutMin}</b><span>minutes</span></div>
      <div><b>${s.exercises}</b><span>exercises</span></div>
      <div><b>${s.sets}</b><span>sets</span></div>
      <div><b>${fmtNum(s.volume)}</b><span>kg volume</span></div>
    </div>
    ${prs.length ? `<div class="prbox"><b>🏆 New PRs</b>${prs.map((p) => `<div>${esc(p.name)} — ${p.w}kg × ${p.r} (e1RM ${p.e1rm})</div>`).join('')}</div>` : ''}
    <button class="btn big" data-action="summary-cardio">🏃 Add cardio now</button>
    <button class="btn ghost" data-action="summary-home">Done</button>`;
}

function modalCardioStop() {
  const c = S.activeCardio;
  const mins = round1((Date.now() - c.start) / 60000);
  return `
    <div class="row between"><h3>Save ${esc(c.type)}</h3><button class="icon" data-action="modal-close" aria-label="Close">✕</button></div>
    <p class="muted small">${fmtTime(c.start)}–${fmtTime(Date.now())}. Add the numbers from the machine or your phone.</p>
    <form class="cardio-form" data-action="cardio-save">
      <label class="field"><span>Minutes</span><input name="min" type="number" inputmode="decimal" step="any" min="0" value="${mins}"></label>
      <label class="field"><span>Distance (km)</span><input name="km" type="number" inputmode="decimal" step="any" min="0" placeholder="opt."></label>
      <label class="field"><span>Steps</span><input name="steps" type="number" inputmode="numeric" step="1" min="0" placeholder="opt."></label>
      <label class="field"><span>kcal</span><input name="kcal" type="number" inputmode="numeric" step="1" min="0" placeholder="opt."></label>
      <button class="btn" type="submit">Save cardio</button>
    </form>`;
}

function modalPicker(m) {
  const list = Object.values(allExercises());
  let current = null, items;
  if (m.type === 'swap') {
    current = ex(m.currentId);
    const target = new Set(current.primary);
    items = list
      .filter((e) => e.id !== current.id && e.primary.some((p) => target.has(p)))
      .map((e) => ({ e, score: e.primary.filter((p) => target.has(p)).length * 2 + e.secondary.filter((s) => current.secondary.includes(s)).length }))
      .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
      .map((x) => x.e);
  } else {
    items = list.sort((a, b) => a.name.localeCompare(b.name));
  }
  const q = (m.q || '').toLowerCase();
  if (q) items = items.filter((e) => e.name.toLowerCase().includes(q));
  if (m.muscle) items = items.filter((e) => e.primary.includes(m.muscle));
  if (m.equip) items = items.filter((e) => e.equipment === m.equip);

  const muscleChips = m.type === 'add'
    ? `<div class="chips scroll">${Object.entries(MUSCLES).map(([k, v]) => `<button class="chip ${m.muscle === k ? 'on' : ''}" data-action="pick-muscle" data-m="${k}">${v}</button>`).join('')}</div>`
    : '';
  const equipChips = `<div class="chips scroll">${Object.entries(EQUIPMENT).map(([k, v]) => `<button class="chip ${m.equip === k ? 'on' : ''}" data-action="pick-equip" data-e="${k}">${v}</button>`).join('')}</div>`;

  const canAlsoPreset = m.type === 'swap' && m.ctx === 'day' && getDay(ui.date).presetId;
  return `
    <div class="row between"><h3>${m.type === 'swap' ? `Swap “${esc(current.name)}”` : 'Add exercise'}</h3><button class="icon" data-action="modal-close" aria-label="Close">✕</button></div>
    ${m.type === 'swap' ? `<p class="muted small">Alternatives that train ${esc(musclesText(current))}. Filter by the equipment that's free.</p>` : ''}
    <input id="pick-search" type="search" placeholder="Search exercises…" value="${esc(m.q || '')}" data-action="pick-search" autocomplete="off">
    ${muscleChips}
    ${equipChips}
    ${canAlsoPreset ? `<label class="toggle small"><input type="checkbox" data-action="swap-preset" ${m.alsoPreset ? 'checked' : ''}> Also change it in “${esc(presetName(getDay(ui.date).presetId))}” for future weeks</label>` : ''}
    <div class="picklist">
      ${items.map((e) => `<button class="pick" data-action="pick" data-id="${esc(e.id)}"><span>${esc(e.name)}</span><span class="muted small">${EQUIPMENT[e.equipment]} · ${esc(musclesText(e))}</span></button>`).join('') || '<div class="empty">No matches.</div>'}
    </div>
    ${m.type === 'add' ? '<button class="btn ghost" data-action="open-custom-ex">＋ Create custom exercise</button>' : ''}`;
}

function modalCustom(m) {
  const mus = (field) => Object.entries(MUSCLES).map(([k, v]) => `<button type="button" class="chip ${m[field].includes(k) ? 'on' : ''}" data-action="custom-muscle" data-f="${field}" data-m="${k}">${v}</button>`).join('');
  return `
    <div class="row between"><h3>New custom exercise</h3><button class="icon" data-action="modal-close" aria-label="Close">✕</button></div>
    <form data-action="custom-save" class="col gap">
      <label class="field"><span>Name</span><input name="name" required maxlength="50" value="${esc(m.name || '')}" data-action="custom-name" placeholder="e.g. Hammer Strength Row"></label>
      <label class="field"><span>Equipment</span><select name="equipment" data-action="custom-equip">${Object.entries(EQUIPMENT).map(([k, v]) => `<option value="${k}" ${m.equipment === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="toggle"><input type="checkbox" data-action="custom-sec" ${m.unit === 'sec' ? 'checked' : ''}> Timed exercise (seconds instead of reps)</label>
      <div><div class="muted small">Target muscles (red)</div><div class="chips">${mus('primary')}</div></div>
      <div><div class="muted small">Assisting muscles (orange)</div><div class="chips">${mus('secondary')}</div></div>
      <div class="map-wrap compact">${ANATOMY.svg(m.primary, m.secondary)}</div>
      <button class="btn" type="submit">Save exercise</button>
    </form>`;
}

function pickExercise(id) {
  const m = ui.modal;
  if (m.type === 'add') {
    if (m.ctx === 'day') {
      const log = ensureDay(ui.date);
      const last = lastSession(id, ui.date);
      const n = last ? Math.max(1, last.sets.length) : 3;
      log.exercises.push({ exId: id, target: null, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) });
      if (S.active && S.active.date === ui.date) S.active.idx = log.exercises.length - 1;
    } else {
      S.presets[ui.editPreset].items.push({ exId: id, sets: 3, reps: 10 });
    }
    toast(`Added ${ex(id).name}`);
  } else if (m.type === 'swap') {
    if (m.ctx === 'day') {
      const log = ensureDay(ui.date);
      const item = log.exercises[m.i];
      const oldId = item.exId;
      item.exId = id;
      if (m.alsoPreset && log.presetId && S.presets[log.presetId]) {
        S.presets[log.presetId].items.forEach((it) => { if (it.exId === oldId) it.exId = id; });
      }
    } else {
      S.presets[ui.editPreset].items[m.i].exId = id;
    }
    toast(`Swapped to ${ex(id).name}`);
  }
  save();
  closeModal();
  render();
}

/* ---------- events ---------- */
function goTab(tab) {
  ui.tab = tab;
  if (tab !== 'more') ui.editPreset = null;
  if (tab === 'workout' && S.active) ui.date = S.active.date;
  if (tab === 'cardio' && S.activeCardio) ui.date = S.activeCardio.date;
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('click', (ev) => {
  const nav = ev.target.closest('.bottomnav button');
  if (nav) { goTab(nav.dataset.tab); return; }
  if (ev.target.id === 'modal') { if (ui.modal?.type !== 'summary') closeModal(); return; }
  const t = ev.target.closest('[data-action]');
  if (!t || t.tagName === 'FORM' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'button')) return;
  const a = t.dataset.action;
  const i = +t.dataset.i, j = +t.dataset.j;

  switch (a) {
    case 'go-home': goTab('home'); return;
    case 'goto-session': goTab('workout'); return;
    case 'goto-cardio': if (!S.activeCardio && ui.tab === 'home') ui.date = todayStr(); goTab('cardio'); return;
    case 'goto-workout': ui.date = t.dataset.date; goTab('workout'); return;
    case 'goto-more': ui.moreTab = t.dataset.sub; goTab('more'); return;
    case 'more-tab': ui.moreTab = t.dataset.sub; ui.editPreset = null; break;
    case 'start-workout': startWorkout(t.dataset.date); return;
    case 'day-prev': ui.date = addDays(ui.date, -1); break;
    case 'day-next': ui.date = addDays(ui.date, 1); break;
    case 'day-today': ui.date = todayStr(); break;

    /* session navigation */
    case 'sess-go': S.active.idx = i; save(); render(); window.scrollTo(0, 0); return;
    case 'sess-next': S.active.idx++; save(); render(); window.scrollTo(0, 0); return;
    case 'sess-prev': S.active.idx = Math.max(0, S.active.idx - 1); save(); render(); window.scrollTo(0, 0); return;
    case 'finish-open': openModal({ type: 'finish' }); return;
    case 'finish-now': closeModal(); stopTimer(); finishWorkout(Date.now()); return;
    case 'finish-at-last': closeModal(); stopTimer(); finishWorkout(lastSetTime(S.logs[S.active.date]) + 60000); return;
    case 'summary-cardio': ui.date = ui.modal.date; closeModal(); goTab('cardio'); return;
    case 'summary-home': closeModal(); goTab('home'); return;

    /* sets */
    case 'set-done': {
      const log = ensureDay(ui.date);
      const s = log.exercises[i].sets[j];
      if (!s.done) {
        const row = t.closest('tr');
        const [wIn, rIn] = row.querySelectorAll('input');
        if (s.w === '' && wIn.placeholder !== '') s.w = +wIn.placeholder;
        if (s.r === '' && rIn.placeholder !== '') s.r = +rIn.placeholder;
        if (s.r === '' || s.r === 0) { toast('Enter reps first'); rIn.focus(); return; }
        s.done = true;
        s.t = Date.now();
        if (S.settings.autoTimer) startTimer();
      } else { s.done = false; delete s.t; }
      save();
      break;
    }
    case 'set-add': {
      const sets = ensureDay(ui.date).exercises[i].sets;
      const prev = sets[sets.length - 1];
      sets.push({ w: prev ? prev.w : '', r: '', done: false });
      save();
      break;
    }
    case 'set-del': ensureDay(ui.date).exercises[i].sets.splice(j, 1); save(); break;
    case 'ex-del': {
      const log = ensureDay(ui.date);
      const e = log.exercises[i];
      if (e.sets.some(setHasData) && !confirm(`Remove ${ex(e.exId).name} and its logged sets?`)) return;
      log.exercises.splice(i, 1);
      if (S.active && S.active.date === ui.date) S.active.idx = Math.min(S.active.idx, Math.max(0, log.exercises.length - 1));
      save();
      break;
    }
    case 'ex-up': {
      if (i === 0) return;
      const log = ensureDay(ui.date);
      [log.exercises[i - 1], log.exercises[i]] = [log.exercises[i], log.exercises[i - 1]];
      save();
      break;
    }
    case 'swap-ex': {
      const ctx = t.dataset.ctx;
      const currentId = ctx === 'day' ? getDay(ui.date).exercises[i].exId : S.presets[ui.editPreset].items[i].exId;
      openModal({ type: 'swap', ctx, i, currentId, q: '', equip: null, alsoPreset: false });
      return;
    }
    case 'open-add-ex': openModal({ type: 'add', ctx: t.dataset.ctx, q: '', muscle: null, equip: null }); return;
    case 'open-custom-ex':
      openModal({ type: 'custom', prev: ui.modal && ui.modal.type === 'add' ? ui.modal : null, name: '', equipment: 'machine', unit: 'reps', primary: [], secondary: [] });
      return;
    case 'modal-close': closeModal(); return;
    case 'pick': pickExercise(t.dataset.id); return;
    case 'pick-muscle': ui.modal.muscle = ui.modal.muscle === t.dataset.m ? null : t.dataset.m; ui.modal.focus = false; renderModal(); return;
    case 'pick-equip': ui.modal.equip = ui.modal.equip === t.dataset.e ? null : t.dataset.e; ui.modal.focus = false; renderModal(); return;
    case 'custom-muscle': {
      const m = ui.modal, f = t.dataset.f, k = t.dataset.m, other = f === 'primary' ? 'secondary' : 'primary';
      m[f] = m[f].includes(k) ? m[f].filter((x) => x !== k) : [...m[f], k];
      m[other] = m[other].filter((x) => x !== k);
      renderModal();
      return;
    }
    case 'custom-del': {
      const id = t.dataset.id;
      if (!confirm(`Delete custom exercise “${S.customExercises[id].name}”? Logged history keeps its sets but will show its id.`)) return;
      delete S.customExercises[id];
      save();
      break;
    }

    /* rest timer */
    case 'timer-start': startTimer(); return;
    case 'timer-stop': stopTimer(); return;
    case 'timer-adj': adjustTimer(+t.dataset.v); return;

    /* cardio */
    case 'cardio-start': {
      const type = $('#cardio-type').value;
      S.settings.lastCardio = type;
      startCardio(type);
      return;
    }
    case 'cardio-stop': openModal({ type: 'cardioStop' }); return;
    case 'cardio-discard':
      if (!confirm('Discard this cardio session without saving?')) return;
      S.activeCardio = null; save(); break;
    case 'cardio-del':
      if (!confirm('Delete this cardio entry?')) return;
      ensureDay(ui.date).cardio.splice(+t.dataset.k, 1); save(); break;

    /* plan */
    case 'preset-edit': ui.editPreset = t.dataset.id; window.scrollTo(0, 0); break;
    case 'preset-close': ui.editPreset = null; break;
    case 'preset-new': {
      const id = 'p_' + uid();
      S.presets[id] = { id, name: 'New Workout', items: [] };
      ui.editPreset = id;
      save();
      break;
    }
    case 'preset-dup': {
      const src = S.presets[t.dataset.id];
      const id = 'p_' + uid();
      S.presets[id] = { id, name: src.name + ' (copy)', items: JSON.parse(JSON.stringify(src.items)) };
      ui.editPreset = id;
      save();
      toast('Preset duplicated');
      break;
    }
    case 'preset-del': {
      const id = t.dataset.id;
      if (!confirm(`Delete preset “${S.presets[id].name}”? Days scheduled with it become rest days. Logged workouts stay.`)) return;
      delete S.presets[id];
      Object.keys(S.schedule).forEach((d) => { if (S.schedule[d] === id) S.schedule[d] = null; });
      ui.editPreset = null;
      save();
      break;
    }
    case 'pitem-up': {
      if (i === 0) return;
      const items = S.presets[ui.editPreset].items;
      [items[i - 1], items[i]] = [items[i], items[i - 1]];
      save();
      break;
    }
    case 'pitem-del': S.presets[ui.editPreset].items.splice(i, 1); save(); break;

    /* body / export / backup */
    case 'bw-del':
      if (!confirm('Delete this body-weight entry?')) return;
      delete S.bodyweight[t.dataset.date]; save(); break;
    case 'exp-quick': {
      const n = +t.dataset.n;
      ui.exportTo = todayStr();
      if (n) ui.exportFrom = addDays(todayStr(), -n + 1);
      else ui.exportFrom = [...Object.keys(S.logs), ...Object.keys(S.bodyweight)].sort()[0] || todayStr();
      break;
    }
    case 'export-xlsx': exportExcel(); return;
    case 'backup': {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const aEl = document.createElement('a');
      aEl.href = url; aEl.download = `gym-tracker-backup-${todayStr()}.json`;
      document.body.appendChild(aEl); aEl.click(); aEl.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    case 'reset':
      if (!confirm('Delete ALL workouts, presets and body-weight data on this device? This cannot be undone.')) return;
      if (!confirm('Are you really sure? Download a backup first if unsure.')) return;
      S = defaultState(); save(); toast('All data reset'); break;
    default: return;
  }
  render();
});

document.addEventListener('change', (ev) => {
  const t = ev.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;
  const i = +t.dataset.i, j = +t.dataset.j;
  switch (a) {
    case 'date-pick': if (t.value) { ui.date = t.value; render(); } return;
    case 'day-preset': {
      const date = t.dataset.date || ui.date;
      const pid = t.value || null;
      const log = getDay(date);
      const hasSets = log.exercises.some((e) => e.sets.some(setHasData));
      if (hasSets && !confirm('Switch workout? Exercises without logged sets will be replaced by the new preset; logged ones are kept.')) { render(); return; }
      const keep = log.exercises.filter((e) => e.sets.some(setHasData));
      const fresh = exercisesFromPreset(pid).filter((e) => !keep.some((k) => k.exId === e.exId));
      const L = ensureDay(date);
      L.presetId = pid;
      L.exercises = [...keep, ...fresh];
      save(); render();
      return;
    }
    case 'set-w':
    case 'set-r': {
      const log = ensureDay(ui.date);
      log.exercises[i].sets[j][a === 'set-w' ? 'w' : 'r'] = num(t.value);
      save();
      const sum = $('#day-summary');
      if (sum) sum.innerHTML = summaryHtml(daySummary(log));
      return;
    }
    case 'day-notes': ensureDay(ui.date).notes = t.value.trim(); save(); return;
    case 'schedule-set': S.schedule[t.dataset.d] = t.value || null; save(); render(); return;
    case 'preset-name': S.presets[ui.editPreset].name = t.value.trim() || 'Untitled'; save(); return;
    case 'pitem-sets': S.presets[ui.editPreset].items[i].sets = Math.max(1, Math.min(20, +t.value || 1)); save(); return;
    case 'pitem-reps': S.presets[ui.editPreset].items[i].reps = Math.max(1, +t.value || 1); save(); return;
    case 'progress-ex': ui.progressEx = t.value; render(); return;
    case 'progress-range': ui.progressRange = +t.value; render(); return;
    case 'exp-from': ui.exportFrom = t.value || ui.exportFrom; render(); return;
    case 'exp-to': ui.exportTo = t.value || ui.exportTo; render(); return;
    case 'set-rest': S.settings.restSeconds = Math.max(10, Math.min(600, +t.value || 90)); save(); return;
    case 'set-flag': S.settings[t.dataset.k] = t.checked; save(); return;
    case 'swap-preset': ui.modal.alsoPreset = t.checked; return;
    case 'custom-equip': ui.modal.equipment = t.value; return;
    case 'custom-sec': ui.modal.unit = t.checked ? 'sec' : 'reps'; return;
    case 'restore': {
      const f = t.files[0];
      if (!f) return;
      f.text().then((txt) => {
        const data = JSON.parse(txt);
        if (!data || typeof data !== 'object' || !data.logs || !data.presets) throw new Error('bad file');
        if (!confirm('Replace ALL data on this device with the backup?')) return;
        S = migrate(data);
        save(); render(); toast('Backup restored ✅');
      }).catch(() => toast('That file is not a valid Gym Tracker backup.'));
      return;
    }
    default:
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target.closest('[data-action]');
  if (!t) return;
  if (t.dataset.action === 'pick-search') { ui.modal.q = t.value; ui.modal.focus = true; renderModal(); }
  if (t.dataset.action === 'custom-name') ui.modal.name = t.value;
});

document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('form[data-action]');
  if (!f) return;
  ev.preventDefault();
  const fd = Object.fromEntries(new FormData(f));
  switch (f.dataset.action) {
    case 'cardio-add': {
      if (!fd.min && !fd.km && !fd.steps) { toast('Enter minutes, distance or steps'); return; }
      let start = null;
      if (fd.time) { const [h, mi] = fd.time.split(':').map(Number); const d = parseYmd(ui.date); d.setHours(h, mi, 0, 0); start = d.getTime(); }
      const min = num(fd.min);
      ensureDay(ui.date).cardio.push({ id: uid(), type: fd.type, min, km: num(fd.km), steps: num(fd.steps), kcal: num(fd.kcal), start, end: start && min ? start + min * 60000 : null });
      S.settings.lastCardio = fd.type;
      save(); render(); toast('Cardio logged');
      return;
    }
    case 'cardio-save': {
      const c = S.activeCardio;
      if (!c) { closeModal(); return; }
      const end = Date.now();
      ensureDay(c.date).cardio.push({ id: uid(), type: c.type, min: num(fd.min) || round1((end - c.start) / 60000), km: num(fd.km), steps: num(fd.steps), kcal: num(fd.kcal), start: c.start, end });
      S.activeCardio = null;
      ui.date = c.date;
      save(); closeModal(); render(); toast('Cardio saved ✅');
      return;
    }
    case 'bw-add': {
      const kg = round1(+fd.kg);
      if (!fd.date || !(kg > 0)) return;
      S.bodyweight[fd.date] = kg;
      save(); render(); toast(`Saved ${kg} kg`);
      return;
    }
    case 'custom-save': {
      const m = ui.modal;
      const name = (m.name || fd.name || '').trim();
      if (!name) { toast('Give it a name'); return; }
      if (!m.primary.length) { toast('Pick at least one target muscle'); return; }
      const id = 'c_' + uid();
      S.customExercises[id] = { id, name, equipment: fd.equipment || m.equipment, primary: m.primary, secondary: m.secondary, unit: m.unit, custom: true };
      save();
      toast(`Created ${name}`);
      if (m.prev) { ui.modal = m.prev; pickExercise(id); } else { closeModal(); render(); }
      return;
    }
    default:
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.modal && ui.modal.type !== 'summary') closeModal();
  if (ev.key === 'Enter' && ev.target.matches('table.sets input')) {
    ev.preventDefault();
    const inputs = [...document.querySelectorAll('table.sets input')];
    const k = inputs.indexOf(ev.target);
    ev.target.blur();
    if (inputs[k + 1]) inputs[k + 1].focus();
  }
});

/* keep "today" correct if the app stays open past midnight */
let lastToday = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || lastToday === todayStr()) return;
  if (ui.date === lastToday && !S.active) ui.date = todayStr();
  lastToday = todayStr();
  if (!ui.modal && document.activeElement?.tagName !== 'INPUT') render();
});

/* ---------- boot ---------- */
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
