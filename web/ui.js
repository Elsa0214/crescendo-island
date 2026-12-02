// Everything on top of the 3D view: island labels, the island card with the
// DJ intro, Mochi's speech bubble + chat box, the postcard, and the talk with
// the character server. If the server isn't running (for example on GitHub
// Pages without your laptop), built-in lines are used and postcards are
// downloaded instead of emailed, so the game always works.

const $ = s => document.querySelector(s);

// ---------- character server ----------
let API = null;            // '' = same server as the page, or 'http://127.0.0.1:8000', or null = offline
export async function findServer() {
  const candidates = location.protocol.startsWith('http') ? ['', 'http://127.0.0.1:8000'] : ['http://127.0.0.1:8000'];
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
  $('#status').textContent = 'offline mode';
  return false;
}
async function post(path, body) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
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

// ---------- postcard ----------
// Puts the 3D view in a cream postcard frame with the island's name.
function frame(canvas, isl, title) {
  const W = 1200, H = 860, pad = 36;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fffaf2'; g.fillRect(0, 0, W, H);
  const iw = W - pad * 2, ih = H - pad * 2 - 90;
  const s = Math.max(iw / canvas.width, ih / canvas.height);
  const sw = iw / s, sh = ih / s;
  g.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, pad, pad, iw, ih);
  g.fillStyle = '#5b4a78'; g.font = 'bold 40px Segoe UI, sans-serif';
  g.fillText(`Greetings from the ${isl.name}!`, pad, H - 58);
  g.fillStyle = '#8a7d9c'; g.font = '24px Segoe UI, sans-serif';
  g.fillText(`Crescendo Island  ·  ♪ ${title || 'lo-fi'}`, pad, H - 22);
  g.font = '64px serif'; g.fillText(isl.emoji, W - pad - 72, H - 26);
  return c;
}
let sending = false;
export async function sendPostcard(canvas, isl, info) {
  if (sending) return;
  sending = true;
  const card = frame(canvas, isl, info?.title);
  const url = card.toDataURL('image/jpeg', 0.85);
  const blob = await new Promise(r => card.toBlob(r, 'image/png'));
  toast('💌 Writing your postcard…', url, 0);
  try {
    if (API === null) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `crescendo-postcard-${isl.id}.png`; a.click();
      toast('💌 Postcard saved to your downloads.<br><small>Start the server to email it.</small>', url);
      return;
    }
    const form = new FormData();
    form.append('image', blob, `postcard-${isl.id}.png`);
    form.append('island', isl.id);
    form.append('track', info?.title || '');
    const r = await fetch(API + '/api/postcard', { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
    const res = await r.json();
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    toast(`💌 <b>${esc(res.sent ? 'Postcard sent!' : res.message)}</b><br><i>“${esc(res.caption)}”</i>`, url, 12000);
  } catch (e) {
    toast('💌 Sorry, the postcard got lost on the way.', url);
  } finally {
    sending = false;
  }
}
