import { FILL } from './Minimap.js';
import { FAMILIES } from '../../data/registry.js';

// 0.13: карта всего города (кнопка 🗺 или касание мини-карты). Данные -- GameAPI.getWorldMap():
// клетки game.map с районами, постройки, станции и маршруты метро. Север -- вверх
// (в оригинале y растёт на юг). Перетаскивание -- сдвиг, колёсико или два пальца -- масштаб,
// касание клетки -- её название, постройки и куда отсюда идёт метро.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BIOME_NAME = {
  water: 'вода', swamp: 'болото', border: 'граница Города', rubble: 'завалы', camp: 'поселение', wasteland: 'пустошь', island: 'остров',
  mud: 'грязь', forest: 'лес', deadwood: 'мёртвый лес', anomaly: 'аномальная зона', street: 'улица', ruins: 'развалины',
  military: 'военная зона', industrial: 'промзона', suburb: 'пригород', bridge: 'мост'
};
const TYPE_ICON = { 0: '🛒', 1: '⚖', 2: '⛪', 3: '✚', 4: '🔧', 7: 'Ⓜ', 8: '🏚', 9: '🏛', 10: '🔨', 14: '🥊', 15: '📜', 16: '🎣' };
const FAM = Object.fromEntries(FAMILIES.map(f => [f.factionId, f]));

export class CityMap {
  constructor({ api, getQuest }) {
    Object.assign(this, { api, getQuest });
    this.root = document.createElement('div');
    this.root.id = 'citymap';
    this.root.innerHTML = `<canvas></canvas>
      <div class="cm-top"><b>Карта Города</b><span class="cm-hint">двигай пальцем · два пальца — масштаб</span><button class="btn cm-me-btn" title="Где я">📍</button><button class="btn cm-city" title="Весь Город">🏙</button><button class="btn cm-close" title="Закрыть">✕</button></div>
      <div class="cm-legend"><span><i class="metro">М</i>метро</span><span><i style="background:#e0a040"></i>постройка</span><span><i style="background:#7a2e2e"></i>руины</span><span><i class="me"></i>вы</span><span><i style="background:#ffd34d"></i>цель</span></div>
      <div class="cm-info"></div>`;
    document.body.appendChild(this.root);
    this.cv = this.root.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.info = this.root.querySelector('.cm-info');
    this.root.querySelector('.cm-close').onclick = () => this.close();
    this.root.querySelector('.cm-me-btn').onclick = () => { this.centerOn(this.here || this.data.starts[0], 14); this.select(this.here); this.draw(); };
    this.root.querySelector('.cm-city').onclick = () => { this.fitCity(); this.draw(); };
    this.scale = 22; this.ox = 0; this.oy = 0;
    this._bind();
  }

  get isOpen() { return this.root.classList.contains('open'); }

  async open() {
    const res = await this.api.getWorldMap();
    if (!res.ok) return;
    this.data = res.data.map;
    this.here = res.data.here;
    this.byCell = Object.fromEntries(this.data.cells.map(c => [c.cell, c]));
    this.root.classList.add('open');
    this._resize();
    this.centerOn(this.here || this.data.starts[0], 14);
    this.select(this.here);
    this.draw();
  }

  close() { this.root.classList.remove('open'); }

  centerOn(cell, cellsAcross) {
    const [hx, hy] = cell.split(':').map(Number);
    this.scale = Math.min(this.cv.width, this.cv.height) / cellsAcross;
    this.ox = this.cv.width / 2 - (hx + 0.5) * this.scale;
    this.oy = this.cv.height / 2 - (hy + 0.5) * this.scale;
  }

  /** Весь Город: рамка вокруг столиц Семей и их кварталов. */
  fitCity() {
    const caps = Object.values(this.data.capitals).map(c => c.split(':').map(Number));
    const cells = this.data.cells.filter(c => c.walkable).map(c => c.cell.split(':').map(Number))
      .filter(([x, y]) => caps.some(([cx, cy]) => Math.abs(cx - x) <= 14 && Math.abs(cy - y) <= 14));
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
    this.scale = Math.min(this.cv.width / (x1 - x0 + 1), (this.cv.height * 0.7) / (y1 - y0 + 1));
    this.ox = (this.cv.width - (x1 - x0) * this.scale) / 2 - x0 * this.scale;
    this.oy = this.cv.height * 0.12 - y0 * this.scale;
  }

  _resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.cv.width = this.root.clientWidth * dpr;
    this.cv.height = this.root.clientHeight * dpr;
  }

  _bind() {
    const pts = new Map();
    let moved = 0, pinch = null;
    this.cv.addEventListener('pointerdown', (e) => { this.cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; });
    this.cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const d = this.dpr;
      if (pts.size === 1) { this.ox += (e.clientX - p.x) * d; this.oy += (e.clientY - p.y) * d; moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y); }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], dist = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2 * d, cy = (a.y + b.y) / 2 * d;
        if (pinch) this.zoomAt(cx, cy, dist / pinch);
        pinch = dist; moved = 99;
      }
      this.draw();
    });
    const up = (e) => {
      if (pts.size === 1 && moved < 8) this.tap(e.clientX * this.dpr, e.clientY * this.dpr);
      pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX * this.dpr, e.clientY * this.dpr, e.deltaY < 0 ? 1.15 : 1 / 1.15); this.draw(); }, { passive: false });
    window.addEventListener('resize', () => { if (this.isOpen) { this._resize(); this.draw(); } });
  }

  zoomAt(x, y, k) {
    const s = Math.max(4, Math.min(90, this.scale * k)), f = s / this.scale;
    this.ox = x - (x - this.ox) * f; this.oy = y - (y - this.oy) * f; this.scale = s;
  }

  tap(x, y) {
    const cx = Math.floor((x - this.ox) / this.scale), cy = Math.floor((y - this.oy) / this.scale);
    this.select(`${cx}:${cy}`);
    this.draw();
  }

  select(cell) {
    this.sel = cell;
    const c = this.byCell?.[cell];
    if (!c) { this.info.innerHTML = ''; return; }
    const fam = FAM[c.factionOwner];
    const routes = this.data.routes.filter(r => r.fromCell === cell);
    const target = (id) => this.data.cells.flatMap(x => x.buildings).find(b => b.id === id)?.name || id;
    const metro = c.buildings.filter(b => b.type === 7);
    this.info.innerHTML = `${metro.length ? '<span class="cm-metro">М</span> ' : ''}<b>${esc(c.name || 'Без названия')}</b> <span class="cm-xy">[${esc(c.cell)}]</span>${cell === this.here ? ' · <b class="cm-me">вы здесь</b>' : ''}<br>
      <span class="cm-sub">${esc(BIOME_NAME[c.biome] || c.biome)}${c.walkable ? '' : ' · не пройти'}${c.danger ? ' · водятся твари' : ''}${fam ? ` · <span style="color:${fam.color}">квартал Семьи ${esc(fam.name)}</span>` : ''}</span>
      ${c.buildings.length ? `<div class="cm-b">${c.buildings.map(b => b.type === 7 ? `<span class="cm-metro">М</span> <b>Метро:</b> ${esc(b.name)}` : `${TYPE_ICON[b.type] || '🏠'} ${esc(b.name)}`).join('<br>')}</div>` : ''}
      ${routes.length ? `<div class="cm-r">Метро отсюда: ${routes.map(r => `${esc(target(r.to))} [${esc(r.toCell)}] — ${r.cost} 💰`).join('; ')}</div>` : ''}`;
  }

  draw() {
    if (!this.data) return;
    const g = this.g, W = this.cv.width, H = this.cv.height, s = this.scale;
    const X = (x) => this.ox + x * s, Y = (y) => this.oy + y * s;
    g.fillStyle = '#0c0b0a'; g.fillRect(0, 0, W, H);
    const q = this.getQuest?.() || {}, tcells = new Set(q.targets?.cells || []), tbld = new Set(q.targets?.buildings || []);
    for (const c of this.data.cells) {
      const [x, y] = c.cell.split(':').map(Number);
      const px = X(x), py = Y(y);
      if (px > W || py > H || px + s < 0 || py + s < 0) continue;
      g.fillStyle = FILL[c.biome] || FILL.wasteland;
      g.fillRect(px, py, s + 0.6, s + 0.6);
      const fam = FAM[c.factionOwner];
      if (fam && c.walkable) { g.strokeStyle = fam.color; g.globalAlpha = 0.65; g.lineWidth = Math.max(1, s * 0.08); g.strokeRect(px + 1, py + 1, s - 2, s - 2); g.globalAlpha = 1; }
      if (c.walkable && c.danger && s > 14) { g.fillStyle = 'rgba(220,70,50,.55)'; g.beginPath(); g.arc(px + s * 0.85, py + s * 0.15, Math.max(1.5, s * 0.06), 0, 7); g.fill(); }
      let i = 0;
      for (const b of c.buildings) {
        const bx = px + s * (0.25 + (i % 3) * 0.25), by = py + s * (0.35 + Math.floor(i / 3) * 0.3); i++;
        if (b.type === 7) {
          // станция метро: синий круг с «М», при крупном масштабе -- подпись
          const r = Math.max(5, s * 0.16);
          g.fillStyle = '#1a5fb4'; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, r * 0.18); g.stroke();
          g.fillStyle = '#fff'; g.font = `bold ${Math.round(r * 1.3)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('М', bx, by + r * 0.06);
          g.textBaseline = 'alphabetic';
          if (s > 46) { g.fillStyle = '#9cc8ff'; g.font = `${Math.round(Math.min(12, s * 0.16))}px sans-serif`; g.fillText(b.name.length > 18 ? b.name.slice(0, 17) + '…' : b.name, bx, by + r + 11, s * 1.6); }
        } else {
          g.fillStyle = b.type === 8 ? '#7a2e2e' : '#e0a040';
          g.beginPath(); g.arc(bx, by, Math.max(2, s * 0.09), 0, 7); g.fill();
        }
        if (tbld.has(b.id)) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, Math.max(4, s * 0.14), 0, 7); g.stroke(); }
      }
      if (tcells.has(c.cell)) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.strokeRect(px + 2, py + 2, s - 4, s - 4); }
      if (s > 34 && c.walkable && c.name) {
        g.fillStyle = 'rgba(240,225,200,.85)'; g.font = `${Math.round(Math.min(13, s * 0.2))}px sans-serif`; g.textAlign = 'center';
        g.fillText(c.name.length > 16 ? c.name.slice(0, 15) + '…' : c.name, px + s / 2, py + s - 4, s - 4);
      }
    }
    // маршруты метро: пунктир между станциями
    g.setLineDash([Math.max(2, s * 0.15), Math.max(2, s * 0.12)]); g.lineWidth = Math.max(1, s * 0.05); g.strokeStyle = 'rgba(70,190,210,.75)';
    for (const r of this.data.routes) {
      const [ax, ay] = r.fromCell.split(':').map(Number), [bx, by] = r.toCell.split(':').map(Number);
      g.beginPath(); g.moveTo(X(ax + 0.5), Y(ay + 0.5)); g.lineTo(X(bx + 0.5), Y(by + 0.5)); g.stroke();
    }
    g.setLineDash([]);
    if (this.sel && this.byCell[this.sel]) { const [x, y] = this.sel.split(':').map(Number); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.strokeRect(X(x) + 1, Y(y) + 1, s - 2, s - 2); }
    if (this.here) {
      const [x, y] = this.here.split(':').map(Number);
      g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 2;
      g.beginPath(); g.arc(X(x + 0.5), Y(y + 0.5), Math.max(4, s * 0.16), 0, 7); g.fill(); g.stroke();
    }
  }
}
