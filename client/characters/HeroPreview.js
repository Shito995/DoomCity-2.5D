import * as THREE from 'three';
import { HeroAvatar } from './HeroAvatar.js';
import { weaponMesh, weaponKind } from './models.js';
import { slotColor } from './itemColor.js';

// 3D-превью героя (окно персонажа, «Внешность», портрет). С 0.15.0 — та же модель HeroAvatar, что и в игре.
// Вращение пальцем на 360°, дыхание, мягкий свет и тень. Для телефона: пиксели ≤ 1.5×, тень 512, 30 к/с.
export class HeroPreview {
  constructor(host, { sexId = 1, look = {} } = {}) {
    this.host = host;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: (devicePixelRatio || 1) <= 1.5, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.className = 'hp3d';
    host.appendChild(r.domElement);
    const sc = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    sc.add(new THREE.HemisphereLight(0xffe6c0, 0x2a2018, 1.1));
    const key = new THREE.DirectionalLight(0xffd8a0, 2.0); key.position.set(2.5, 4, 3);
    key.castShadow = true; key.shadow.mapSize.set(512, 512); key.shadow.radius = 4;
    Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.5, bottom: -0.5, near: 0.5, far: 12 });
    sc.add(key);
    const rim = new THREE.DirectionalLight(0x88aaff, 0.7); rim.position.set(-3, 2.5, -3); sc.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.82, 40), new THREE.MeshBasicMaterial({ color: 0xa9783f, transparent: true, opacity: 0.35 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; sc.add(ring);
    this.pivot = new THREE.Group(); this.pivot.rotation.y = -0.35; sc.add(this.pivot);
    this.avatar = new HeroAvatar(this.pivot);
    this.vel = 0; this.alive = true;
    this.ready = this.avatar.build(sexId, look).then(() => this.avatar.model.traverse(o => { if (o.isMesh) o.castShadow = true; })).catch(() => {});
    this._bindDrag();
    this.resize();
    this._ro = window.ResizeObserver ? new ResizeObserver(() => this.resize()) : null;
    this._ro?.observe(host);
    this._last = 0;
    const loop = (now) => { if (!this.alive) return; this._raf = requestAnimationFrame(loop); if (now - this._last < 33) return; const dt = Math.min(0.1, (now - (this._last || now)) / 1000); this._last = now; this._tick(dt); };
    this._raf = requestAnimationFrame(loop);
  }

  async setAppearance(sexId, look) { await this.avatar.build(sexId, look); if (this._slots) this.setEquipment(this._slots, true); }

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
    // фигура (≈2 м) целиком: расстояние камеры по высоте окна
    const fov = 30, need = 2.35;
    this.camera.fov = fov;
    const dist = (need / 2) / Math.tan(fov * Math.PI / 360) / Math.min(1, w / h / 0.5);
    this.camera.position.set(0, 1.12, Math.max(4.6, dist)); this.camera.lookAt(0, 1.02, 0);
    this.camera.updateProjectionMatrix();
  }

  // slots — из getInventory(): [{ slot, item:{id,kind}|null }] → одежда, шлем, рюкзак, оружие
  async setEquipment(slots, force = false) {
    this._slots = slots;
    const by = Object.fromEntries((slots || []).map(s => [s.slot, s.item]));
    const key = JSON.stringify(Object.entries(by).map(([k, v]) => [k, v?.id || 0]));
    if (!force && key === this._key) return;
    this._key = key;
    const col = (slot) => by[slot] ? slotColor(slot, by[slot].id) : null;
    const [shirt, pants, boots, gloves, helmet, bag] = [col(3), col(4), col(5), col(6), col(1), col(1000)];
    if (!this.alive) return;
    await this.ready;
    this.avatar.setGear({ shirt, pants, boots, gloves, helmet, bag });
    this.avatar.setWeapon(by.main ? weaponMesh(by.main.id) : null, by.main ? weaponKind(by.main.id) : null);
  }

  _tick(dt) {
    if (!this.drag) { this.pivot.rotation.y += this.vel * dt; this.vel *= Math.pow(0.04, dt); if (Math.abs(this.vel) < 0.02) this.vel = 0; }
    this.avatar.pose(0, false);
    this.renderer.render(this.scene, this.camera);
  }

  // Портрет для досье: голова и плечи
  snapshot(w = 160, h = 160) {
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 20);
    cam.position.set(0.45, 1.86, 2.4); cam.lookAt(0, 1.76, 0);
    const rot = this.pivot.rotation.y; this.pivot.rotation.y = -0.25;
    this.avatar.pose(0, false);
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
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}
