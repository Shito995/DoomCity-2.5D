import * as THREE from 'three';
import { animModel } from '../characters/models.js';

// CombatView — графика боя на непрерывном поле оригинала (10×7 единиц, координаты дробные).
// Поле привязано к месту боя на карте (snapshot.field.anchor). Сам ничего не рассчитывает:
// получает снимки и события от API и показывает их. Масштаб поля — только графика.
export class CombatView {
  constructor({ render }) {
    this.render = render;
    this.snapshot = null;
    this.units = new Map();
    this.field = null;
    const ringMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), ringMat(0xff3322, 0.9));
    this.ghost = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), ringMat(0x66e0ff, 0.55));
    this.reach = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 48), ringMat(0xffd27a, 0.45));
    this.me = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), ringMat(0x3399ff, 0.45));
    for (const m of [this.ring, this.ghost, this.reach, this.me]) { m.rotation.x = -Math.PI / 2; m.visible = false; render.scene.add(m); }
    // Куда можно шагнуть: 8 точек на расстоянии одного шага (ba=52, шаг = 1 по полю) от позиции «после плана».
    // Только подсказка интерфейса: сам шаг и его цена считаются в GameAPI.
    this.steps = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), ringMat(0x9fe870, 0.35));
      const rim = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 20), ringMat(0xc8ff9a, 0.9));
      for (const m of [disc, rim]) { m.rotation.x = -Math.PI / 2; g.add(m); }
      g.userData = { angle: i * 45, disc, rim }; g.visible = false; render.scene.add(g); this.steps.push(g);
    }
  }

  get S() { return this.snapshot.field.anchor.scale; }
  world(x, y) { const f = this.snapshot.field, a = f.anchor; return { x: a.x + (x - f.w / 2) * a.scale, z: a.z + (y - f.h / 2) * a.scale }; }
  fieldPos(wx, wz) { const f = this.snapshot.field, a = f.anchor; return { x: (wx - a.x) / a.scale + f.w / 2, y: (wz - a.z) / a.scale + f.h / 2 }; }
  get center() { return this.world(this.snapshot.field.w / 2, this.snapshot.field.h / 2); }

  _buildField() {
    const f = this.snapshot.field;
    if (this.field) this.render.scene.remove(this.field);
    const cv = document.createElement('canvas'); cv.width = 1000; cv.height = 700; const c = cv.getContext('2d');
    c.fillStyle = 'rgba(30,24,18,.25)'; c.fillRect(0, 0, 1000, 700);
    c.strokeStyle = 'rgba(240,200,120,.55)'; c.lineWidth = 3;
    for (let i = 1; i < f.w; i++) { c.beginPath(); c.moveTo(i * 100, 0); c.lineTo(i * 100, 700); c.stroke(); }
    for (let j = 1; j < f.h; j++) { c.beginPath(); c.moveTo(0, j * 100); c.lineTo(1000, j * 100); c.stroke(); }
    c.strokeStyle = 'rgba(240,200,120,.85)'; c.lineWidth = 6; c.strokeRect(3, 3, 994, 694);
    this.field = new THREE.Mesh(new THREE.PlaneGeometry(f.w * this.S, f.h * this.S), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    this.field.rotation.x = -Math.PI / 2;
    const c0 = this.center; this.field.position.set(c0.x, 0.05, c0.z);
    this.render.scene.add(this.field);
  }

  // Камера отъезжает так, чтобы поле поместилось на экране.
  // Камера держит в кадре бойца и всех живых противников: центр — середина их рамки, зум — по её размеру
  // и пропорциям области сцены (камера смотрит наискосок, поэтому рамка считается в осях экрана).
  frame() {
    const pts = [];
    for (const u of this.snapshot.units) { if (u.dead && u.kind !== 'player') continue; const m = this.units.get(u.id); if (m) pts.push({ x: m.position.x, y: 0, z: m.position.z }, { x: m.position.x, y: 1.6, z: m.position.z }); }
    // всё поле боя целиком — чтобы видеть карту боя и куда можно идти
    const f = this.snapshot.field;
    for (const [x, y] of [[0, 0], [f.w, 0], [0, f.h], [f.w, f.h]]) { const w = this.world(x, y); pts.push({ x: w.x, y: 0, z: w.z }); }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    const center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    // Подбираем зум по настоящей проекции камеры: самый крупный, при котором всё в кадре с полями 6%.
    const R = this.render, cam = this._probe || (this._probe = R.camera.clone());
    cam.aspect = R.camera.aspect; cam.fov = R.camera.fov; cam.updateProjectionMatrix();
    const v = new THREE.Vector3(), fits = (z) => {
      cam.position.set(center.x, 0, center.z).addScaledVector(R.camOff, z * R.camDist);
      cam.lookAt(center.x, 1, center.z); cam.updateMatrixWorld();
      return pts.every(p => { v.set(p.x, p.y, p.z).project(cam); return Math.abs(v.x) <= 0.94 && Math.abs(v.y) <= 0.92; });
    };
    let lo = 0.2, hi = 6;
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    return { center, zoom: hi };
  }
  zoomToFit() { return this.frame().zoom; }

  enter(snapshot, meshes) {
    this.snapshot = snapshot;
    this.units = meshes;
    this._buildField();
    for (const u of snapshot.units) {
      const m = this.units.get(u.id); if (!m) continue;
      const p = this.world(u.x, u.y); m.position.set(p.x, 0, p.z); animModel(m, false, 0);
    }
    for (const u of snapshot.units) if (u.kind === 'monster') this.face(u.id, 'player');
    const t = snapshot.units.find(u => u.kind === 'monster');
    if (t) this.face('player', t.id);
    this.update(snapshot, false);
  }

  face(id, targetId) {
    const a = this.units.get(id), b = this.units.get(targetId);
    if (a && b) a.rotation.y = Math.atan2(b.position.x - a.position.x, b.position.z - a.position.z);
  }

  update(snapshot, busy) {
    this.snapshot = snapshot;
    const me = snapshot.units.find(u => u.id === 'player');
    const planning = !busy && snapshot.phase === 'player' && !snapshot.result;
    const pm = this.units.get('player');
    if (pm && me) { this.me.visible = true; this.me.material.color.set(me.color || '#3399ff'); this.me.position.set(pm.position.x, 0.07, pm.position.z); }
    const pp = this.world(snapshot.planPos.x, snapshot.planPos.y);
    const moved = me && (Math.abs(snapshot.planPos.x - me.x) > 0.01 || Math.abs(snapshot.planPos.y - me.y) > 0.01);
    this.ghost.visible = planning && moved; this.ghost.position.set(pp.x, 0.08, pp.z);
    // кольцо дальности оружия вокруг позиции «после плана»
    const r = Math.max(0.3, (snapshot.weapon?.range || 1) * this.S);
    this.reach.visible = planning; this.reach.scale.set(r, r, 1); this.reach.position.set(pp.x, 0.085, pp.z);
    const f = snapshot.field, canStep = planning && snapshot.ap >= (snapshot.moveCost || 0);
    for (const g of this.steps) {
      const a = g.userData.angle * Math.PI / 180, fx = snapshot.planPos.x + Math.cos(a), fy = snapshot.planPos.y + Math.sin(a);
      const inside = fx >= 0 && fy >= 0 && fx <= f.w && fy <= f.h;
      const busyCell = snapshot.units.some(u => !u.dead && u.kind === 'monster' && Math.hypot(u.x - fx, u.y - fy) < 0.5);
      g.visible = planning && inside && !busyCell;
      if (!g.visible) continue;
      const w = this.world(fx, fy); g.position.set(w.x, 0.09, w.z);
      g.userData.disc.material.opacity = canStep ? 0.35 : 0.1; g.userData.rim.material.opacity = canStep ? 0.9 : 0.25;
      g.userData.fx = fx; g.userData.fy = fy;
    }
  }

  tick(dt) {
    const s = this.snapshot;
    if (!s) { this.ring.visible = false; return; }
    const t = s.units.find(u => u.id === s.targetId && !u.dead);
    const m = t && this.units.get(t.id);
    this.ring.visible = !!m && !s.result;
    if (this.ring.visible) { this.ring.position.set(m.position.x, 0.09, m.position.z); this.ring.rotation.z += dt; }
    const pm = this.units.get('player');
    if (pm && this.me.visible) this.me.position.set(pm.position.x, 0.07, pm.position.z);
  }

  hide() {
    this.snapshot = null;
    if (this.field) { this.render.scene.remove(this.field); this.field = null; }
    for (const m of [this.ring, this.ghost, this.reach, this.me, ...this.steps]) m.visible = false;
  }

  // Ближайшая точка шага к точке поля (если палец рядом с кружком) — угол шага.
  stepAngleNear(p) {
    let best = null;
    for (const g of this.steps) if (g.visible && Math.hypot(g.userData.fx - p.x, g.userData.fy - p.y) < 0.45) best = g.userData.angle;
    return best;
  }

  // Точка поля под пальцем (дробные координаты) или null.
  pickPoint(x, y) {
    if (!this.field) return null;
    const h = this.render.pick(x, y, [this.field], false);
    if (!h) return null;
    const p = this.fieldPos(h.point.x, h.point.z), f = this.snapshot.field;
    return p.x >= 0 && p.y >= 0 && p.x <= f.w && p.y <= f.h ? p : null;
  }

  pickUnit(x, y) {
    const list = this.snapshot.units.filter(u => u.kind === 'monster' && !u.dead).map(u => this.units.get(u.id)).filter(Boolean);
    const h = this.render.pick(x, y, list, true);
    if (!h) return null;
    let o = h.object; while (o.parent && !list.includes(o)) o = o.parent;
    for (const [id, m] of this.units) if (m === o) return id;
    return null;
  }

  _walk(mesh, to) {
    const from = mesh.position.clone(), p = this.world(to.x, to.y);
    if (Math.hypot(p.x - from.x, p.z - from.z) > 0.01) mesh.rotation.y = Math.atan2(p.x - from.x, p.z - from.z);
    return this.render.tween(0.26, k => {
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
        case 'move': { const m = this.units.get(ev.unitId); if (m) await this._walk(m, ev.to); break; }
        case 'attack': {
          const a = this.units.get(ev.attackerId), t = this.units.get(ev.targetId); if (!a || !t) break;
          this.face(ev.attackerId, ev.targetId);
          await (ev.calc && ev.calc.distance > 1.3 ? R.shot(a, t) : R.lunge(a, t));
          if (!ev.hit) R.floatText(t, ev.attackerId === 'player' ? 'промах' : 'мимо', '#cccccc');
          else { R.flash(t); R.floatText(t, (ev.crit ? '💥' : '') + '-' + ev.damage, ev.crit ? '#ffdd33' : '#ff5533'); }
          await wait(ev.attackerId === 'player' ? 80 : 200);
          break;
        }
        case 'blast': { const t = this.units.get(ev.targetId); if (t) { R.flash(t); R.floatText(t, '💥-' + ev.damage, '#ff9933'); } break; }
        case 'death': {
          const m = this.units.get(ev.unitId); if (!m) break;
          await R.tween(0.5, k => { m.rotation.z = k * Math.PI / 2; m.position.y = k * 0.2; });
          break;
        }
        case 'heal': { const m = this.units.get(ev.targetId || ev.unitId || 'player'); if (m) R.floatText(m, '+' + ev.amount, '#55ee66'); await wait(150); break; }
        case 'roundEffects': { const m = this.units.get(ev.unitId); if (m && ev.hpChange) R.floatText(m, (ev.hpChange > 0 ? '+' : '') + ev.hpChange, ev.hpChange > 0 ? '#55ee66' : '#cc3333'); break; }
        case 'fail': { const m = this.units.get(ev.unitId); if (m) R.floatText(m, ev.reason, '#ffb070'); await wait(250); break; }
        case 'turnEnd': await wait(120); break;
        default: break;
      }
    }
  }
}
