import * as THREE from 'three';

// RenderEngine — только графика: сцена, камера, свет, анимации, эффекты.
// Ничего не знает о правилах игры. Длительность анимаций не влияет на результаты.
export class RenderEngine {
  constructor(container = document.body) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2b211c);
    this.scene.fog = new THREE.Fog(0x2b211c, 30, 72);
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200);
    this.scene.add(new THREE.HemisphereLight(0x8a8fb8, 0x3a2a20, 0.62));
    const sun = this.sun = new THREE.DirectionalLight(0xffa868, 0.95);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
    sun.shadow.bias = -0.0006;
    this.scene.add(sun, sun.target);

    this.camOff = new THREE.Vector3(12, 17, 12);
    this.camLook = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.zoom = 1;
    this.zoomCur = 1;
    this.zoomOverride = null; // функция или число (бой)
    this.camDist = 1;         // отдаление камеры (ползунок 🔭), множитель к зуму
    this.viewShift = false;
    this.occlusionTarget = null;
    this.occlusionTargets = null;   // бой: все участники (дома, закрывающие любого из них, прозрачные)
    this.vpFrac = 1;                // доля высоты экрана под 3D-сцену (бой — верхние 54%)
    this.occluders = new Set();
    this.anims = [];
    this.updaters = [];
    this.ray = new THREE.Raycaster();
    this.occRay = new THREE.Raycaster();
    this.v2 = new THREE.Vector2();
    this.time = 0;
    this._last = performance.now();
    addEventListener('resize', () => this.resize());

    this.shotFx = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe080 }));
    this.shotFx.visible = false;
    this.scene.add(this.shotFx);
  }

  onUpdate(fn) { this.updaters.push(fn); }

  start() {
    const loop = (now) => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this.time += dt;
      for (const u of this.updaters) u(dt, this.time);
      this._runAnims(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  }

  // Анимация на dur секунд: fn(k), k от 0 до 1. Возвращает Promise.
  tween(dur, fn) {
    return new Promise(res => this.anims.push({ t: 0, dur, fn, done: res }));
  }

  _runAnims(dt) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k);
      if (k >= 1) { this.anims.splice(i, 1); a.done?.(); }
    }
  }

  setFocus(v, snap = false) { this.focus.set(v.x, 0, v.z); if (snap) this.camLook.copy(this.focus); }
  zoomBy(f, min, max) { this.zoom = Math.min(max, Math.max(min, this.zoom * f)); }
  setZoomOverride(z) { this.zoomOverride = z; }
  // Отдаление камеры: вместе с ним раздвигаются туман, тени и дальняя граница видимости.
  setDistance(k) {
    this.camDist = k;
    this.scene.fog.near = 30 * k; this.scene.fog.far = 72 * k;
    const sc = this.sun.shadow.camera, e = 24 * Math.max(1, k);
    Object.assign(sc, { left: -e, right: e, top: e, bottom: -e, far: 90 * Math.max(1, k) });
    sc.updateProjectionMatrix();
    this.camera.far = Math.max(200, 120 * k);
    this.camera.updateProjectionMatrix();
  }
  // Сколько пикселей внизу сцены закрыто (журнал боя): картинка сдвигается вверх на половину
  setBottomReserve(px) { px = Math.round(px || 0); if (this.bottomReserve !== px) { this.bottomReserve = px; this.applyView(); } }
  setViewShift(on) { if (this.viewShift !== on) { this.viewShift = on; this.applyView(); } }
  setOcclusionTarget(obj) { this.occlusionTarget = obj; }
  setOcclusionTargets(list) { this.occlusionTargets = list && list.length ? list : null; }
  // Сцена занимает верхнюю часть экрана (frac), снизу — панель управления; панели не перекрывают бойцов.
  setViewportFraction(frac) { if (this.vpFrac !== frac) { this.vpFrac = frac; this.resize(); } }
  get vpW() { return innerWidth; }
  get vpH() { return Math.round(innerHeight * this.vpFrac); }
  addOccluder(m) { this.occluders.add(m); }
  removeOccluder(m) { this.occluders.delete(m); }

  resize() {
    this.renderer.setSize(this.vpW, this.vpH);
    // Панель боя начинается ровно там, где кончается сцена (на телефоне 100vh ≠ innerHeight из-за адресной строки)
    document.documentElement.style.setProperty('--scene-h', this.vpH + 'px');
    this.applyView();
  }

  applyView() {
    const c = this.camera, W = this.vpW, H = this.vpH;
    c.aspect = W / H;
    if (this.viewShift) c.setViewOffset(W, H, 0, H * 0.24, W, H);
    else if (this.bottomReserve) c.setViewOffset(W, H, 0, this.bottomReserve / 2, W, H);   // 0.15.4: место под журнал боя внизу
    else c.clearViewOffset();
    c.updateProjectionMatrix();
  }

  _updateCamera(dt) {
    this.camLook.lerp(this.focus, 1 - Math.pow(0.002, dt));
    const zt = typeof this.zoomOverride === 'function' ? this.zoomOverride() : (this.zoomOverride ?? this.zoom);
    this.zoomCur += (zt - this.zoomCur) * Math.min(1, dt * 4);
    this.camera.position.copy(this.camLook).addScaledVector(this.camOff, this.zoomCur * this.camDist);
    this.camera.lookAt(this.camLook.x, this.camLook.y + 1, this.camLook.z);
    this.sun.position.set(this.camLook.x - 18, 28, this.camLook.z + 8);
    this.sun.target.position.copy(this.camLook);
    this._fadeOccluders(dt);
  }

  // Дома, закрывающие персонажа, становятся полупрозрачными.
  _fadeOccluders(dt) {
    const targets = this.occlusionTargets || (this.occlusionTarget ? [this.occlusionTarget] : []);
    if (!targets.length) return;
    const list = [...this.occluders], hits = new Set();
    // Прозрачными становятся только постройки, которые закрывают бойца от камеры (луч к ногам и к голове).
    for (const tgt of targets) {
      for (const y of [0.3, 1.2]) {
        const aim = tgt.position.clone(); aim.y = y;
        const dir = aim.clone().sub(this.camera.position), dist = dir.length();
        this.occRay.set(this.camera.position, dir.normalize());
        this.occRay.far = dist;
        for (const h of this.occRay.intersectObjects(list, true)) { let o = h.object; while (!o.userData.mats && o.parent) o = o.parent; hits.add(o); }
      }
    }
    for (const o of list) {
      const t = hits.has(o) ? 0.3 : 1;
      for (const m of o.userData.mats) m.opacity += (t - m.opacity) * Math.min(1, dt * 8);
      // контур и основание прозрачной постройки остаются видны — понятно, где стена
      const fade = 1 - o.userData.mats[0].opacity;
      if (fade > 0.02 && !o.userData.edges) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0 }));
        o.add(e); o.userData.edges = e;
      }
      if (o.userData.edges) { o.userData.edges.material.opacity = Math.min(1, fade * 1.4); o.userData.edges.visible = fade > 0.02; }
    }
  }

  pick(x, y, objects, recursive = true) {
    if (y > this.vpH) return null;                     // касание ниже сцены (панель)
    this.v2.set(x / this.vpW * 2 - 1, -(y / this.vpH) * 2 + 1);
    this.ray.setFromCamera(this.v2, this.camera);
    return this.ray.intersectObjects(objects, recursive)[0] || null;
  }

  toScreen(pos, yOffset = 0) {
    const v = new THREE.Vector3(pos.x, pos.y + yOffset, pos.z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.vpW, y: (-v.y * 0.5 + 0.5) * this.vpH };
  }

  // ---------- эффекты ----------
  floatText(obj, text, color) {
    const p = this.toScreen(obj.position, 2.4);
    const el = document.createElement('div');
    el.className = 'ft';
    el.textContent = text;
    el.style.color = color;
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  flash(obj) {
    obj.userData?.avatar?.mixer && obj.userData.avatar.hit();   // герою больно — анимация попадания
    obj.traverse(m => {
      if (m.isSprite) { m.material.color.setHex(0xff6060); setTimeout(() => m.material.color.setHex(0xffffff), 160); }
      if (m.isMesh && m.material.emissive) {
        const mt = m.material;
        if (mt.userData.em === undefined) mt.userData.em = mt.emissive.getHex();
        mt.emissive.setHex(0xaa0000);
      }
    });
    setTimeout(() => obj.traverse(m => { if (m.isMesh && m.material.userData?.em !== undefined) m.material.emissive.setHex(m.material.userData.em); }), 160);
  }

  lunge(a, b) {
    const from = a.position.clone();
    const dir = new THREE.Vector3().subVectors(b.position, a.position); dir.y = 0; dir.normalize();
    const arm = a.userData.aR;
    const av0 = a.userData.avatar; if (av0?.mixer) { a.rotation.y = Math.atan2(dir.x, dir.z); av0.attack(); }   // 0.15.6: настоящий удар
    return this.tween(0.32, k => {
      a.position.copy(from).addScaledVector(dir, Math.sin(k * Math.PI) * 0.6);
      if (arm) arm.rotation.x = -Math.sin(k * Math.PI) * 1.8;
      const av = a.userData.avatar; if (av?.ready && !av.mixer) { av.swing = Math.sin(k * Math.PI); av.pose(0, false); }
    }).then(() => { const av = a.userData.avatar; if (av) av.swing = 0; });
  }

  shot(a, b) {
    const from = a.position.clone(); from.y = 1.3;
    const to = b.position.clone(); to.y = 1.1;
    this.shotFx.visible = true;
    const av = a.userData.avatar?.ready ? a.userData.avatar : null;   // 3D-герой поднимает руку с оружием
    if (av) { const d = new THREE.Vector3().subVectors(b.position, a.position); a.rotation.y = Math.atan2(d.x, d.z); if (av.mixer) av.shoot(); else { av.aim = 1; av.pose(0, false); } }
    return this.tween(0.16, k => this.shotFx.position.lerpVectors(from, to, k)).then(() => { this.shotFx.visible = false; if (av) setTimeout(() => { av.aim = 0; }, 250); });
  }
}
