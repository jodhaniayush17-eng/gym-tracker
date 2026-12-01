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
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (v === '' || v === null || v === undefined || isNaN(+v) ? '' : +v);
const round1 = (n) => Math.round(n * 10) / 10;
const uid = () => Math.random().toString(36).slice(2, 9);
const e1rm = (w, r) => (w > 0 && r > 0 ? round1(r === 1 ? w : w * (1 + r / 30)) : 0);
const fmtNum = (n) => (n >= 1000 ? n.toLocaleString() : String(round1(n)));

/* ---------- state ---------- */
const KEY = 'gymtracker.v1';

function defaultState() {
  return {
    version: 1,
    settings: { restSeconds: 90, sound: true, vibrate: true, autoTimer: true },
    customExercises: {},
    presets: JSON.parse(JSON.stringify(DEFAULT_PRESETS)),
    schedule: { ...DEFAULT_SCHEDULE },
    logs: {},        // 'YYYY-MM-DD' -> { presetId, exercises:[{exId, target:{sets,reps}, sets:[{w,r,done}]}], cardio:[], notes }
    bodyweight: {},  // 'YYYY-MM-DD' -> kg
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    const d = defaultState();
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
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
  tab: 'today',
  date: todayStr(),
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

/* Returns the stored log or a virtual one built from the plan (not saved until edited). */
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
  return S.logs[date];
}

const setHasData = (s) => num(s.w) !== '' || num(s.r) !== '';
const setCounts = (s) => s.done || (num(s.r) !== '' && +s.r > 0);

function dayHasData(log) {
  if (!log) return false;
  return log.exercises.some((e) => e.sets.some(setHasData)) || (log.cardio || []).length > 0 || !!log.notes;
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
  return {
    exercises, sets, reps, volume: round1(volume),
    cardioMin: round1(cardio.reduce((a, c) => a + (+c.min || 0), 0)),
    cardioKm: round1(cardio.reduce((a, c) => a + (+c.km || 0), 0)),
    steps: cardio.reduce((a, c) => a + (+c.steps || 0), 0),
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

function openModal(ctx) {
  ui.modal = ctx;
  renderModal();
}
function closeModal() {
  ui.modal = null;
  $('#modal').classList.add('hidden');
  $('#modal').innerHTML = '';
}

/* ---------- rest timer ---------- */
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
  // unlock audio on a user gesture so the end beep can play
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

/* ---------- render: shell ---------- */
function render() {
  document.querySelectorAll('.bottomnav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const views = { today: viewToday, plan: viewPlan, progress: viewProgress, body: viewBody, more: viewMore };
  $('#main').innerHTML = views[ui.tab]();
  if (ui.modal) renderModal();
}

/* ---------- view: today ---------- */
function viewToday() {
  const date = ui.date;
  const log = getDay(date);
  const presetOptions = [`<option value="">Rest Day</option>`]
    .concat(Object.values(S.presets).map((p) => `<option value="${esc(p.id)}" ${p.id === log.presetId ? 'selected' : ''}>${esc(p.name)}</option>`))
    .join('');
  const scheduled = S.schedule[weekdayOf(date)];
  const isToday = date === todayStr();
  const { primary, secondary } = musclesFor(log.exercises.map((e) => e.exId));
  const sum = daySummary(log);

  const exCards = log.exercises.map((e, i) => exerciseCard(e, i, date)).join('');

  return `
  <section class="datebar">
    <button class="icon" data-action="day-prev" aria-label="Previous day">‹</button>
    <div class="datebox">
      <input type="date" id="date-input" value="${date}" data-action="date-pick">
      <div class="datelabel">${isToday ? 'Today · ' : ''}${WEEKDAYS[weekdayOf(date)]}</div>
    </div>
    <button class="icon" data-action="day-next" aria-label="Next day">›</button>
    ${isToday ? '' : '<button class="chip" data-action="day-today">Today</button>'}
  </section>

  <section class="card">
    <div class="row between wrap">
      <label class="field grow">
        <span>Workout</span>
        <select data-action="day-preset">${presetOptions}</select>
      </label>
      ${log.presetId !== scheduled && (scheduled || log.presetId) ? `<div class="muted small">Scheduled: ${esc(presetName(scheduled))}</div>` : ''}
    </div>
    <div class="map-wrap">
      ${ANATOMY.svg(primary, secondary)}
      <div class="map-side">
        <div class="legend"><span class="key hit"><i></i>Target</span><span class="key sec"><i></i>Assisting</span></div>
        <div class="chips">${primary.map((m) => `<span class="tag hit">${MUSCLES[m]}</span>`).join('')}${secondary.map((m) => `<span class="tag sec">${MUSCLES[m]}</span>`).join('')}</div>
        ${!log.exercises.length ? `<p class="muted">${log.presetId ? 'No exercises yet.' : 'Rest day 😴 — log cardio/steps below, or pick a workout above.'}</p>` : ''}
        <div class="stats" id="day-summary">${summaryHtml(sum)}</div>
      </div>
    </div>
  </section>

  ${exCards}

  <div class="row gap">
    <button class="btn" data-action="open-add-ex" data-ctx="day">＋ Add exercise</button>
    <button class="btn ghost" data-action="timer-start">⏱ Rest timer (${S.settings.restSeconds}s)</button>
  </div>

  ${cardioCard(log)}

  <section class="card">
    <h3>Notes</h3>
    <textarea data-action="day-notes" rows="2" placeholder="How did it feel? Energy, sleep, pain…">${esc(log.notes || '')}</textarea>
  </section>`;
}

function summaryHtml(sum) {
  return `
    <div><b>${sum.sets}</b><span>sets</span></div>
    <div><b>${fmtNum(sum.volume)}</b><span>kg volume</span></div>
    <div><b>${sum.cardioMin}</b><span>cardio min</span></div>
    <div><b>${sum.steps.toLocaleString()}</b><span>steps</span></div>`;
}

function exerciseCard(e, i, date) {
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
  <section class="card excard">
    <div class="row between">
      <div>
        <h3 class="exname">${esc(info.name)}</h3>
        <div class="muted small">${EQUIPMENT[info.equipment] || ''} · ${esc(musclesText(info))}${e.target ? ` · target ${e.target.sets}×${e.target.reps}${isSec ? 's' : ''}` : ''}</div>
        ${best ? `<div class="pr small">🏆 PR ${best.w}kg × ${best.r}${isSec ? 's' : ''} · e1RM ${best.e1rm}kg</div>` : ''}
      </div>
      <div class="row gap-s">
        <button class="icon" data-action="ex-up" data-i="${i}" title="Move up" aria-label="Move up">↑</button>
        <button class="icon" data-action="swap-ex" data-ctx="day" data-i="${i}" title="Swap (machine busy?)" aria-label="Swap exercise">⇄</button>
        <button class="icon" data-action="ex-del" data-i="${i}" title="Remove" aria-label="Remove exercise">🗑</button>
      </div>
    </div>
    <table class="sets">
      <thead><tr><th>Set</th><th>Last time</th><th>kg</th><th>${isSec ? 'Sec' : 'Reps'}</th><th></th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <button class="btn small ghost" data-action="set-add" data-i="${i}">＋ Add set</button>
  </section>`;
}

function cardioCard(log) {
  const list = (log.cardio || []).map((c, k) => `
    <tr>
      <td>${esc(c.type)}</td><td>${c.min || '—'}</td><td>${c.km || '—'}</td><td>${c.steps ? (+c.steps).toLocaleString() : '—'}</td><td>${c.kcal || '—'}</td>
      <td><button class="icon small" data-action="cardio-del" data-k="${k}" aria-label="Delete">✕</button></td>
    </tr>`).join('');
  return `
  <section class="card">
    <h3>🏃 Cardio &amp; steps</h3>
    ${list ? `<table class="sets cardio"><thead><tr><th>Type</th><th>Min</th><th>km</th><th>Steps</th><th>kcal</th><th></th></tr></thead><tbody>${list}</tbody></table>` : ''}
    <form class="cardio-form" data-action="cardio-add">
      <select name="type">${CARDIO_TYPES.map((t) => `<option>${t}</option>`).join('')}</select>
      <input name="min" type="number" inputmode="decimal" step="any" min="0" placeholder="Time (min)">
      <input name="km" type="number" inputmode="decimal" step="any" min="0" placeholder="Distance (km)">
      <input name="steps" type="number" inputmode="numeric" step="1" min="0" placeholder="Steps">
      <input name="kcal" type="number" inputmode="numeric" step="1" min="0" placeholder="kcal (opt.)">
      <button class="btn" type="submit">Add</button>
    </form>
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

/* ---------- view: plan ---------- */
function viewPlan() {
  if (ui.editPreset && S.presets[ui.editPreset]) return viewPresetEditor(S.presets[ui.editPreset]);
  ui.editPreset = null;
  const presetOpts = (sel) => [`<option value="">Rest Day</option>`]
    .concat(Object.values(S.presets).map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`)).join('');
  const order = [1, 2, 3, 4, 5, 6, 0];
  const week = order.map((d) => `
    <div class="weekrow ${d === new Date().getDay() ? 'now' : ''}">
      <span class="wd">${WEEKDAYS[d].slice(0, 3)}</span>
      <select data-action="schedule-set" data-d="${d}">${presetOpts(S.schedule[d])}</select>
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
    <p class="muted small">Each day loads its workout automatically on the Today tab.</p>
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
    <h3>Exercises</h3>
    <div class="pitems">${items || '<p class="muted">Add exercises below.</p>'}</div>
    <button class="btn" data-action="open-add-ex" data-ctx="preset">＋ Add exercise</button>
  </section>`;
}

/* ---------- view: progress ---------- */
function viewProgress() {
  const prs = allPRs();
  const withData = prs.map((p) => p.exId);
  if (!ui.progressEx || !withData.includes(ui.progressEx)) ui.progressEx = withData[0] || null;

  const since = ui.progressRange ? addDays(todayStr(), -ui.progressRange + 1) : '0000-00-00';
  const dates = Object.keys(S.logs).sort();
  const sessions = dates.filter((d) => S.logs[d].exercises.some((e) => e.sets.some(setCounts)));

  // weekly stats
  const wkStart = addDays(todayStr(), -6), moStart = addDays(todayStr(), -29);
  const wk = sessions.filter((d) => d >= wkStart).length;
  const mo = sessions.filter((d) => d >= moStart).length;
  const moVol = dates.filter((d) => d >= moStart).reduce((a, d) => a + daySummary(S.logs[d]).volume, 0);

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

  // steps (last 14 days)
  const stepPts = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(todayStr(), i - 13);
    return { x: d, y: S.logs[d] ? daySummary(S.logs[d]).steps : 0 };
  });
  const cardio30 = dates.filter((d) => d >= moStart).map((d) => daySummary(S.logs[d]));
  const c30 = cardio30.reduce((a, s) => ({ min: a.min + s.cardioMin, km: a.km + s.cardioKm, steps: a.steps + s.steps }), { min: 0, km: 0, steps: 0 });

  const recent = [...dates].reverse().filter((d) => dayHasData(S.logs[d])).slice(0, 12).map((d) => {
    const s = daySummary(S.logs[d]);
    return `<button class="hist" data-action="goto-day" data-date="${d}">
      <span><b>${prettyDate(d)}</b><br><span class="muted small">${esc(presetName(S.logs[d].presetId))}</span></span>
      <span class="muted small">${s.sets} sets · ${fmtNum(s.volume)} kg${s.cardioMin ? ` · ${s.cardioMin} min cardio` : ''}${s.steps ? ` · ${s.steps.toLocaleString()} steps` : ''}</span>
    </button>`;
  }).join('');

  const prRows = prs.map((p) => `<tr><td>${esc(ex(p.exId).name)}</td><td>${p.maxW}×${p.maxWReps}</td><td>${p.bestE1 || '—'}</td><td class="muted">${p.maxWDate}</td></tr>`).join('');

  return `
  <section class="card">
    <div class="stats">
      <div><b>${wk}</b><span>workouts (7d)</span></div>
      <div><b>${mo}</b><span>workouts (30d)</span></div>
      <div><b>${fmtNum(round1(moVol))}</b><span>kg lifted (30d)</span></div>
      <div><b>${sessions.length}</b><span>total sessions</span></div>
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
    <h3>🏃 Cardio (last 30 days)</h3>
    <div class="stats">
      <div><b>${round1(c30.min)}</b><span>minutes</span></div>
      <div><b>${round1(c30.km)}</b><span>km</span></div>
      <div><b>${c30.steps.toLocaleString()}</b><span>steps</span></div>
    </div>
    <div class="muted small">Steps — last 14 days</div>
    ${CHARTS.bars(stepPts)}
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

/* ---------- view: body weight ---------- */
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

/* ---------- view: export & settings ---------- */
function rangeData(from, to) {
  const days = Object.keys(S.logs).filter((d) => d >= from && d <= to && dayHasData(S.logs[d])).sort();
  const bw = Object.keys(S.bodyweight).filter((d) => d >= from && d <= to).sort();
  let sets = 0;
  days.forEach((d) => { sets += daySummary(S.logs[d]).sets; });
  return { days, bw, sets };
}

function viewMore() {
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
    <p class="muted small">In range: <b>${r.days.length}</b> logged days · <b>${r.sets}</b> sets · <b>${r.bw.length}</b> body-weight entries</p>
    <button class="btn big" data-action="export-xlsx">⬇ Export Excel (.xlsx)</button>
    <p class="muted small">Sheets: Workout Log · Daily Summary · Cardio · Body Weight · PRs</p>
  </section>

  <section class="card">
    <h3>⚙️ Settings</h3>
    <label class="field"><span>Default rest time (seconds)</span><input type="number" min="10" max="600" step="5" value="${S.settings.restSeconds}" data-action="set-rest"></label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="autoTimer" ${S.settings.autoTimer ? 'checked' : ''}> Start rest timer when I tick a set</label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="sound" ${S.settings.sound ? 'checked' : ''}> Beep when rest is over</label>
    <label class="toggle"><input type="checkbox" data-action="set-flag" data-k="vibrate" ${S.settings.vibrate ? 'checked' : ''}> Vibrate when rest is over (phones)</label>
  </section>

  <section class="card">
    <h3>💾 Backup</h3>
    <p class="muted small">Your data is stored only in this browser. Download a backup regularly, and use Restore to move data to another phone or PC.</p>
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
  const log = [['Date', 'Day', 'Workout', 'Exercise', 'Equipment', 'Target Muscles', 'Set', 'Weight (kg)', 'Reps / Sec', 'Volume (kg)', 'Est. 1RM (kg)', 'Completed']];
  const summary = [['Date', 'Day', 'Workout', 'Exercises', 'Sets', 'Total Reps', 'Volume (kg)', 'Cardio (min)', 'Distance (km)', 'Steps', 'Body Weight (kg)', 'Notes']];
  const cardio = [['Date', 'Day', 'Type', 'Duration (min)', 'Distance (km)', 'Steps', 'Calories (kcal)', 'Pace (min/km)']];

  days.forEach((d) => {
    const L = S.logs[d];
    L.exercises.forEach((e) => {
      const info = ex(e.exId);
      e.sets.forEach((s, j) => {
        if (!setHasData(s)) return;
        const w = num(s.w), r = num(s.r);
        const isSec = info.unit === 'sec';
        log.push([d, wd(d), presetName(L.presetId), info.name, EQUIPMENT[info.equipment], musclesText(info), j + 1,
          w === '' ? 0 : w, r === '' ? 0 : r, isSec ? 0 : round1((+w || 0) * (+r || 0)), isSec ? '' : e1rm(+w || 0, +r || 0) || '', s.done ? 'Yes' : 'No']);
      });
    });
    (L.cardio || []).forEach((c) => {
      const pace = c.min && c.km ? round1(c.min / c.km) : '';
      cardio.push([d, wd(d), c.type, num(c.min), num(c.km), num(c.steps), num(c.kcal), pace]);
    });
    const s = daySummary(L);
    summary.push([d, wd(d), presetName(L.presetId), s.exercises, s.sets, s.reps, s.volume, s.cardioMin, s.cardioKm, s.steps, S.bodyweight[d] ?? '', L.notes || '']);
  });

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
  add(log, 'Workout Log', [12, 11, 16, 28, 11, 26, 5, 11, 10, 12, 13, 10]);
  add(summary, 'Daily Summary', [12, 11, 16, 10, 6, 10, 12, 12, 13, 9, 16, 40]);
  add(cardio, 'Cardio', [12, 11, 18, 14, 13, 9, 14, 13]);
  add(bwRows, 'Body Weight', [12, 11, 12, 12]);
  add(prRows, 'PRs', [28, 13, 15, 12, 18, 12, 10, 9]);

  XLSX.writeFile(wb, `GymLog_${from}_to_${to}.xlsx`);
  toast('Excel file downloaded ✅');
}

/* ---------- modal ---------- */
function renderModal() {
  const m = ui.modal;
  if (!m) return;
  const el = $('#modal');
  el.classList.remove('hidden');
  let body = '';
  if (m.type === 'add' || m.type === 'swap') body = modalPicker(m);
  else if (m.type === 'custom') body = modalCustom(m);
  el.innerHTML = `<div class="sheet">${body}</div>`;
  const search = $('#pick-search');
  if (search && m.focus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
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
document.addEventListener('click', (ev) => {
  const nav = ev.target.closest('.bottomnav button');
  if (nav) {
    ui.tab = nav.dataset.tab;
    if (ui.tab !== 'plan') ui.editPreset = null;
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (ev.target.id === 'modal') { closeModal(); return; }
  const t = ev.target.closest('[data-action]');
  if (!t || t.tagName === 'FORM' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'button')) return;
  const a = t.dataset.action;
  const i = +t.dataset.i, j = +t.dataset.j;

  switch (a) {
    case 'day-prev': ui.date = addDays(ui.date, -1); break;
    case 'day-next': ui.date = addDays(ui.date, 1); break;
    case 'day-today': ui.date = todayStr(); break;
    case 'set-done': {
      const log = ensureDay(ui.date);
      const e = log.exercises[i], s = e.sets[j];
      if (!s.done) {
        // fill blanks from placeholders (last time / target)
        const row = t.closest('tr');
        const [wIn, rIn] = row.querySelectorAll('input');
        if (s.w === '' && wIn.placeholder !== '') s.w = +wIn.placeholder;
        if (s.r === '' && rIn.placeholder !== '') s.r = +rIn.placeholder;
        if (s.r === '' || s.r === 0) { toast('Enter reps first'); rIn.focus(); return; }
        s.done = true;
        if (S.settings.autoTimer) startTimer();
      } else s.done = false;
      save();
      break;
    }
    case 'set-add': {
      const log = ensureDay(ui.date);
      const sets = log.exercises[i].sets;
      const prev = sets[sets.length - 1];
      sets.push({ w: prev ? prev.w : '', r: '', done: false });
      save();
      break;
    }
    case 'set-del': {
      const log = ensureDay(ui.date);
      log.exercises[i].sets.splice(j, 1);
      save();
      break;
    }
    case 'ex-del': {
      const log = ensureDay(ui.date);
      const e = log.exercises[i];
      if (e.sets.some(setHasData) && !confirm(`Remove ${ex(e.exId).name} and its logged sets?`)) return;
      log.exercises.splice(i, 1);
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
    case 'swap-preset': return;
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
    case 'timer-start': startTimer(); return;
    case 'timer-stop': stopTimer(); return;
    case 'timer-adj': adjustTimer(+t.dataset.v); return;
    case 'cardio-del': {
      ensureDay(ui.date).cardio.splice(+t.dataset.k, 1);
      save();
      break;
    }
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
    case 'goto-day': ui.date = t.dataset.date; ui.tab = 'today'; window.scrollTo(0, 0); break;
    case 'bw-del':
      if (!confirm('Delete this body-weight entry?')) return;
      delete S.bodyweight[t.dataset.date]; save(); break;
    case 'exp-quick': {
      const n = +t.dataset.n;
      ui.exportTo = todayStr();
      if (n) ui.exportFrom = addDays(todayStr(), -n + 1);
      else {
        const first = [...Object.keys(S.logs), ...Object.keys(S.bodyweight)].sort()[0];
        ui.exportFrom = first || todayStr();
      }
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
      const pid = t.value || null;
      const log = getDay(ui.date);
      const hasSets = log.exercises.some((e) => e.sets.some(setHasData));
      if (hasSets && !confirm('Switch workout? Exercises without logged sets will be replaced by the new preset; logged ones are kept.')) { render(); return; }
      const keep = log.exercises.filter((e) => e.sets.some(setHasData));
      const fresh = exercisesFromPreset(pid).filter((e) => !keep.some((k) => k.exId === e.exId));
      const L = ensureDay(ui.date);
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
        const d = defaultState();
        S = { ...d, ...data, settings: { ...d.settings, ...(data.settings || {}) } };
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
      if (!fd.min && !fd.km && !fd.steps) { toast('Enter time, distance or steps'); return; }
      ensureDay(ui.date).cardio.push({ id: uid(), type: fd.type, min: num(fd.min), km: num(fd.km), steps: num(fd.steps), kcal: num(fd.kcal) });
      save(); render(); toast('Cardio logged');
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
  if (ev.key === 'Escape' && ui.modal) closeModal();
  // Enter in a set input jumps to the next input
  if (ev.key === 'Enter' && ev.target.matches('table.sets input')) {
    ev.preventDefault();
    const inputs = [...document.querySelectorAll('table.sets input')];
    const k = inputs.indexOf(ev.target);
    ev.target.blur();
    if (inputs[k + 1]) inputs[k + 1].focus();
  }
});

/* keep "Today" correct if the app stays open past midnight */
let lastToday = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || lastToday === todayStr()) return;
  if (ui.date === lastToday) ui.date = todayStr();
  lastToday = todayStr();
  if (!ui.modal && document.activeElement?.tagName !== 'INPUT') render();
});

/* ---------- boot ---------- */
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
