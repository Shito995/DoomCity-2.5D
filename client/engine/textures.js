import * as THREE from 'three';

// Текстуры. Если в assets/textures/ лежит файл с нужным именем (например tex_brick.png) —
// используется он. Иначе — процедурная заглушка, нарисованная кодом.
const texFiles = import.meta.glob('../../assets/textures/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' });
const portraitFiles = import.meta.glob('../../assets/portraits/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' });
const stem = (p) => p.split('/').pop().replace(/\.[^.]+$/, '');
export const TEXTURE_URLS = Object.fromEntries(Object.entries(texFiles).map(([p, u]) => [stem(p), u]));
export const PORTRAIT_URLS = Object.fromEntries(Object.entries(portraitFiles).map(([p, u]) => [stem(p), u]));

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

function specks(c, s, n, cols, min = 1, max = 3) {
  for (let i = 0; i < n; i++) { c.fillStyle = pick(cols); const r = rnd(min, max); c.fillRect(Math.random() * s, Math.random() * s, r, r); }
}
function drawWindows(c, s, frame) {
  const ws = s * 0.26, wh = s * 0.42, wy = s * 0.26;
  for (const wx of [s * 0.12, s * 0.62]) {
    c.fillStyle = frame; c.fillRect(wx - 5, wy - 5, ws + 10, wh + 10);
    const r = Math.random();
    if (r < 0.18) { const g = c.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, '#f0b860'); g.addColorStop(1, '#a0582a'); c.fillStyle = g; }
    else c.fillStyle = r < 0.6 ? '#14171c' : '#1f242b';
    c.fillRect(wx, wy, ws, wh);
    if (r > 0.6) { c.fillStyle = '#07080a'; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + ws * 0.75, wy); c.lineTo(wx + ws * 0.3, wy + wh * 0.5); c.lineTo(wx, wy + wh * 0.75); c.fill(); }
    c.fillStyle = frame; c.fillRect(wx + ws / 2 - 2, wy, 4, wh); c.fillRect(wx, wy + wh / 2 - 2, ws, 4);
  }
}

export const PROC = {
  tex_asphalt(c, s) {
    c.fillStyle = '#38383a'; c.fillRect(0, 0, s, s); specks(c, s, 2600, ['#2c2c2e', '#46464a', '#303032', '#505054']);
    c.strokeStyle = 'rgba(12,12,12,.85)'; c.lineWidth = 1.6;
    for (let k = 0; k < 5; k++) { c.beginPath(); let x = Math.random() * s, y = Math.random() * s; c.moveTo(x, y); for (let j = 0; j < 8; j++) { x += rnd(-20, 20); y += rnd(-20, 20); c.lineTo(x, y); } c.stroke(); }
    c.fillStyle = 'rgba(70,45,20,.22)'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(Math.random() * s, Math.random() * s, rnd(10, 35), 0, 7); c.fill(); }
  },
  tex_sidewalk(c, s) {
    c.fillStyle = '#5f5b55'; c.fillRect(0, 0, s, s); specks(c, s, 1500, ['#55514b', '#6a665f', '#4e4a45']);
    const n = 4, st = s / n;
    for (let k = 0; k < 3; k++) { c.fillStyle = '#46423d'; c.fillRect(((Math.random() * n) | 0) * st + 2, ((Math.random() * n) | 0) * st + 2, st - 4, st - 4); }
    c.strokeStyle = '#3a3632'; c.lineWidth = 3;
    for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * st, 0); c.lineTo(i * st, s); c.stroke(); c.beginPath(); c.moveTo(0, i * st); c.lineTo(s, i * st); c.stroke(); }
  },
  tex_dirt(c, s) {
    c.fillStyle = '#5a4733'; c.fillRect(0, 0, s, s); specks(c, s, 3200, ['#4d3c2a', '#66523b', '#3f3123', '#705b42'], 1, 4);
    for (let k = 0; k < 45; k++) { c.fillStyle = pick(['#7a7066', '#5e554c', '#8a7d6c']); c.beginPath(); c.ellipse(Math.random() * s, Math.random() * s, rnd(2, 5), rnd(1.5, 3), Math.random() * 3, 0, 7); c.fill(); }
  },
  tex_concrete(c, s) {
    c.fillStyle = '#77726a'; c.fillRect(0, 0, s, s); specks(c, s, 2000, ['#6c675f', '#827d74', '#625d56']);
    for (let k = 0; k < 6; k++) { const x = Math.random() * s; const g = c.createLinearGradient(0, 0, 0, s); g.addColorStop(0, 'rgba(30,25,20,.4)'); g.addColorStop(1, 'rgba(30,25,20,0)'); c.fillStyle = g; c.fillRect(x, 0, rnd(6, 18), s); }
    c.fillStyle = '#4f4a44'; c.fillRect(0, s - 7, s, 7); drawWindows(c, s, '#3a3631');
  },
  // земля из бетонных плит (двор, руины, военные и промзоны) — без окон: tex_concrete — стена дома
  tex_slab(c, s) {
    c.fillStyle = '#6e6962'; c.fillRect(0, 0, s, s); specks(c, s, 2200, ['#645f58', '#79746c', '#5b5650', '#827c73']);
    const n = 2, st = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = `rgba(${pick(['40,35,30', '90,85,78', '55,50,44'])},${rnd(0.06, 0.18).toFixed(2)})`; c.fillRect(i * st, j * st, st, st); }
    c.strokeStyle = '#3e3a35'; c.lineWidth = 4;
    for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * st, 0); c.lineTo(i * st, s); c.stroke(); c.beginPath(); c.moveTo(0, i * st); c.lineTo(s, i * st); c.stroke(); }
    c.strokeStyle = 'rgba(25,22,20,.7)'; c.lineWidth = 1.4;
    for (let k = 0; k < 6; k++) { c.beginPath(); let x = Math.random() * s, y = Math.random() * s; c.moveTo(x, y); for (let j = 0; j < 7; j++) { x += rnd(-18, 18); y += rnd(-18, 18); c.lineTo(x, y); } c.stroke(); }
    c.fillStyle = 'rgba(60,40,22,.2)'; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(Math.random() * s, Math.random() * s, rnd(10, 40), rnd(6, 22), Math.random() * 3, 0, 7); c.fill(); }
  },
  tex_brick(c, s) {
    c.fillStyle = '#3e3029'; c.fillRect(0, 0, s, s); const bh = s / 16, bw = s / 8;
    for (let r = 0; r < 16; r++) for (let i = -1; i < 9; i++) { const x = i * bw + (r % 2 ? bw / 2 : 0); c.fillStyle = pick(['#7a3e2b', '#6b3424', '#83482f', '#5e2f22', '#714030']); c.fillRect(x + 1, r * bh + 1, bw - 2, bh - 2); }
    specks(c, s, 900, ['rgba(0,0,0,.25)', 'rgba(255,220,180,.08)']); drawWindows(c, s, '#2a211c');
  },
  tex_rust(c, s) {
    c.fillStyle = '#6a3c22'; c.fillRect(0, 0, s, s); specks(c, s, 2600, ['#7d4a28', '#5a311b', '#8c5630', '#4a2a18', '#3a3a3a'], 1, 4);
    for (let x = 0; x < s; x += 16) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x, 0, 3, s); c.fillStyle = 'rgba(255,200,150,.08)'; c.fillRect(x + 4, 0, 2, s); }
  },
  tex_water(c, s) {
    const g = c.createLinearGradient(0, 0, s, s); g.addColorStop(0, '#1d3138'); g.addColorStop(1, '#243c42'); c.fillStyle = g; c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(160,200,200,.12)'; c.lineWidth = 2;
    for (let k = 0; k < 26; k++) { const x = Math.random() * s, y = Math.random() * s, w = rnd(12, 40); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 3, x + w, y); c.stroke(); }
    specks(c, s, 400, ['rgba(0,0,0,.15)', 'rgba(120,170,170,.08)']);
  },
  tex_roof(c, s) { c.fillStyle = '#2e2b28'; c.fillRect(0, 0, s, s); specks(c, s, 2600, ['#26231f', '#393530', '#1f1d1a', '#423c35'], 1, 4); },
  tex_wood(c, s) {
    c.fillStyle = '#4a3220'; c.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += s / 6) { c.fillStyle = pick(['#5a3d27', '#4f3421', '#634430']); c.fillRect(x + 1, 0, s / 6 - 2, s); }
    specks(c, s, 700, ['rgba(0,0,0,.3)']);
  }
};

const images = {};
const cache = {};

export function preloadTextures() {
  return Promise.all(Object.entries(TEXTURE_URLS).map(([k, url]) => new Promise(res => {
    const im = new Image();
    im.onload = () => { images[k] = im; res(); };
    im.onerror = () => res();
    im.src = url;
  })));
}

function baseTex(name) {
  if (cache[name]) return cache[name];
  let t;
  if (images[name]) t = new THREE.Texture(images[name]);
  else {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    (PROC[name] || PROC.tex_concrete)(cv.getContext('2d'), 256);
    t = new THREE.CanvasTexture(cv);
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true;
  cache[name] = t;
  return t;
}

export function tex(name, rx = 1, ry = 1) {
  const t = baseTex(name).clone();
  t.needsUpdate = true;
  t.repeat.set(rx, ry);
  return t;
}

export function portraitHtml(key, emoji) {
  const url = key && PORTRAIT_URLS[key];
  return url ? `<img src="${url}" alt="">` : emoji;
}
