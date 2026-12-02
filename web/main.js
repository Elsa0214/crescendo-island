// Crescendo Island – the 3D scene: sky, five floating islands, camera,
// click-to-travel, Lumi and Mochi, day/night and the animation loop.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ISLANDS, R, buildIsland, buildLumi, buildMochi, mesh, setNightGlow } from './islands.js';
import * as music from './music.js';
import * as ui from './ui.js';
import * as timer from './timer.js';

// ---------- renderer, scene, camera ----------
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
if (!hasWebGL) { document.getElementById('fallback').style.display = 'grid'; throw new Error('no WebGL'); }

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));     // keeps old laptops smooth
renderer.setSize(innerWidth, innerHeight);
document.getElementById('scene').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, enablePan: false, minDistance: 4, maxDistance: 40,
                          minPolarAngle: 0.25, maxPolarAngle: 1.42, rotateSpeed: 0.6, zoomSpeed: 0.8 });

// ---------- light + sky (day and night colours, mixed by `night`) ----------
const hemi = new THREE.HemisphereLight(0xffffff, 0xcdbfe8, 1.6);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.5);
sun.position.set(8, 14, 10);
scene.add(hemi, sun);
const col = h => new THREE.Color(h);
const SKY = { day: [col('#a9b6ec'), col('#f3d6e8'), col('#fde9d6')], night: [col('#1f2456'), col('#4a3f78'), col('#7a5f8e')] };
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { top: { value: SKY.day[0].clone() }, mid: { value: SKY.day[1].clone() }, low: { value: SKY.day[2].clone() } },
  vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying float vY;
    void main(){ vec3 c = vY > 0.0 ? mix(mid, top, smoothstep(0.0, 0.6, vY)) : mix(mid, low, smoothstep(0.0, 0.5, -vY)); gl_FragColor = vec4(c, 1.0); }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), skyMat));

function radialTexture(inner, outer, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Stars (only visible at night)
const starPos = [];
for (let i = 0; i < 400; i++) {
  const th = Math.random() * Math.PI * 2, ph = Math.random() * 0.45 * Math.PI, r = 110;
  starPos.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) + 5, r * Math.sin(ph) * Math.sin(th));
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false,
                                           map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32) });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);
// Clouds
const cloudTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  [[70, 76, 42], [120, 60, 52], [175, 76, 40], [128, 86, 46]].forEach(([x, y, r]) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const clouds = new THREE.Group();
const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.65, depthWrite: false });
for (let i = 0; i < 14; i++) {
  const s = new THREE.Sprite(cloudMat);
  const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4, r = 26 + Math.random() * 26;
  s.position.set(Math.cos(a) * r, -6 + Math.random() * 14, Math.sin(a) * r);
  const k = 10 + Math.random() * 9; s.scale.set(k, k / 2, 1);
  clouds.add(s);
}
scene.add(clouds);
const sea = new THREE.Mesh(new THREE.CircleGeometry(36, 48),
  new THREE.MeshBasicMaterial({ map: radialTexture('rgba(190,214,245,0.75)', 'rgba(190,214,245,0)'), transparent: true, depthWrite: false }));
sea.rotation.x = -Math.PI / 2; sea.position.y = -7;
scene.add(sea);

// ---------- the five islands in a ring ----------
const RING = 9;
const islands = [];
const pickables = [];
ISLANDS.forEach((data, i) => {
  const angle = (i / ISLANDS.length) * Math.PI * 2;
  const base = new THREE.Vector3(Math.sin(angle) * RING, [0, 0.5, -0.3, 0.6, -0.1][i], Math.cos(angle) * RING);
  const built = buildIsland(data);
  built.group.position.copy(base);
  built.group.rotation.y = angle;               // its front (+Z) faces outwards
  scene.add(built.group);
  built.group.traverse(o => { if (o.isMesh) { o.userData.pick = { type: 'island', i }; pickables.push(o); } });
  built.radio.traverse(o => { if (o.isMesh) o.userData.pick = { type: 'radio', i }; });
  islands.push({ ...built, data, base, angle, dir: new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)), phase: i * 1.3 });
});
// Floating stepping stones between neighbouring islands (the way Lumi hops)
islands.forEach((a, i) => {
  const b = islands[(i + 1) % islands.length];
  for (let k = 1; k <= 3; k++) {
    const t = k / 4;
    const p = a.base.clone().lerp(b.base, t).multiplyScalar(1.04);
    const stone = mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.18, 8), k % 2 ? '#e8dcd0' : '#dcd0e8', p.x, p.y - 0.2 + Math.sin(t * Math.PI) * 0.4, p.z);
    stone.userData.bob = Math.random() * 6;
    scene.add(stone);
    a.stones = (a.stones || []).concat(stone);
  }
});

// ---------- Lumi and Mochi ----------
const lumi = buildLumi();
const mochi = buildMochi();
mochi.traverse(o => { if (o.isMesh) { o.userData.pick = { type: 'cat' }; pickables.push(o); } });
const MOCHI_OFFSET = new THREE.Vector3(0.55, 0, -0.05);
let current = 0;                  // island Lumi is on
let hop = null;                   // travelling animation
function place(obj, isl, offset = new THREE.Vector3()) {
  isl.group.add(obj);
  obj.position.copy(isl.spot).add(offset);
  obj.rotation.set(0, 0, 0);       // face outwards = towards the camera
}
place(lumi, islands[0]);
place(mochi, islands[0], MOCHI_OFFSET);

// ---------- camera views ----------
const OVERVIEW = { pos: new THREE.Vector3(0, 14, 26), target: new THREE.Vector3(0, 0, 0) };
function islandView(i) {
  const it = islands[i];
  return { pos: it.base.clone().addScaledVector(it.dir, 7.5).add(new THREE.Vector3(0, 3.6, 0)),
           target: it.base.clone().add(new THREE.Vector3(0, 0.7, 0)) };
}
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let flight = null;
function flyTo(v, dur = 1600) {
  controls.enabled = false;
  flight = { fromP: camera.position.clone(), toP: v.pos.clone(), fromT: controls.target.clone(), toT: v.target.clone(), t0: performance.now(), dur };
}
camera.position.copy(OVERVIEW.pos); controls.target.copy(OVERVIEW.target); controls.update();

// ---------- music info + arriving ----------
let info = {};
fetch('music/index.json').then(r => r.json()).then(j => { info = j; ui.nowPlaying(ISLANDS[current], info[ISLANDS[current].id]); }).catch(() => {});
function arrive(i) {
  const d = ISLANDS[i];
  music.setIsland(d.id);
  ui.nowPlaying(d, info[d.id]);
  ui.showCard(d, info[d.id]);
}

function travelTo(i) {
  if (hop || started === false) return;
  if (i === current) { flyTo(islandView(i)); ui.showCard(ISLANDS[i], info[ISLANDS[i].id]); return; }
  const from = new THREE.Vector3(), to = islands[i].group.localToWorld(islands[i].spot.clone());
  scene.attach(lumi); scene.attach(mochi);
  lumi.getWorldPosition(from);
  const mFrom = mochi.getWorldPosition(new THREE.Vector3());
  const mTo = islands[i].group.localToWorld(islands[i].spot.clone().add(MOCHI_OFFSET));
  hop = { i, from, to, mFrom, mTo, t0: performance.now(), dur: 1700 };
  lumi.lookAt(to.x, lumi.position.y, to.z);
  mochi.lookAt(mTo.x, mochi.position.y, mTo.z);
  ui.hideCard();
  flyTo(islandView(i), 1900);
  music.setIsland(ISLANDS[i].id);               // the crossfade starts while you travel
  music.jingle(ISLANDS[i].id, info[ISLANDS[i].id]?.lead);
}
function updateHop(now) {
  if (!hop) return;
  const arc = (a, b, k, height) => a.clone().lerp(b, k).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * height, 0));
  const k = Math.min(1, (now - hop.t0) / hop.dur);
  const km = Math.min(1, Math.max(0, (now - hop.t0 - 300) / hop.dur));     // Mochi follows a bit later
  lumi.position.copy(arc(hop.from, hop.to, ease(k), 3));
  lumi.rotation.x = Math.sin(k * Math.PI) * -0.3;
  mochi.position.copy(arc(hop.mFrom, hop.mTo, ease(km), 2.4));
  if (km >= 1) {
    const isl = islands[hop.i];
    place(lumi, isl); place(mochi, isl, MOCHI_OFFSET);
    current = hop.i;
    hop = null;
    arrive(current);
  }
}

// ---------- day / night ----------
let night = 0, nightTarget = 0;
function toggleNight() {
  nightTarget = nightTarget ? 0 : 1;
  document.getElementById('btn-night').textContent = nightTarget ? '☀️' : '🌙';
}
function updateNight(dt) {
  night += (nightTarget - night) * Math.min(1, dt * 1.5);
  ['top', 'mid', 'low'].forEach((u, k) => skyMat.uniforms[u].value.copy(SKY.day[k]).lerp(SKY.night[k], night));
  hemi.intensity = 1.6 - night * 0.9;
  sun.intensity = 1.5 - night * 1.1;
  starMat.opacity = night * 0.85;
  cloudMat.opacity = 0.65 - night * 0.4;
  setNightGlow(night);
}

// ---------- input ----------
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
const canvas = renderer.domElement;
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickables, false)[0];
  return hit ? hit.object.userData.pick : null;
}
let down = null;
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  if (!down) return;
  const click = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 600;
  down = null;
  if (!click) return;
  const p = pick(e);
  if (!p) return;
  if (p.type === 'cat') ui.openChat();
  else if (p.type === 'radio' && p.i === current) { ui.showCard(ISLANDS[current], info[ISLANDS[current].id]); }
  else travelTo(p.i);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  canvas.style.cursor = pick(e) ? 'pointer' : 'grab';
});

function postcard() {
  renderer.render(scene, camera);                // draw now, so the picture isn't empty
  ui.sendPostcard(canvas, ISLANDS[current], info[ISLANDS[current].id]);
}
function overview() { ui.hideCard(); flyTo(OVERVIEW); }
// Background music off/on. Your keytar notes and the timer chime still play.
function mute() {
  const off = music.toggleMute();
  document.getElementById('btn-mute').textContent = off ? '🔇' : '🎵';
  ui.toast(off ? '🔇 Background music off. Play your own notes with <kbd>A</kbd>–<kbd>K</kbd>!' : '🎵 Background music on', null, 2500);
}

// ---------- Lumi's keytar: A S D F G H J K = C D E F G A B C ----------
const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'];
const noteColours = ['#ef7b8f', '#f6b26b', '#ffd56b', '#86cfa7', '#7cc6e0', '#9f86d8', '#ef8fb1', '#5fb894'];
const floating = [];
let strum = 0;                                   // makes Lumi's keytar wiggle
function playKey(i) {
  const id = ISLANDS[current].id;
  music.playNote(i, id, info[id]?.lead);
  strum = 1;
  // A little note flies up from Lumi
  const n = new THREE.Group();
  n.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), noteColours[i]));
  n.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 4), noteColours[i], 0.06, 0.13, 0));
  lumi.getWorldPosition(n.position);
  n.position.y += 0.9;
  n.userData = { t0: performance.now(), dx: (i - 3.5) * 0.12 };
  scene.add(n);
  floating.push(n);
}
function updateFloating(now) {
  for (let k = floating.length - 1; k >= 0; k--) {
    const n = floating[k], age = (now - n.userData.t0) / 1000;
    n.position.y += 0.012;
    n.position.x += n.userData.dx * 0.01;
    n.rotation.z = Math.sin(age * 6) * 0.3;
    n.scale.setScalar(Math.max(0, 1 - age / 1.6));
    if (age > 1.6) { scene.remove(n); floating.splice(k, 1); }
  }
}

// ---------- 🎲 Surprise me: random island, like a roulette ----------
// The camera shows all islands, a golden light jumps from label to label,
// getting slower (with a "tick" note each time), stops on a random island
// (never the one you're on), and Lumi hops there.
let spinning = false;
function surprise() {
  if (spinning || hop || !started) return;
  spinning = true;
  overview();
  const n = ISLANDS.length;
  let chosen = Math.floor(Math.random() * (n - 1));
  if (chosen >= current) chosen += 1;                       // skip the current island
  const first = (current + 1) % n;
  const steps = 2 * n + ((chosen - first + n) % n) + 1;     // two full rounds, then land on `chosen`
  let step = 0, delay = 70;
  const tick = () => {
    const i = (first + step) % n;
    ui.spotlight(i);
    music.playNote(step % 8, ISLANDS[current].id, info[ISLANDS[current].id]?.lead);
    step += 1;
    if (step < steps) {
      delay *= 1.17;                                       // slow down like a wheel
      setTimeout(tick, delay);
    } else {
      setTimeout(() => {
        ui.spotlight(-1);
        spinning = false;
        ui.toast(`🎲 Lumi rolled the <b>${ISLANDS[chosen].emoji} ${ISLANDS[chosen].name}</b>!`, null, 2500);
        travelTo(chosen);
      }, 650);
    }
  };
  setTimeout(tick, 500);                                     // let the camera start moving first
}

window.addEventListener('keydown', e => {
  if (ui.chatOpen() || !started || spinning) return;
  const n = parseInt(e.key, 10);
  const key = KEYS.indexOf(e.key.toLowerCase());
  if (key >= 0 && !e.repeat && !hop) playKey(key);
  else if (n >= 1 && n <= ISLANDS.length) travelTo(n - 1);
  else if (e.key === 'r' || e.key === 'R') surprise();
  else if (e.key === 't' || e.key === 'T') timer.toggle();
  else if (e.key === 'Escape') overview();
  else if (e.key === 'p' || e.key === 'P') postcard();
  else if (e.key === 'n' || e.key === 'N') toggleNight();
  else if (e.key === 'm' || e.key === 'M') mute();
  else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); ui.openChat(); }
});
document.getElementById('btn-random').onclick = surprise;
document.getElementById('btn-overview').onclick = overview;
document.getElementById('btn-night').onclick = toggleNight;
document.getElementById('btn-mute').onclick = mute;
document.getElementById('btn-dj').onclick = () => ui.askDJ(ISLANDS[current], info[ISLANDS[current].id]);
document.getElementById('btn-postcard').onclick = postcard;
document.querySelector('#card .close').onclick = ui.hideCard;
ui.makeLabels(ISLANDS, i => started && travelTo(i));
ui.setupChat(() => ISLANDS[current].id);

// Study timer: when a focus session ends, a bell rings, Mochi tells you to
// rest, and Lumi rolls a new island for the break (new place, new music).
timer.setup({
  onFocusEnd(breakMin) {
    music.chime(true);
    ui.toast(`☕ Focus session done! Take a ${breakMin}-minute break.`, null, 6000);
    ui.sayMochi('Break time! Stretch with me, nya~ 🐾 Let\'s go somewhere new.');
    setTimeout(surprise, 1500);
  },
  onBreakEnd() {
    music.chime(false);
    ui.toast('📚 Break is over. Press ▶ (or <kbd>T</kbd>) when you\'re ready to focus again.', null, 8000);
    ui.sayMochi('Back to studying! I\'ll keep you company. 📖');
  },
});

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- start screen ----------
let started = false;
const startBtn = document.getElementById('btn-start');
ui.findServer();
music.load(p => { startBtn.textContent = `Loading music… ${Math.round(p * 100)}%`; }).then(() => {
  startBtn.textContent = 'Tap to start ♪';
  startBtn.disabled = false;
});
startBtn.onclick = async () => {
  started = true;
  document.getElementById('start').classList.add('gone');
  await music.start();
  flyTo(islandView(current), 2600);
  setTimeout(() => arrive(current), 1600);
};

// ---------- animation loop ----------
const tmp = new THREE.Vector3();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  islands.forEach(it => {
    it.group.position.y = it.base.y + Math.sin(t * 0.5 + it.phase) * 0.2;
    it.update(t, dt, night);
    (it.stones || []).forEach(s => { s.position.y += Math.sin(t + s.userData.bob) * 0.002; });
  });
  clouds.rotation.y += dt * 0.008;
  stars.rotation.y += dt * 0.004;
  updateNight(dt);
  updateHop(now);
  if (!hop) lumi.position.y = Math.abs(Math.sin(t * 2.2)) * 0.04 + strum * 0.06;   // happy little bounce
  if (!hop) lumi.rotation.z = Math.sin(t * 30) * 0.08 * strum;                       // keytar wiggle
  strum = Math.max(0, strum - dt * 4);
  updateFloating(now);
  mochi.userData.tail.rotation.y = Math.sin(t * 3) * 0.4;
  mochi.userData.head.rotation.z = Math.sin(t * 0.7) * 0.12;

  if (flight) {
    const k = ease(Math.min(1, (now - flight.t0) / flight.dur));
    camera.position.lerpVectors(flight.fromP, flight.toP, k);
    controls.target.lerpVectors(flight.fromT, flight.toT, k);
    camera.lookAt(controls.target);
    if (k >= 1) { flight = null; controls.enabled = true; controls.update(); }
  } else controls.update();

  renderer.render(scene, camera);

  // HTML labels above the islands, and Mochi's bubble above Mochi
  const W = innerWidth, H = innerHeight;
  islands.forEach((it, i) => {
    tmp.copy(it.group.position); tmp.y += 2.9;
    tmp.project(camera);
    const vis = started && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    ui.placeLabel(i, ((tmp.x + 1) / 2) * W, ((1 - tmp.y) / 2) * H, vis, i === current && !hop);
  });
  mochi.getWorldPosition(tmp); tmp.y += 0.75;
  tmp.project(camera);
  ui.placeBubble(((tmp.x + 1) / 2) * W, ((1 - tmp.y) / 2) * H - 6, tmp.z < 1 && !hop);
}
requestAnimationFrame(frame);

// For testing in the browser console / automated checks.
window.crescendo = { travelTo, playKey, surprise, timer, levels: music.levels, get current() { return current; }, toggleNight, overview };
