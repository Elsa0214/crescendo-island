// Study timer (the "Pomodoro" method): focus for 25 minutes, then a 5-minute
// break, then focus again. Lumi's islands become a calm place to study.
//
// The time is calculated from the clock (Date.now()), not by counting frames,
// so it stays correct even when the tab is in the background. The time left
// also shows in the browser tab title. Finished focus sessions are saved in
// the browser (localStorage), so "today" survives a page reload.

const $ = s => document.querySelector(s);
const PRESETS = [[25, 5], [50, 10], [15, 3]];      // [focus, break] in minutes
const KEY = 'crescendo-study';

let preset = 0;
let mode = 'focus';            // 'focus' or 'break'
let running = false;
let endAt = 0;                 // clock time (ms) when the current part ends, while running
let left = PRESETS[0][0] * 60000;   // ms left, while paused
let hooks = {};

const minutes = () => PRESETS[preset][mode === 'focus' ? 0 : 1];
const today = () => new Date().toISOString().slice(0, 10);

function loadStats() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.date === today()) return s;
  } catch { /* broken or missing: start fresh */ }
  return { date: today(), sessions: 0, minutes: 0 };
}
function saveStats(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const fmt = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function draw() {
  const ms = running ? endAt - Date.now() : left;
  const total = minutes() * 60000;
  $('#t-time').textContent = fmt(ms);
  $('#t-mode').textContent = mode === 'focus' ? '📚 Focus' : '☕ Break';
  $('#t-bar i').style.width = `${100 * (1 - Math.max(0, ms) / total)}%`;
  $('#t-play').textContent = running ? '⏸' : '▶';
  $('#timer').classList.toggle('break', mode === 'break');
  $('#timer').classList.toggle('running', running);
  document.querySelectorAll('#t-presets button').forEach((b, k) => b.classList.toggle('on', k === preset));
  const st = loadStats();
  $('#t-stats').textContent = `🍅 ${st.sessions} today · ${st.minutes} min`;
  document.title = running ? `${fmt(ms)} ${mode === 'focus' ? '📚' : '☕'} Crescendo Island` : 'Crescendo Island';
}

function setMode(m, autoStart) {
  mode = m;
  left = minutes() * 60000;
  running = autoStart;
  endAt = Date.now() + left;
  draw();
}

function tick() {
  if (running && Date.now() >= endAt) {
    if (mode === 'focus') {
      const st = loadStats();
      st.sessions += 1;
      st.minutes += minutes();
      saveStats(st);
      setMode('break', true);           // the break starts by itself
      hooks.onFocusEnd?.(PRESETS[preset][1]);
    } else {
      setMode('focus', false);          // the next focus waits until you press ▶
      hooks.onBreakEnd?.();
    }
  }
  draw();
}

export function toggle() {
  if (running) { left = endAt - Date.now(); running = false; }
  else { endAt = Date.now() + left; running = true; }
  draw();
}
export function reset() { setMode('focus', false); }
export function skip() { endAt = Date.now(); running = true; tick(); }   // finish this part now

export function setup(callbacks) {
  hooks = callbacks;
  $('#t-play').onclick = toggle;
  $('#t-reset').onclick = reset;
  $('#t-skip').onclick = skip;
  document.querySelectorAll('#t-presets button').forEach((b, k) => {
    b.onclick = () => { preset = k; setMode('focus', false); };
  });
  setInterval(tick, 250);
  draw();
}

// For tests: the timer's current state.
export const state = () => ({ mode, running, preset, left: running ? endAt - Date.now() : left });
