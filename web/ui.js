// Everything on top of the 3D view: island labels, the island card with the
// DJ intro, Mochi's speech bubble + chat box, messages (toast), and the talk
// with the character server. If the server isn't running (for example on
// GitHub Pages without your laptop), built-in lines are used, so the game
// always works.

const $ = s => document.querySelector(s);

// ---------- character server ----------
let API = null;            // '' = same server as the page, or 'http://127.0.0.1:8000', or null = offline
export async function findServer() {
  // Opened from the laptop server: ask that server. Online (GitHub Pages): use the
  // built-in lines, unless the link ends in ?ai, then try the server on your laptop.
  // (Asking localhost from a public page makes Chrome show a permission popup.)
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const candidates = local ? [''] : new URLSearchParams(location.search).has('ai') ? ['http://127.0.0.1:8000'] : [];
  for (const base of candidates) {
    try {
      const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const h = await r.json();
        API = base;
        $('#status').textContent = h.llm ? `AI on (${h.provider})` : 'server on, AI offline';
        $('#status').classList.toggle('on', true);
        return true;
      }
    } catch { /* try the next one */ }
  }
  // No laptop server: use the cloud AI (n8n workflow with Gemini), so the
  // online version has a real AI DJ and cat too.
  $('#status').textContent = 'AI on (Gemini via n8n)';
  $('#status').classList.toggle('on', true);
  return false;
}
async function post(path, body) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

// ---------- cloud AI (n8n) ----------
// One n8n webhook voices both characters; the tag at the start says who
// speaks ([DJ] or [MOCHI]). n8n keeps a short memory per sessionId.
const CLOUD = 'https://elsa0214.app.n8n.cloud/webhook/crescendo-ai';
const SESSION = Math.random().toString(36).slice(2, 10);       // one per visit, nothing personal
const NAMES = { cafe: 'Café', pianobar: 'Piano Bar', beach: 'Beach', hill: 'Cherry Blossom Hill', lighthouse: 'Lighthouse' };
async function askCloud(tag, message) {
  const r = await fetch(CLOUD, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                 body: JSON.stringify({ message: `[${tag}] ${message}`, sessionId: `${SESSION}-${tag}` }),
                                 signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(r.status);
  const j = await r.json();
  // Keep only the first paragraph (Gemini sometimes adds a line for the other character).
  let text = String(j.message ?? j.output ?? j.text ?? '').trim().split(/\n\s*\n/)[0].trim();
  text = text.replace(/^\[?(DJ|MOCHI)\]?\s*[:=-]?\s*/i, '').replace(/^(DJ Kumo|Mochi)\s*:\s*/i, '').replace(/\*/g, '');
  if (!text || j.success === false) throw new Error('empty');
  return text.length > 320 ? text.slice(0, 317) + '…' : text;
}
function cloudFailed() {
  $('#status').textContent = 'offline mode';
  $('#status').classList.toggle('on', false);
}

const pick = list => list[Math.floor(Math.random() * list.length)];
const DJ_FALLBACK = [
  'You\'re listening to Crescendo FM, floating somewhere above the clouds. Slow down, Lumi, and let this one carry you.',
  'Here on Crescendo FM the sky is soft and nobody is in a hurry. This next one is for you.',
  'Welcome back to Crescendo FM. The islands are quiet, and the keys are gentle.',
];
const CAT_FALLBACK = ['Mrrp. Too sleepy to think. Ask me after my nap.',
                      'Nya... this music is nice. Sit with me a while, Lumi.',
                      '*yawns* So many questions. A fish snack first, then we talk.'];

// ---------- island labels ----------
const labels = [];
export function makeLabels(islands, onClick) {
  islands.forEach((isl, i) => {
    const b = document.createElement('button');
    b.className = 'pill island-label';
    b.textContent = `${isl.emoji} ${isl.name}`;
    b.addEventListener('click', () => onClick(i));
    $('#labels').appendChild(b);
    labels.push(b);
  });
}
// Light up one label (for the random pick); -1 = none.
export function spotlight(i) {
  labels.forEach((b, k) => b.classList.toggle('spot', k === i));
}
export function placeLabel(i, x, y, visible, here) {
  const b = labels[i];
  b.style.visibility = visible ? 'visible' : 'hidden';
  // Keep labels below the top bar and away from the screen edges.
  x = Math.min(innerWidth - 90, Math.max(90, x));
  y = Math.max(108, y);
  if (visible) b.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  b.classList.toggle('here', here);
}

// ---------- now playing ----------
export function nowPlaying(isl, info) {
  $('#np-text').textContent = info?.title ? `${info.title}  ·  ${isl.name}` : isl.name;
}

// ---------- island card + DJ ----------
let typing = null, djToken = 0;
function typeText(el, text) {
  clearInterval(typing);
  el.textContent = '';
  let n = 0;
  typing = setInterval(() => { el.textContent = text.slice(0, ++n); if (n >= text.length) clearInterval(typing); }, 22);
}
export function showCard(isl, info) {
  const card = $('#card');
  const img = card.querySelector('.img');
  img.innerHTML = '';
  img.style.backgroundImage = '';
  img.style.background = `linear-gradient(135deg, ${isl.top}, ${isl.badge})`;
  const test = new Image();
  test.onload = () => { img.style.background = ''; img.style.backgroundImage = `url(cards/${isl.id}.jpg?v=${Date.now()})`; img.style.backgroundSize = 'cover'; img.style.backgroundPosition = 'center'; };
  test.onerror = () => { img.innerHTML = `<span class="emoji">${isl.emoji}</span><span class="hint">Add your photo in the Island Builder</span>`; };
  test.src = `cards/${isl.id}.jpg?v=${Date.now()}`;
  card.querySelector('h2').textContent = isl.name;
  card.querySelector('.track').textContent = info?.title ? `♪ ${info.title}  ·  ${Math.round(info.tempo)} bpm${info.style ? '  ·  ' + info.style : ''}` : '';
  card.classList.add('show');
  askDJ(isl, info);
}
export function hideCard() { $('#card').classList.remove('show'); }
export async function askDJ(isl, info) {
  const el = $('#card .dj-text');
  const token = ++djToken;
  clearInterval(typing);
  el.textContent = '…tuning in…';
  let text;
  if (API !== null) {
    try { text = (await post('/api/dj', { island: isl.id })).text; } catch { /* fallback below */ }
  } else {
    try {
      text = await askCloud('DJ', `Lumi just arrived on the island: ${isl.name}. Mood: ${info?.mood || 'cozy'}. ` +
                                  `Track title: "${info?.title || 'this one'}" (${info?.style || 'lo-fi'}). Introduce it.`);
    } catch { cloudFailed(); }
  }
  text ||= `${pick(DJ_FALLBACK)} Here's "${info?.title || 'this one'}".`;
  if (token === djToken) typeText(el, text);          // ignore old answers after travelling on
}

// ---------- Mochi ----------
const history = [];
let bubbleTimer = null;
export function sayMochi(text, ms = 9000) {
  const b = $('#bubble');
  b.innerHTML = '<b>Mochi:</b> ';
  b.append(text);
  b.classList.add('show');
  clearTimeout(bubbleTimer);
  if (ms) bubbleTimer = setTimeout(() => b.classList.remove('show'), ms);
}
export function placeBubble(x, y, visible) {
  const b = $('#bubble');
  b.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  if (!visible) b.classList.remove('show');
}
export function openChat() {
  $('#chat').classList.add('show');
  $('#chat-input').focus();
  if (!history.length) sayMochi('Mrrp? You want to talk to me, Lumi?', 0);
}
export function closeChat() {
  $('#chat').classList.remove('show');
  $('#chat-input').blur();
  bubbleTimer = setTimeout(() => $('#bubble').classList.remove('show'), 2500);
}
export const chatOpen = () => $('#chat').classList.contains('show');
export function setupChat(getIsland) {
  $('#chat').addEventListener('submit', async e => {
    e.preventDefault();
    const input = $('#chat-input');
    const msg = input.value.trim();
    if (!msg) return;
    input.value = '';
    sayMochi('…', 0);
    let text;
    if (API !== null) {
      try { text = (await post('/api/chat', { message: msg, history: history.slice(-6), island: getIsland() })).text; } catch { /* fallback */ }
    } else {
      try { text = await askCloud('MOCHI', `(We are on the island: ${NAMES[getIsland()] || 'Crescendo Island'}.) ${msg.slice(0, 300)}`); }
      catch { cloudFailed(); }
    }
    text ||= pick(CAT_FALLBACK);
    history.push({ who: 'Lumi', text: msg }, { who: 'Mochi', text });
    sayMochi(text, 0);
  });
  $('#chat-input').addEventListener('keydown', e => { if (e.key === 'Escape') closeChat(); e.stopPropagation(); });
}

// ---------- toast ----------
let toastTimer = null;
export function toast(html, img, ms = 8000) {
  const t = $('#toast');
  t.innerHTML = (img ? `<img src="${img}" alt="">` : '') + `<div>${html}</div>`;
  t.classList.add('show');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
