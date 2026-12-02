// Music that follows you, with the Web Audio API.
//
// All five loops start at the same moment and keep playing; only their
// volumes change. Arriving on an island fades its loop up to full over
// 2 seconds and the others down to silence. Browsers only allow sound after a
// click, so start() is called from the "Tap to start" button.

export const ISLAND_IDS = ['cafe', 'pianobar', 'beach', 'hill', 'lighthouse'];
const FADE = 2.0;          // seconds
const ctx = new (window.AudioContext || window.webkitAudioContext)();
const master = ctx.createGain();
master.connect(ctx.destination);
// The island loops go through their own volume knob ("musicBus"), so you can
// turn the background music off and still play notes / hear the timer chime.
const musicBus = ctx.createGain();
musicBus.connect(master);
const gains = {};          // island id -> GainNode
const buffers = {};        // island id -> decoded audio
let current = null;
let started = false;

// Download and decode the loops (can happen before the click).
export async function load(onProgress) {
  let done = 0;
  await Promise.all(ISLAND_IDS.map(async id => {
    try {
      const res = await fetch(`music/${id}.wav`, { cache: 'no-cache' });   // always the newest loop
      buffers[id] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch (e) {
      console.warn('no music for', id, e);     // the game still works, just quieter
    }
    onProgress?.(++done / ISLAND_IDS.length);
  }));
}

export async function start() {
  if (started) return;
  started = true;
  await ctx.resume();
  const when = ctx.currentTime + 0.1;
  for (const id of ISLAND_IDS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(musicBus);
    gains[id] = g;
    if (!buffers[id]) continue;
    const src = ctx.createBufferSource();
    src.buffer = buffers[id];
    src.loop = true;
    src.connect(g);
    src.start(when);
  }
  if (current) setIsland(current, true);
}

// Crossfade to an island's music.
export function setIsland(id, force = false) {
  if (id === current && !force) return;
  current = id;
  if (!started) return;
  const now = ctx.currentTime;
  for (const [gid, g] of Object.entries(gains)) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(gid === id ? 1 : 0, now + FADE);
  }
}

// Background music on/off. Your own notes, jingles and the timer chime keep playing.
let muted = false;
export function toggleMute() {
  muted = !muted;
  const now = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setValueAtTime(musicBus.gain.value, now);
  musicBus.gain.linearRampToValueAtTime(muted ? 0 : 1, now + 0.3);
  return muted;
}

// ---------- Lumi's keytar: play along live ----------
// Same instruments as the Python renderer, made from a few sine waves
// ("partials": [frequency ratio, loudness, how fast it fades]).
const INSTRUMENTS = {
  rhodes:   [[1, 1, 1.6], [2, 0.35, 3.5], [3, 0.12, 6]],
  grand:    [[1, 1, 1.1], [2, 0.5, 2.6], [3, 0.25, 3.6], [4, 0.12, 5]],
  pluck:    [[1, 1, 4.5], [2, 0.6, 8.5], [3, 0.3, 11.5]],
  marimba:  [[1, 1, 5], [3.9, 0.35, 18], [9.2, 0.15, 30]],
  musicbox: [[1, 1, 2.6], [3, 0.45, 5.6], [5.4, 0.2, 8.6]],
  bell:     [[1, 1, 0.9], [2.76, 0.5, 1.8], [5.4, 0.25, 3], [8.9, 0.12, 5]],
};
// Keys A S D F G H J K = C D E F G A B C (one octave of the C major scale).
// All island songs are in C major / A minor, so these notes fit every song.
const PENTA = [0, 2, 4, 5, 7, 9, 11, 12];
const OCTAVE = { hill: 12, beach: 0, lighthouse: -12, pianobar: 0, cafe: 0 };
const keys = ctx.createGain();
keys.gain.value = 0.35;
keys.connect(master);

function pluck(midi, lead, when, vel = 1) {
  const f = 440 * 2 ** ((midi - 69) / 12);
  for (const [ratio, amp, decay] of INSTRUMENTS[lead] || INSTRUMENTS.rhodes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = f * ratio;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(amp * vel * 0.5, when + 0.005);
    g.gain.setTargetAtTime(0, when + 0.005, 1 / decay);
    osc.connect(g).connect(keys);
    osc.start(when);
    osc.stop(when + Math.min(6, 5 / decay + 0.2));
  }
}

// Key 0..7 -> one note of the scale, in the island's instrument.
export function playNote(i, island, lead) {
  if (!started) return;
  pluck(72 + (OCTAVE[island] || 0) + PENTA[i % PENTA.length], lead, ctx.currentTime);
}

// A little rising "hop" melody while Lumi travels.
export function jingle(island, lead) {
  if (!started) return;
  const base = 72 + (OCTAVE[island] || 0);
  [0, 4, 7, 12, 16].forEach((st, k) => pluck(base + st, lead, ctx.currentTime + k * 0.11, 0.6));
}

// Study timer chime: bells going up (break!) or down (back to focus).
export function chime(up = true) {
  if (!started) return;
  const notes = up ? [72, 76, 79, 84] : [84, 79, 76, 72];
  notes.forEach((m, k) => pluck(m, 'bell', ctx.currentTime + k * 0.22, 0.9));
}

// Everything you hear, as a stream (used to record the demo video with sound).
export function recordingStream() {
  const dest = ctx.createMediaStreamDestination();
  master.connect(dest);
  return dest.stream;
}

// Volume levels for the tests / debugging.
export const levels = () => Object.fromEntries(Object.entries(gains).map(([k, g]) => [k, +g.gain.value.toFixed(2)]));
