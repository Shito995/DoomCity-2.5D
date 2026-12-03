import * as THREE from 'three';
import { animModel } from '../characters/models.js';

// CombatView — графика боя: сетка, подсветка клеток, кольцо цели, анимации событий.
// Получает готовые снимки и события от API; сам ничего не рассчитывает.
export class CombatView {
  constructor({ render }) {
    this.render = render;
    this.snapshot = null;
    this.units = new Map(); // id → mesh
    this.grid = null;
    this.cells = [];
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), new THREE.MeshBasicMaterial({ color: 0xff3322, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false;
    render.scene.add(this.ring);
  }

  _buildGrid(n, cell) {
    if (this.grid && this.grid.userData.n === n && this.grid.userData.cell === cell) return;
    if (this.grid) { this.render.scene.remove(this.grid); this.cells.forEach(c => this.render.scene.remove(c)); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
    c.strokeStyle = 'rgba(240,200,120,.6)'; c.lineWidth = 3; const st = 512 / n;
    for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * st, 0); c.lineTo(i * st, 512); c.stroke(); c.beginPath(); c.moveTo(0, i * st); c.lineTo(512, i * st); c.stroke(); }
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(n * cell, n * cell), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    this.grid.rotation.x = -Math.PI / 2; this.grid.userData = { n, cell };
    this.render.scene.add(this.grid);
    this.cells = [];
    for (let k = 0; k < n * n; k++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cell * 0.9, cell * 0.9), new THREE.MeshBasicMaterial({ color: 0x44ff66, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; this.render.scene.add(m); this.cells.push(m);
    }
  }

  cellWorld(i, j) { const g = this.snapshot.grid; return { x: g.ox + i * g.cell, z: g.oz + j * g.cell }; }
  get center() { const g = this.snapshot.grid; return { x: g.ox + (g.n - 1) / 2 * g.cell, z: g.oz + (g.n - 1) / 2 * g.cell }; }

  // Камера отъезжает так, чтобы поле поместилось на экране (зависит от пропорций экрана).
  zoomToFit() {
    const g = this.snapshot.grid, half = g.n * g.cell * 0.8, vf = Math.tan(20 * Math.PI / 180), hf = vf * this.render.camera.aspect;
    return Math.min(2.4, Math.max(0.8, Math.max(half / hf, half * 0.7 / (vf * 0.5)) / 24));
  }

  enter(snapshot, meshes) {
    this.snapshot = snapshot;
    this.units = meshes;
    const g = snapshot.grid;
    this._buildGrid(g.n, g.cell);
    const c = this.center;
    this.grid.position.set(c.x, 0.06, c.z);
    this.grid.visible = true;
    for (const u of snapshot.units) {
      const m = this.units.get(u.id); if (!m) continue;
      const p = this.cellWorld(u.i, u.j); m.position.set(p.x, 0, p.z); animModel(m, false, 0);
    }
    const pl = this.units.get('player');
    for (const u of snapshot.units) if (u.kind === 'monster') this.face(u.id, 'player');
    const t = snapshot.units.find(u => u.kind === 'monster');
    if (pl && t) this.face('player', t.id);
    this.update(snapshot, false);
  }

  face(id, targetId) {
    const a = this.units.get(id), b = this.units.get(targetId);
    if (a && b) a.rotation.y = Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z);
  }

  update(snapshot, busy) {
    this.snapshot = snapshot;
    const g = snapshot.grid, me = snapshot.units.find(u => u.id === 'player');
    const reach = new Map(snapshot.reachable.map(r => [r.i * g.n + r.j, r.cost]));
    const planned = new Set((snapshot.plan || []).filter(a => a.type === 'step').map(a => a.i * g.n + a.j));
    const pp = snapshot.planPos;
    const showReach = !busy && snapshot.phase === 'player' && !snapshot.result;
    for (let i = 0; i < g.n; i++) for (let j = 0; j < g.n; j++) {
      const k = i * g.n + j, m = this.cells[k], p = this.cellWorld(i, j);
      m.position.set(p.x, 0.07, p.z); m.visible = true;
      if (g.blocked[k]) { m.material.color.setHex(0x000000); m.material.opacity = 0.4; }
      else if (me && i === me.i && j === me.j) { m.material.color.set(me.color || '#3399ff'); m.material.opacity = 0.5; } // цвет Семьи
      else if (pp && i === pp.i && j === pp.j) { m.material.color.setHex(0x66e0ff); m.material.opacity = 0.55; }
      else if (planned.has(k)) { m.material.color.setHex(0x66e0ff); m.material.opacity = 0.28; }
      else if (showReach && reach.has(k)) { m.material.color.setHex(0x44ff66); m.material.opacity = 0.25; }
      else m.material.opacity = 0;
    }
  }

  tick(dt) {
    const s = this.snapshot;
    if (!s) { this.ring.visible = false; return; }
    const t = s.units.find(u => u.id === s.targetId && !u.dead);
    const m = t && this.units.get(t.id);
    this.ring.visible = !!m && !s.result;
    if (this.ring.visible) { this.ring.position.set(m.position.x, 0.09, m.position.z); this.ring.rotation.z += dt; }
  }

  hide() {
    this.snapshot = null;
    if (this.grid) this.grid.visible = false;
    this.cells.forEach(c => { c.visible = false; });
    this.ring.visible = false;
  }

  pickCell(x, y) {
    if (!this.grid) return null;
    const h = this.render.pick(x, y, [this.grid], false);
    if (!h) return null;
    const g = this.snapshot.grid;
    const i = Math.round((h.point.x - g.ox) / g.cell), j = Math.round((h.point.z - g.oz) / g.cell);
    return i >= 0 && j >= 0 && i < g.n && j < g.n ? { i, j } : null;
  }

  pickUnit(x, y) {
    const list = this.snapshot.units.filter(u => u.kind === 'monster' && !u.dead).map(u => this.units.get(u.id)).filter(Boolean);
    const h = this.render.pick(x, y, list, true);
    if (!h) return null;
    let o = h.object; while (o.parent && !list.includes(o)) o = o.parent;
    for (const [id, m] of this.units) if (m === o) return id;
    return null;
  }

  _step(mesh, i, j) {
    const from = mesh.position.clone(), p = this.cellWorld(i, j);
    mesh.rotation.y = Math.atan2(p.x - from.x, p.z - from.z);
    return this.render.tween(0.22, k => {
      mesh.position.x = from.x + (p.x - from.x) * k;
      mesh.position.z = from.z + (p.z - from.z) * k;
      animModel(mesh, true, k * Math.PI * 2);
    }).then(() => animModel(mesh, false, 0));
  }

  // Последовательно проигрывает события из ответа API.
  async play(events, { onEvent } = {}) {
    const R = this.render, wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (const ev of events) {
      onEvent?.(ev);
      switch (ev.type) {
        case 'move': {
          const m = this.units.get(ev.unitId); if (!m) break;
          for (const c of ev.path) await this._step(m, c.i, c.j);
          break;
        }
        case 'attack': {
          const a = this.units.get(ev.attackerId), t = this.units.get(ev.targetId); if (!a || !t) break;
          this.face(ev.attackerId, ev.targetId);
          await (ev.ranged ? R.shot(a, t) : R.lunge(a, t));
          if (!ev.hit) R.floatText(t, ev.attackerId === 'player' ? 'промах' : 'мимо', '#cccccc');
          else { R.flash(t); R.floatText(t, '-' + ev.damage, ev.crit ? '#ffdd33' : '#ff5533'); }
          await wait(ev.attackerId === 'player' ? 60 : 250);
          break;
        }
        case 'death': {
          const m = this.units.get(ev.unitId); if (!m) break;
          await R.tween(0.5, k => { m.rotation.z = k * Math.PI / 2; m.position.y = k * 0.2; });
          break;
        }
        case 'heal': { const m = this.units.get(ev.unitId); if (m) R.floatText(m, '+' + ev.amount, '#55ee66'); break; }
        case 'fail': { const m = this.units.get(ev.unitId); if (m) R.floatText(m, ev.reason, '#ffb070'); await wait(300); break; }
        case 'turnEnd': await wait(150); break;
        default: break;
      }
    }
  }
}
