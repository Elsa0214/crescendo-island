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
const gains = {};          // island id -> GainNode
const buffers = {};        // island id -> decoded audio
let current = null;
let started = false;

// Download and decode the loops (can happen before the click).
export async function load(onProgress) {
  let done = 0;
  await Promise.all(ISLAND_IDS.map(async id => {
    try {
      const res = await fetch(`music/${id}.wav`);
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
    g.connect(master);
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

let muted = false;
export function toggleMute() {
  muted = !muted;
  const now = ctx.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(master.gain.value, now);
  master.gain.linearRampToValueAtTime(muted ? 0 : 1, now + 0.3);
  return muted;
}

// Volume levels for the tests / debugging.
export const levels = () => Object.fromEntries(Object.entries(gains).map(([k, g]) => [k, +g.gain.value.toFixed(2)]));
