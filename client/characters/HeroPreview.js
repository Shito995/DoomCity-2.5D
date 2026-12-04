import * as THREE from 'three';
import { makeHuman, attachWeapon } from './models.js';
import { PLAYER_VISUAL, itemImageUrl } from './visuals.js';

// 3D-превью персонажа на экране снаряжения (0.14.4). Только графика: что надето, берётся из getInventory().slots.
// Вращение пальцем на 360°, дыхание и покачивание в покое, мягкий свет и тень.
// Для телефона: пиксели не больше 1.5×, тень 512 px, 30 кадров в секунду, рисуем только пока окно открыто.

const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0.05 }, o));
const PALETTE = [0x4a5a3a, 0x5a4a32, 0x3a3f44, 0x6a5030, 0x50402e, 0x2e3a30, 0x5e5a50, 0x704a2a];
const hashColor = (id) => PALETTE[Math.abs(Number(id) * 2654435761 | 0) % PALETTE.length];

// Цвет вещи — средний цвет её оригинальной картинки (если есть), иначе из палитры. Кэш по item_id.
const colorCache = new Map();
function itemColor(id) {
  if (colorCache.has(id)) return Promise.resolve(colorCache.get(id));
  const url = itemImageUrl(id);
  if (!url) { colorCache.set(id, hashColor(id)); return Promise.resolve(colorCache.get(id)); }
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3], s = d[i] + d[i + 1] + d[i + 2];
          if (a < 128 || s > 690 || s < 30) continue;   // фон и белые/чёрные края картинки не считаем
          r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
        }
        colorCache.set(id, n ? ((r / n) << 16) | ((gg / n) << 8) | (b / n) : hashColor(id));
      } catch { colorCache.set(id, hashColor(id)); }
      res(colorCache.get(id));
    };
    img.onerror = () => { colorCache.set(id, hashColor(id)); res(colorCache.get(id)); };
    img.src = url;
  });
}

export class HeroPreview {
  constructor(host) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: (devicePixelRatio || 1) <= 1.5, alpha: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.className = 'hp3d';
    host.appendChild(r.domElement);
    const sc = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    this.camera.position.set(0, 1.35, 5.6); this.camera.lookAt(0, 1.05, 0);
    sc.add(new THREE.HemisphereLight(0xffe6c0, 0x2a2018, 1.1));
    const key = new THREE.DirectionalLight(0xffd8a0, 2.2); key.position.set(2.5, 4, 3);
    key.castShadow = true; key.shadow.mapSize.set(512, 512); key.shadow.radius = 4;
    Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.5, bottom: -0.5, near: 0.5, far: 12 });
    sc.add(key);
    const rim = new THREE.DirectionalLight(0x88aaff, 0.6); rim.position.set(-3, 2.5, -3); sc.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.82, 40), new THREE.MeshBasicMaterial({ color: 0xa9783f, transparent: true, opacity: 0.35 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; sc.add(ring);
    this.pivot = new THREE.Group(); this.pivot.rotation.y = -0.35; sc.add(this.pivot);
    this.vel = 0; this.t = 0; this.alive = true;
    this._bindDrag();
    this._build();
    this.resize();
    this._ro = window.ResizeObserver ? new ResizeObserver(() => this.resize()) : null;
    this._ro?.observe(host);
    this._last = 0;
    const loop = (now) => { if (!this.alive) return; this._raf = requestAnimationFrame(loop); if (now - this._last < 33) return; const dt = Math.min(0.1, (now - (this._last || now)) / 1000); this._last = now; this._tick(dt); };
    this._raf = requestAnimationFrame(loop);
  }

  _build() {
    if (this.model) this.pivot.remove(this.model);
    this.model = makeHuman({ ...PLAYER_VISUAL.colors, pack: null });
    this.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); } });
    this.gear = new THREE.Group(); this.model.add(this.gear);
    this.pivot.add(this.model);
  }

  _bindDrag() {
    const el = this.renderer.domElement;
    let x0 = null, last = 0;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => { x0 = e.clientX; last = performance.now(); el.setPointerCapture(e.pointerId); this.vel = 0; this.drag = true; });
    el.addEventListener('pointermove', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, now = performance.now(); x0 = e.clientX;
      this.pivot.rotation.y += dx * 0.012;
      this.vel = dx * 0.012 / Math.max(0.016, (now - last) / 1000); last = now;
    });
    const end = () => { x0 = null; this.drag = false; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  resize() {
    const w = this.host.clientWidth || 200, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // фигура (≈2.2 м) целиком по высоте окна
    this.camera.fov = Math.max(26, Math.min(40, 30 * (1.5 / Math.max(0.6, h / w))));
    this.camera.updateProjectionMatrix();
  }

  // slots — из getInventory(): [{ slot, item:{id,kind,...}|null }]
  async setEquipment(slots) {
    const by = Object.fromEntries((slots || []).map(s => [s.slot, s.item]));
    const key = JSON.stringify(Object.entries(by).map(([k, v]) => [k, v?.id || 0]));
    if (key === this._key) return;
    this._key = key;
    const u = this.model.userData, gear = this.gear;
    gear.clear();
    const col = async (it, def) => it ? itemColor(it.id) : def;
    const P = PLAYER_VISUAL.colors;
    const [cArm, cLeg, cBoot, cGlove, cHead, cBag] = await Promise.all([col(by[3], P.jacket), col(by[4], P.pants), col(by[5], 0x24180f), col(by[6], P.skin), col(by[1], 0x4a4a40), col(by[1000], P.pack)]);
    if (!this.alive || key !== this._key) return;
    const put = (geo, mat, x, y, z, par = gear) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
    u.torso.material.color.setHex(P.jacket);
    u.parts.sleeves.forEach(s => s.material.color.setHex(P.jacket));
    u.parts.legs.forEach(l => l.material.color.setHex(by[4] ? cLeg : P.pants));
    u.parts.boots.forEach(b => b.material.color.setHex(cBoot));
    u.parts.hands.forEach(h => h.material.color.setHex(by[6] ? cGlove : P.skin));
    if (by[3]) {   // броник / куртка — жилет поверх туловища
      const m = M({ color: cArm, roughness: 0.75 });
      put(new THREE.BoxGeometry(0.68, 0.62, 0.42), m, 0, 1.22, 0);
      put(new THREE.BoxGeometry(0.2, 0.12, 0.44), m, -0.25, 1.55, 0); put(new THREE.BoxGeometry(0.2, 0.12, 0.44), m, 0.25, 1.55, 0);
      put(new THREE.BoxGeometry(0.66, 0.08, 0.44), M({ color: 0x2a2018 }), 0, 0.94, 0);
    }
    if (by[1]) put(new THREE.BoxGeometry(0.48, 0.2, 0.48), M({ color: cHead, metalness: 0.4, roughness: 0.5 }), 0, 2.08, 0).scale.set(1, 1, 1);
    if (by[7]) { const g = M({ color: 0x111111, metalness: 0.6, roughness: 0.2 }); put(new THREE.BoxGeometry(0.42, 0.08, 0.05), g, 0, 1.85, 0.21); }
    if (by[2]) put(new THREE.TorusGeometry(0.09, 0.015, 6, 14), M({ color: 0xc0a060, metalness: 0.8, roughness: 0.3 }), 0, 1.5, 0.2);
    if (by[9]) put(new THREE.TorusGeometry(0.1, 0.025, 6, 12), M({ color: 0xb08850, metalness: 0.7 }), 0, -0.62, 0, u.aR).rotation.x = Math.PI / 2;
    if (by[8]) put(new THREE.BoxGeometry(0.05, 0.05, 0.05), M({ color: 0xffd060, metalness: 0.9, roughness: 0.2, emissive: 0x402800 }), 0.07, -0.78, 0.06, u.aL);
    if (by[1000]) { const s = 0.85 + Math.min(0.5, (by[1000].slotAdd || 0) * 0.05); put(new THREE.BoxGeometry(0.46 * s, 0.52 * s, 0.22 * s), M({ color: cBag }), 0, 1.2, -0.3); }
    if (by.left) {   // левая рука: бутылка или вещь
      const drink = by.left.kind === 'drink';
      const m = drink ? put(new THREE.CylinderGeometry(0.05, 0.06, 0.28, 8), M({ color: 0x4a7a5a, transparent: true, opacity: 0.85, roughness: 0.2 }), 0, -0.85, 0.05, u.aL)
        : put(new THREE.BoxGeometry(0.1, 0.12, 0.36), M({ color: 0x3a3a3a, metalness: 0.5 }), 0, -0.74, 0.18, u.aL);
      m.userData.gear = true;
    }
    if (by.main) attachWeapon(this.model, by.main.id);
    else if (u.wpn) { u.aR.remove(u.wpn); u.wpn = null; u.wpnId = null; }
    this.model.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }

  _tick(dt) {
    this.t += dt;
    if (!this.drag) { this.pivot.rotation.y += this.vel * dt; this.vel *= Math.pow(0.04, dt); if (Math.abs(this.vel) < 0.02) this.vel = 0; }
    const u = this.model.userData, b = Math.sin(this.t * 1.7);
    u.torso.scale.set(1 + b * 0.012, 1 + b * 0.018, 1 + b * 0.02);           // дыхание
    this.gear.position.y = b * 0.006;
    u.head.position.y = 1.8 + b * 0.008;
    u.aL.rotation.z = 0.06 + b * 0.025; u.aR.rotation.z = -0.06 - b * 0.025;  // руки чуть в стороны, покачиваются
    u.aL.rotation.x = Math.sin(this.t * 0.6) * 0.04;
    this.model.rotation.y = Math.sin(this.t * 0.35) * 0.05;                   // переминается
    this.renderer.render(this.scene, this.camera);
  }

  // Портрет для досье: голова и плечи, одна картинка (без отдельного цикла)
  snapshot(w = 160, h = 160) {
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 20);
    cam.position.set(0.5, 1.75, 2.6); cam.lookAt(0, 1.62, 0);
    const rot = this.pivot.rotation.y; this.pivot.rotation.y = -0.25;
    const sz = new THREE.Vector2(); this.renderer.getSize(sz);
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, cam);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setSize(sz.x, sz.y, false); this.pivot.rotation.y = rot;
    return url;
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this._raf);
    this._ro?.disconnect();
    this.scene.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}
