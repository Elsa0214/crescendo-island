// The five floating islands, Lumi and Mochi – all built from simple shapes.
//
// Every island is a Group: a flat pastel top (y = 0 is the ground), a soil
// band, and a rocky cone underneath. Its front (+Z) faces away from the
// middle, towards the camera. Each builder adds the island's objects and
// returns an update(t, dt, night) function for small animations.

import * as THREE from 'three';

export const ISLANDS = [
  { id: 'cafe',       name: 'Café',                emoji: '☕', top: '#f6cfb0', badge: '#f29e7e' },
  { id: 'pianobar',   name: 'Piano Bar',           emoji: '🎹', top: '#d7c8f3', badge: '#9f86d8' },
  { id: 'beach',      name: 'Beach',               emoji: '🏖️', top: '#f8e6b0', badge: '#7cc6e0' },
  { id: 'hill',       name: 'Cherry Blossom Hill', emoji: '🌸', top: '#f9d5e3', badge: '#ef8fb1' },
  { id: 'lighthouse', name: 'Lighthouse',          emoji: '🗼', top: '#c6ead9', badge: '#5fb894' },
];
export const R = 2.3;              // island radius

// ---------- small helpers ----------
const mats = new Map();
export function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra }));
  return mats.get(key);
}
export function mesh(geo, color, x = 0, y = 0, z = 0, extra) {
  const m = new THREE.Mesh(geo, color instanceof THREE.Material ? color : mat(color, extra));
  m.position.set(x, y, z);
  return m;
}
// Add obj to parent and return obj (group.add returns the group, not obj).
const put = (parent, obj) => { parent.add(obj); return obj; };
// Windows / lamps that glow at night: their emissive colour follows `night`.
const glowMats = [];
function glow(color) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.5, flatShading: true });
  glowMats.push(m);
  return m;
}
export function setNightGlow(night) {
  glowMats.forEach(m => { m.emissiveIntensity = 0.15 + night * 1.1; });
}
// Same-position vertices move together, so the rock has no cracks.
function jitter(geo, amount) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(Math.round(x * 100) * 12.9898 + Math.round(y * 100) * 78.233 + Math.round(z * 100) * 37.719) * 43758.5453;
    const n = (h - Math.floor(h)) - 0.5;
    p.setXYZ(i, x * (1 + n * amount), y, z * (1 + n * amount));
  }
  geo.computeVertexNormals();
  return geo;
}
function tree(g, x, z, s = 1, leaf = '#a8dcae') {
  g.add(mesh(new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.35 * s, 6), '#b98b6e', x, 0.17 * s, z));
  g.add(mesh(new THREE.IcosahedronGeometry(0.28 * s, 0), leaf, x, 0.5 * s, z));
}

// The radio on every island: click it for a DJ intro.
function radio(g, x, z, ry = 0) {
  const r = new THREE.Group();
  r.add(mesh(new THREE.BoxGeometry(0.36, 0.24, 0.16), '#d99c78', 0, 0.12, 0));
  const spk = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14), '#6b4f45', -0.07, 0.13, 0.08);
  spk.rotation.x = Math.PI / 2; r.add(spk);
  r.add(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.02), '#fff3d6', 0.09, 0.15, 0.08));
  const ant = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 4), '#6b4f45', 0.12, 0.38, 0);
  ant.rotation.z = -0.4; r.add(ant);
  const light = mesh(new THREE.SphereGeometry(0.025, 8, 6), glow('#7be0a0'), 0.14, 0.2, 0.08);
  r.add(light);
  r.position.set(x, 0, z); r.rotation.y = ry;
  g.add(r);
  return r;
}

// ---------- the islands ----------
const BUILD = {
  cafe(g) {
    const house = new THREE.Group(); house.position.set(-0.35, 0, -0.55);
    house.add(mesh(new THREE.BoxGeometry(1.5, 1.0, 1.1), '#fff3e4', 0, 0.5, 0));
    const roof = mesh(new THREE.ConeGeometry(1.2, 0.7, 4), '#f29e9e', 0, 1.35, 0); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.8; house.add(roof);
    house.add(mesh(new THREE.BoxGeometry(0.34, 0.55, 0.04), '#a0705a', 0, 0.28, 0.56));
    [-0.48, 0.48].forEach(x => house.add(mesh(new THREE.BoxGeometry(0.34, 0.3, 0.04), glow('#ffe2a0'), x, 0.58, 0.56)));
    for (let k = 0; k < 6; k++) {                       // striped awning
      const s = mesh(new THREE.BoxGeometry(0.13, 0.03, 0.34), k % 2 ? '#ffffff' : '#f28b9a', -0.33 + k * 0.13, 0.82, 0.68);
      s.rotation.x = 0.35; house.add(s);
    }
    house.add(mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), '#c9b8a8', 0.45, 1.5, -0.2));   // chimney
    g.add(house);
    // Table with a parasol and two stools
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14), '#ffffff', 1.05, 0.42, -0.25));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), '#9b8d82', 1.05, 0.21, -0.25));
    g.add(mesh(new THREE.ConeGeometry(0.5, 0.22, 10), '#9fd3c7', 1.05, 1.0, -0.25));
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 4), '#9b8d82', 1.05, 0.7, -0.25));
    [[0.7, 0.05], [1.4, -0.5]].forEach(([x, z]) => g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10), '#f6b26b', x, 0.12, z)));
    // A steaming cup on the table
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 10), '#ffffff', 1.0, 0.48, -0.2));
    const steam = [0, 1, 2].map(k => { const s = mesh(new THREE.SphereGeometry(0.03, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }), 1.0, 0.55, -0.2); g.add(s); return s; });
    tree(g, -1.5, 0.7, 0.9); tree(g, 1.4, -1.2, 0.8, '#bfe3a6');
    const r = radio(g, -1.25, 1.15, 0.5);
    return { radio: r, spot: new THREE.Vector3(0.45, 0, 1.2), update(t) {
      steam.forEach((s, k) => { const p = (t * 0.4 + k / 3) % 1; s.position.y = 0.55 + p * 0.35; s.material.opacity = 0.8 * (1 - p); s.position.x = 1.0 + Math.sin(t * 2 + k) * 0.03; });
    } };
  },

  pianobar(g) {
    const bar = new THREE.Group(); bar.position.set(0.55, 0, -0.75);
    bar.add(mesh(new THREE.BoxGeometry(1.3, 1.25, 1.0), '#7a66ad', 0, 0.62, 0));
    bar.add(mesh(new THREE.BoxGeometry(1.45, 0.12, 1.15), '#4e4175', 0, 1.3, 0));
    bar.add(mesh(new THREE.BoxGeometry(0.32, 0.55, 0.04), glow('#ffc86b'), -0.25, 0.28, 0.51));
    bar.add(mesh(new THREE.BoxGeometry(0.34, 0.3, 0.04), glow('#ffd98a'), 0.3, 0.75, 0.51));
    bar.add(mesh(new THREE.BoxGeometry(0.9, 0.18, 0.05), glow('#ff9ec7'), 0, 1.08, 0.52));   // neon sign
    g.add(bar);
    // Grand piano: body, lid propped open, legs, keyboard
    const piano = new THREE.Group(); piano.position.set(-0.65, 0, 0.15); piano.rotation.y = 0.5;
    piano.add(mesh(new THREE.BoxGeometry(0.85, 0.22, 0.55), '#2b2533', 0, 0.55, 0));
    piano.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.22, 16), '#2b2533', 0.28, 0.55, -0.18));
    const lid = mesh(new THREE.BoxGeometry(0.85, 0.02, 0.6), '#3a3245', 0, 0.82, -0.12); lid.rotation.x = -0.55; piano.add(lid);
    [[-0.36, 0.2], [0.36, 0.2], [0.3, -0.36]].forEach(([x, z]) => piano.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 6), '#2b2533', x, 0.22, z)));
    piano.add(mesh(new THREE.BoxGeometry(0.8, 0.04, 0.12), '#ffffff', 0, 0.63, 0.32));
    for (let k = 0; k < 9; k++) if (k % 7 !== 2 && k % 7 !== 6) piano.add(mesh(new THREE.BoxGeometry(0.035, 0.03, 0.07), '#222222', -0.34 + k * 0.085, 0.665, 0.3));
    piano.add(mesh(new THREE.BoxGeometry(0.45, 0.06, 0.18), '#5a4a6e', 0, 0.3, 0.6));        // bench
    g.add(piano);
    // Street lamp
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.3, 6), '#4e4175', 1.35, 0.65, 0.6));
    g.add(mesh(new THREE.SphereGeometry(0.12, 10, 8), glow('#ffe7a8'), 1.35, 1.35, 0.6));
    // Floating music notes above the piano
    const notes = [0, 1, 2, 3].map(k => {
      const n = new THREE.Group();
      n.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), '#9f86d8', 0, 0, 0));
      n.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 4), '#9f86d8', 0.05, 0.11, 0));
      g.add(n); return n;
    });
    tree(g, -1.4, -0.9, 0.8, '#c8b8ef');
    const r = radio(g, 1.0, 1.3, -0.4);
    return { radio: r, spot: new THREE.Vector3(-0.1, 0, 1.25), update(t) {
      notes.forEach((n, k) => {
        const p = (t * 0.25 + k / 4) % 1;
        n.position.set(-0.65 + Math.sin(t + k * 2) * 0.35, 1.0 + p * 1.4, 0.15 + Math.cos(t * 0.7 + k) * 0.2);
        n.scale.setScalar(Math.sin(p * Math.PI));
      });
    } };
  },

  beach(g) {
    const water = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.05, 28), '#8fd3f0', -0.55, 0.01, -0.55, { transparent: true, opacity: 0.9 });
    g.add(water);
    const foam = mesh(new THREE.TorusGeometry(1.0, 0.04, 6, 32), '#ffffff', -0.55, 0.04, -0.55); foam.rotation.x = Math.PI / 2; g.add(foam);
    // Umbrella + towel + ball
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 5), '#ffffff', 0.9, 0.5, 0.0));
    const umb = new THREE.Group(); umb.position.set(0.9, 1.0, 0);
    for (let k = 0; k < 8; k++) {
      const seg = mesh(new THREE.ConeGeometry(0.7, 0.3, 8, 1, false, k * Math.PI / 4, Math.PI / 4), k % 2 ? '#ffffff' : '#f28b8b');
      umb.add(seg);
    }
    g.add(umb);
    g.add(mesh(new THREE.BoxGeometry(0.4, 0.02, 0.8), '#7ec4cf', 1.2, 0.02, 0.35));
    g.add(mesh(new THREE.BoxGeometry(0.4, 0.021, 0.12), '#ffffff', 1.2, 0.02, 0.5));
    const ball = mesh(new THREE.IcosahedronGeometry(0.13, 1), '#ffd56b', 0.35, 0.13, 0.75); g.add(ball);
    // Palm tree: a bent trunk + leaves
    const palm = new THREE.Group(); palm.position.set(1.15, 0, -1.05);
    for (let k = 0; k < 5; k++) palm.add(mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.3, 6), '#c49a6c', k * 0.05, 0.15 + k * 0.28, 0));
    for (let k = 0; k < 6; k++) {
      const leaf = mesh(new THREE.ConeGeometry(0.12, 0.85, 4), '#7fcf9a', 0.25, 1.5, 0);
      leaf.geometry = leaf.geometry.clone().translate(0, 0.42, 0);
      leaf.rotation.set(0, (k / 6) * Math.PI * 2, 1.9); leaf.scale.z = 0.3;
      const holder = new THREE.Group(); holder.position.set(0.22, 1.5, 0); holder.rotation.y = (k / 6) * Math.PI * 2;
      leaf.position.set(0, 0, 0); leaf.rotation.set(0, 0, -1.1); holder.add(leaf); palm.add(holder);
    }
    palm.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), '#8a6a4a', 0.28, 1.45, 0.06));
    g.add(palm);
    [[-1.6, 0.6], [0.0, 1.5], [-0.9, 1.2]].forEach(([x, z], k) => g.add(mesh(new THREE.ConeGeometry(0.06, 0.08, 6), k % 2 ? '#ffc6c6' : '#ffffff', x, 0.04, z)));
    const r = radio(g, -1.45, 0.95, 0.6);
    return { radio: r, spot: new THREE.Vector3(0.35, 0, 1.3), update(t) {
      water.scale.set(1 + Math.sin(t * 1.2) * 0.02, 1, 1 + Math.sin(t * 1.2) * 0.02);
      foam.scale.setScalar(1 + Math.sin(t * 1.2) * 0.03);
      ball.rotation.y = t * 0.5;
    } };
  },

  hill(g) {
    const mound = mesh(new THREE.SphereGeometry(1.35, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#cdeac0', -0.3, 0, -0.45);
    mound.scale.y = 0.42; g.add(mound);
    const pinks = ['#f7a8c4', '#fbc6d8', '#f48fb1'];
    function blossom(x, y, z, s) {
      g.add(mesh(new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 0.6 * s, 6), '#9b7056', x, y + 0.3 * s, z));
      [[0, 0.75, 0, 0.36], [0.22, 0.65, 0.1, 0.26], [-0.2, 0.68, -0.08, 0.28], [0.05, 0.9, -0.15, 0.24]].forEach(([dx, dy, dz, r], k) =>
        g.add(mesh(new THREE.IcosahedronGeometry(r * s, 0), pinks[k % 3], x + dx * s, y + dy * s, z + dz * s)));
    }
    blossom(-0.3, 0.55, -0.5, 1.3);
    blossom(1.15, 0, -0.6, 0.9);
    blossom(-1.5, 0, 0.35, 0.85);
    blossom(0.9, 0, 0.75, 0.7);
    // Bench on the hill
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.2), '#c49a6c', 0.2, 0.3, 0.35));
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.18, 0.04), '#c49a6c', 0.2, 0.42, 0.26));
    [-0.05, 0.45].forEach(x => g.add(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.18), '#9b7056', x, 0.15, 0.35)));
    // Falling petals
    const N = 50, pos = new Float32Array(N * 3), seed = [];
    for (let i = 0; i < N; i++) seed.push([Math.random() * 3 - 1.5, Math.random() * 2.2, Math.random() * 3 - 1.5, Math.random() * 6]);
    const petalGeo = new THREE.BufferGeometry(); petalGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({ color: '#f7a8c4', size: 0.07, transparent: true, opacity: 0.9 }));
    g.add(petals);
    const r = radio(g, -1.3, 1.25, 0.6);
    return { radio: r, spot: new THREE.Vector3(0.3, 0, 1.4), update(t) {
      for (let i = 0; i < N; i++) {
        const [x, y, z, ph] = seed[i];
        const fall = (y + 2.2 - ((t * 0.25 + ph) % 2.2)) % 2.2;
        pos[i * 3] = x + Math.sin(t + ph) * 0.2; pos[i * 3 + 1] = 0.1 + fall; pos[i * 3 + 2] = z + Math.cos(t * 0.8 + ph) * 0.2;
      }
      petalGeo.attributes.position.needsUpdate = true;
    } };
  },

  lighthouse(g) {
    const tower = new THREE.Group(); tower.position.set(-0.35, 0, -0.5);
    const rings = 5, h = 0.45;
    for (let k = 0; k < rings; k++) {
      const r0 = 0.42 - k * 0.04, r1 = 0.42 - (k + 1) * 0.04;
      tower.add(mesh(new THREE.CylinderGeometry(r1, r0, h, 14), k % 2 ? '#ef8a8a' : '#ffffff', 0, h / 2 + k * h, 0));
    }
    const top = rings * h;
    tower.add(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 14), '#4f5b6e', 0, top + 0.03, 0));
    tower.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 12), glow('#fff2a8'), 0, top + 0.21, 0));
    tower.add(mesh(new THREE.ConeGeometry(0.24, 0.3, 12), '#e06d6d', 0, top + 0.51, 0));
    // The turning light beam
    const beam = new THREE.Group(); beam.position.y = top + 0.21;
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fff4b8', transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.5, 16, 1, true), beamMat);
    cone.rotation.z = Math.PI / 2; cone.position.x = 1.75; beam.add(cone);
    tower.add(beam);
    g.add(tower);
    // Keeper's cottage + rocks
    const hut = new THREE.Group(); hut.position.set(0.95, 0, -0.55);
    hut.add(mesh(new THREE.BoxGeometry(0.7, 0.5, 0.6), '#f4efe6', 0, 0.25, 0));
    const roof = mesh(new THREE.ConeGeometry(0.58, 0.4, 4), '#6f8fb4', 0, 0.7, 0); roof.rotation.y = Math.PI / 4; hut.add(roof);
    hut.add(mesh(new THREE.BoxGeometry(0.18, 0.18, 0.03), glow('#ffe2a0'), 0.15, 0.3, 0.31));
    g.add(hut);
    [[-1.6, -0.6, 0.3], [-1.3, 0.9, 0.22], [1.6, 0.5, 0.26], [0.6, -1.5, 0.2]].forEach(([x, z, s]) =>
      g.add(mesh(new THREE.DodecahedronGeometry(s, 0), '#b8bcc8', x, s * 0.5, z)));
    const r = radio(g, 1.3, 1.05, -0.5);
    return { radio: r, spot: new THREE.Vector3(0.2, 0, 1.35), update(t, dt, night) {
      beam.rotation.y = t * 0.8;
      beamMat.opacity = 0.12 + night * 0.35;
    } };
  },
};

export function buildIsland(data) {
  const g = new THREE.Group();
  // Rocky underside, soil band, flat pastel top (top face at y = 0)
  const rock = jitter(new THREE.ConeGeometry(R * 0.95, R * 1.5, 9, 3), 0.18);
  rock.rotateX(Math.PI); rock.translate(0, -R * 0.75 - 0.45, 0);
  g.add(new THREE.Mesh(rock, mat('#cbbcae')));
  g.add(mesh(new THREE.CylinderGeometry(R * 0.98, R * 0.95, 0.25, 24), '#b99a84', 0, -0.32, 0));
  g.add(mesh(new THREE.CylinderGeometry(R, R * 0.98, 0.22, 24), data.top, 0, -0.11, 0));
  const parts = BUILD[data.id](g);
  return { group: g, ...parts };
}

// ---------- characters ----------
export function buildLumi() {
  // A little travelling musician: blue coat, red beret, yellow scarf, tiny keytar.
  const g = new THREE.Group();
  g.add(mesh(new THREE.ConeGeometry(0.24, 0.52, 12), '#8fbde9', 0, 0.26, 0));
  put(g, mesh(new THREE.TorusGeometry(0.1, 0.035, 6, 14), '#ffd56b', 0, 0.5, 0)).rotation.x = Math.PI / 2;
  g.add(mesh(new THREE.SphereGeometry(0.18, 16, 12), '#ffe3cf', 0, 0.68, 0));
  const hair = mesh(new THREE.SphereGeometry(0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#6b4a5a', 0, 0.7, -0.02); g.add(hair);
  const beret = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.06, 16), '#ef7b8f', 0.03, 0.86, 0); beret.rotation.z = -0.25; g.add(beret);
  [-0.065, 0.065].forEach(x => {
    g.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), '#3b3044', x, 0.68, 0.165));
    put(g, mesh(new THREE.SphereGeometry(0.03, 8, 6), '#f7aebf', x * 1.6, 0.62, 0.14)).scale.z = 0.3;
  });
  const keytar = new THREE.Group(); keytar.position.set(0.05, 0.3, 0.22); keytar.rotation.z = 0.35;
  keytar.add(mesh(new THREE.BoxGeometry(0.4, 0.09, 0.04), '#ffffff', 0, 0, 0));
  for (let k = 0; k < 5; k++) keytar.add(mesh(new THREE.BoxGeometry(0.025, 0.04, 0.02), '#3b3044', -0.12 + k * 0.06, 0.02, 0.02));
  keytar.add(mesh(new THREE.BoxGeometry(0.12, 0.05, 0.045), '#ef7b8f', -0.24, -0.01, 0));
  g.add(keytar);
  return g;
}

export function buildMochi() {
  // Mochi, the round orange café cat.
  const g = new THREE.Group();
  const orange = '#f4a25b', cream = '#fff1df';
  const body = mesh(new THREE.SphereGeometry(0.2, 14, 10), orange, 0, 0.17, 0); body.scale.set(1, 0.85, 1.2); g.add(body);
  put(g, mesh(new THREE.SphereGeometry(0.11, 12, 8), cream, 0, 0.15, 0.17)).scale.set(1, 1, 0.6);
  const head = new THREE.Group(); head.position.set(0, 0.38, 0.14); g.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.15, 14, 10), orange));
  [-0.08, 0.08].forEach(x => {
    const ear = mesh(new THREE.ConeGeometry(0.05, 0.1, 4), orange, x, 0.13, 0); ear.rotation.z = x > 0 ? -0.3 : 0.3; head.add(ear);
    head.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), '#3b3044', x * 0.7, 0.02, 0.135));
  });
  put(head, mesh(new THREE.SphereGeometry(0.05, 10, 8), cream, 0, -0.04, 0.12)).scale.set(1.3, 0.8, 0.8);
  head.add(mesh(new THREE.SphereGeometry(0.014, 6, 5), '#f08a9a', 0, -0.015, 0.165));
  const tail = new THREE.Group(); tail.position.set(0, 0.15, -0.22); g.add(tail);
  const t = mesh(new THREE.TorusGeometry(0.13, 0.035, 6, 12, Math.PI * 1.1), orange, 0, 0.12, 0); t.rotation.y = Math.PI / 2; tail.add(t);
  g.userData.tail = tail; g.userData.head = head;
  return g;
}
