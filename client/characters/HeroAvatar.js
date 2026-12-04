import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'three/examples/jsm/utils/SkeletonUtils.js';
import heroM from '../../assets/models/hero/hero_m.glb?url';
import heroF from '../../assets/models/hero/hero_f.glb?url';
import hairUrl from '../../assets/models/hero/hair.glb?url';
import animsUrl from '../../assets/models/hero/anims.glb?url';
import skinML from '../../assets/models/hero/skin_m_light.webp?url';
import skinMD from '../../assets/models/hero/skin_m_dark.webp?url';
import skinFL from '../../assets/models/hero/skin_f_light.webp?url';
import skinFD from '../../assets/models/hero/skin_f_dark.webp?url';

// 3D-герой (0.15.0): модели Quaternius «Universal Base Characters» (CC0) — мужчина и женщина, кожа, причёски.
// Только внешний вид: пол, имя и облик приходят из API (snapshot.sexId / name / look), правила игры не трогаем.
// Анимаций в наборе нет — позы и ходьба делаются поворотом костей в коде (стойка, шаг, дыхание).
// Одежда — «оболочки»: части тела (по костям) чуть раздутые и окрашенные в цвет надетой вещи.

export const SKIN_TONES = [   // в наборе «light/dark» — это цвет белья; тон кожи задаём оттенком (умножение цвета)
  { id: 0, name: 'Светлая', tint: 0xffffff },
  { id: 1, name: 'Смуглая', tint: 0xe6c0a0 },
  { id: 2, name: 'Загорелая', tint: 0xc89270 },
  { id: 3, name: 'Тёмная', tint: 0x8a5a3c },
  { id: 4, name: 'Очень тёмная', tint: 0x5a3a28 }
];
// Причёски из набора; beard — борода (только мужская), none — лысый
export const HAIRSTYLES = {
  1: [['none', 'Лысый'], ['Hair_Buzzed', 'Короткая'], ['Hair_SimpleParted', 'С пробором'], ['Hair_Long', 'Длинная']],
  2: [['Hair_BuzzedFemale', 'Короткая'], ['Hair_Buns', 'Пучки'], ['Hair_Long', 'Длинная'], ['Hair_SimpleParted', 'С пробором'], ['none', 'Лысая']]
};
export const HAIR_COLORS = [0x2a1d14, 0x5a3a20, 0x8a6a3a, 0xc8a060, 0x9a9a9a, 0x7a2a1a];
export const DEFAULT_LOOK = { skin: 0, hair: 'Hair_Buzzed', hairColor: 0, beard: false };
export const normLook = (sexId, look = {}) => {
  const l = { ...DEFAULT_LOOK, ...look };
  const list = HAIRSTYLES[sexId === 2 ? 2 : 1];
  if (!list.some(h => h[0] === l.hair)) l.hair = list[0][0] === 'none' ? list[1][0] : list[0][0];
  if (sexId === 2) l.beard = false;
  return l;
};

let assets = null;
export function loadHeroAssets() {
  if (assets) return assets;
  const L = new GLTFLoader(), TL = new THREE.TextureLoader();
  const gltf = (u) => new Promise((res, rej) => L.load(u, res, undefined, rej));
  // Игра рисует без sRGB-преобразования (как и вся остальная графика) — текстуры берём «как есть», иначе герой темнее мира
  const tex = (u) => new Promise((res) => TL.load(u, (t) => { t.flipY = false; res(t); }, undefined, () => res(null)));
  const linear = (g) => { g.scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k of ['map', 'emissiveMap']) if (m[k]) { m[k].encoding = THREE.LinearEncoding; m[k].needsUpdate = true; } }); return g; };
  // анимации (Universal Animation Library) грузятся отдельно: не успели — герой двигается «по-старому» (повороты костей в коде)
  const anims = gltf(animsUrl).then(g => Object.fromEntries(g.animations.map(c => [c.name, c]))).catch(e => { console.warn('анимации героя не загрузились', e); return null; });
  assets = Promise.all([gltf(heroM), gltf(heroF), gltf(hairUrl), tex(skinML), tex(skinMD), tex(skinFL), tex(skinFD), anims])
    .then(([m, f, hair, ml, md, fl, fd, clips]) => ({ clips, body: { 1: linear(m), 2: linear(f) }, hair: linear(hair), skin: { 1: { light: ml, dark: md }, 2: { light: fl, dark: fd } } }));
  return assets;
}

// Ткань: шум, чтобы одежда не была «пластиком»
let fabricTex = null;
function fabric() {
  if (fabricTex) return fabricTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) { const v = 100 + Math.random() * 60 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1); }
  for (let y = 0; y < 128; y += 3) { g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, y, 128, 1); }
  fabricTex = new THREE.CanvasTexture(cv); fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping; 
  return fabricTex;
}

// Части тела для одежды (по главной кости вершины)
// компонент атрибута (в three 0.128 нет getComponent)
const comp = (a, i, k) => k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);

const REGION = {
  shirt: /^(spine_0[123]|clavicle_|upperarm_|lowerarm_|neck_01)/,
  pants: /^(pelvis|thigh_|calf_)/,
  boots: /^(foot_|ball_)/,
  gloves: /^(hand_|index_|middle_|pinky_|ring_|thumb_)/
};

export class HeroAvatar {
  static SCALE = 1.12;   // рост ≈ 2 м — как прежняя модель (двери, камера, поле боя рассчитаны на неё)
  // root — группа героя (её двигает PlayerController); внутри — скелетная модель
  constructor(root) {
    this.root = root;
    this.ready = false;
    this.key = null;
    this.t = Math.random() * 10;
  }

  async build(sexId = 1, look = {}) {
    const A = await loadHeroAssets();
    const sex = sexId === 2 ? 2 : 1, l = normLook(sex, look);
    const key = JSON.stringify([sex, l]);
    if (key === this.key) return;
    this.key = key;
    if (this.model) { this.root.remove(this.model); this._dispose(this.model); }
    this.body = null;
    const m = this.model = SkeletonUtils.clone(A.body[sex].scene);
    m.name = 'heroAvatar';
    m.scale.setScalar(HeroAvatar.SCALE);
    const bones = this.bones = {};
    m.traverse(o => {
      if (o.isBone) bones[o.name] = o;
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; o.material = o.material.clone(); }
      if (o.isSkinnedMesh && (!this.body || o.geometry.attributes.position.count > this.body.geometry.attributes.position.count)) this.body = o;   // тело — самая большая сетка
    });
    // кожа: светлая/тёмная текстура набора + оттенок
    const tone = SKIN_TONES[l.skin] || SKIN_TONES[0], bm = this.body.material;
    const map = A.skin[sex].dark;   // тёмное бельё
    if (map) { bm.map = map; bm.needsUpdate = true; }
    bm.color.setHex(tone.tint);
    bm.roughness = 0.75;
    bm.emissive = new THREE.Color(0x24180f);   // чуть подсветить: в сумерках города кожа иначе почти чёрная
    this.root.add(m);
    m.updateMatrixWorld(true);
    this._rest();
    // причёска и борода — к кости головы
    this._hair(A, l.hair, l.hairColor);
    if (l.beard) this._hair(A, 'Hair_Beard', l.hairColor, true);
    this.shells = {}; this.extras = {}; this.sockets = [];
    // 0.15.6: настоящие анимации — AnimationMixer по именам костей (скелет тот же, что у набора анимаций)
    this.clips = A.clips; this.mixer = A.clips ? new THREE.AnimationMixer(m) : null;
    this.actions = {}; this.loopName = null; this.oneShot = null; this._last = performance.now();
    this.ready = true;
    if (this.mixer) this._loop('Idle_Loop', 0);
    this.pose(0, false);
    if (this._pendingGear) this.setGear(this._pendingGear);
    if (this._pendingWeapon !== undefined) this.setWeapon(this._pendingWeapon, this.weaponKind);
  }

  _hair(A, name, colorIdx, extra = false) {
    if (!name || name === 'none') return;
    let src = null;
    A.hair.scene.traverse(o => { if (!src && o.name === name) src = o; });
    if (!src) return;
    const h = src.clone(true), head = this.bones.Head;
    h.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.setHex(HAIR_COLORS[colorIdx] ?? HAIR_COLORS[0]); o.castShadow = true; } });
    // причёски «Origin at 0» лежат в пространстве модели: переносим под кость головы, сохранив место
    this.model.updateMatrixWorld(true);
    h.applyMatrix4(new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(this.model.matrixWorld));
    head.add(h);
    if (!extra) this.hairObj = h;
  }

  // Поза покоя модели: запоминаем повороты костей и их «родительские» повороты в пространстве модели
  _rest() {
    const inv = new THREE.Quaternion().copy(this.model.getWorldQuaternion(new THREE.Quaternion())).invert();
    this.rest = {};
    for (const [n, b] of Object.entries(this.bones)) {
      const P = b.parent ? inv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())) : new THREE.Quaternion();
      this.rest[n] = { q: b.quaternion.clone(), P, Pi: P.clone().invert() };
    }
    // с какой стороны (по X модели) левая рука
    const v = new THREE.Vector3();
    this.bones.upperarm_l.getWorldPosition(v); this.model.worldToLocal(v);
    this.sideL = Math.sign(v.x) || 1;
  }

  // Повернуть кость на угол вокруг оси модели (поверх позы покоя); rs — список [ось, угол]
  _rot(name, rs) {
    const b = this.bones[name], r = this.rest[name];
    if (!b || !r) return;
    const R = new THREE.Quaternion();
    for (const [ax, a] of rs) R.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, a));
    b.quaternion.copy(r.Pi).multiply(R).multiply(r.P).multiply(r.q);
  }

  // Поза: ph — фаза шага, moving — идёт ли; плюс дыхание
  pose(ph, moving) {
    if (!this.ready) return;
    if (!this.mixer) { this._pose(ph, moving); return; }
    const now = performance.now(), dt = Math.min(0.1, (now - this._last) / 1000); this._last = now;
    if (!this.dead) this._loop(moving ? 'Jog_Fwd_Loop' : this._idleName());
    this.mixer.update(dt);
  }

  // ---------- анимации (Universal Animation Library, CC0) ----------
  _idleName() { return this.inCombat ? ({ gun: 'Pistol_Idle_Loop', melee: 'Sword_Idle' }[this.weaponKind] || 'Idle_Loop') : 'Idle_Loop'; }
  _action(name) {
    if (!this.clips?.[name]) return null;
    return this.actions[name] ||= this.mixer.clipAction(this.clips[name]);
  }
  // зацикленная анимация с плавным переходом (одиночная — доигрывается первой)
  _loop(name, fade = 0.2) {
    if (this.oneShot || name === this.loopName) return;
    const a = this._action(name); if (!a) return;
    const prev = this.loopName ? this._action(this.loopName) : null;
    a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.timeScale = name === 'Jog_Fwd_Loop' ? 1.3 : 1;   // бег под скорость героя 5.4 м/с
    a.play(); if (prev && fade) a.crossFadeFrom(prev, fade, false); else if (prev) prev.stop();
    this.loopName = name;
  }
  // одиночная анимация (удар, выстрел, попадание, смерть); hold — остаться в последнем кадре
  playOnce(name, { speed = 1, hold = false, fade = 0.08 } = {}) {
    if (!this.mixer) return 0;
    const a = this._action(name); if (!a) return 0;
    const from = this.oneShot ? this._action(this.oneShot) : this._action(this.loopName);
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = speed;
    a.play(); if (from && from !== a) a.crossFadeFrom(from, fade, false);
    this.oneShot = name;
    const dur = a.getClip().duration / speed;
    clearTimeout(this._osT);
    if (!hold) this._osT = setTimeout(() => { if (this.oneShot !== name) return; this.oneShot = null; const back = this.loopName; this.loopName = null; this._loop(back || 'Idle_Loop', 0.15); a.fadeOut(0.15); }, dur * 1000);
    return dur;
  }
  // боевые действия героя (вызывает RenderEngine): удар — по виду оружия, выстрел, попадание, смерть
  attack() { return this.weaponKind === 'gun' ? this.playOnce('Pistol_Shoot', { speed: 1.2 }) : this.weaponKind === 'melee' ? this.playOnce('Sword_Attack', { speed: 2.2 }) : this.playOnce((this._jab = !this._jab) ? 'Punch_Jab' : 'Punch_Cross', { speed: 1.6 }); }
  shoot() { return this.playOnce('Pistol_Shoot', { speed: 1.2 }); }
  hit() { if (!this.dead) this.playOnce(Math.random() < 0.5 ? 'Hit_Chest' : 'Hit_Head', { speed: 1.2 }); }
  die() { this.dead = true; return this.playOnce('Death01', { hold: true, speed: 1.1 }); }
  revive() { this.dead = false; this.oneShot = null; clearTimeout(this._osT); if (this.mixer) { this.mixer.stopAllAction(); this.loopName = null; this._loop('Idle_Loop', 0); } }
  setCombat(on) { this.inCombat = !!on; if (this.mixer && !this.oneShot) this._loop(this._idleName()); }
  _pose(ph, moving) {
    this.t = performance.now() / 1000;
    const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    // 0.15.5: бег (скорость героя 5.4 м/с): шаг ±0.75 рад; колено сгибается у ноги, которая идёт вперёд (cos > 0);
    // рука — противоположно ноге, локти согнуты; корпус чуть наклонён вперёд. Знаки: поворот −X — вперёд, +X колена — назад.
    const s = moving ? Math.sin(ph) : 0, c = moving ? Math.cos(ph) : 0, br = Math.sin(this.t * 1.7);
    const sL = this.sideL, down = 1.3 + (moving ? 0 : br * 0.02);
    const armSwing = moving ? s * 0.6 : Math.sin(this.t * 0.6) * 0.03;
    const elbow = moving ? -1.05 : -0.25;
    // руки вниз (из позы «Т»), локти, мах при беге (левая рука — назад, когда левая нога вперёд)
    this._rot('upperarm_l', [[Z, -sL * (down - (moving ? 0.12 : 0))], [X, armSwing]]);
    this._rot('upperarm_r', [[Z, sL * (down - (moving ? 0.12 : 0))], [X, -armSwing]]);
    // локоть: в позе покоя («Т») предплечье лежит вдоль X, поэтому сгиб «вперёд» — поворот вокруг Y (знак — по стороне руки)
    this._rot('lowerarm_l', [[Y, sL * elbow]]);
    this._rot('lowerarm_r', [[Y, -sL * elbow]]);
    if (this.aim) { this._rot('upperarm_r', [[Z, sL * (down - this.aim * 0.15)], [X, -this.aim * 1.45]]); this._rot('lowerarm_r', [[Y, 0]]); }   // выстрел: рука вперёд
    if (this.swing) { this._rot('upperarm_r', [[Z, sL * (down - this.swing * 0.5)], [X, -this.swing * 1.35]]); this._rot('lowerarm_r', [[Y, -sL * (-0.25 - this.swing * 0.4)]]); }   // удар в бою (RenderEngine.lunge)
    // кисти: правая сжата в кулак (держит оружие), левая чуть согнута. В позе «Т» пальцы лежат вдоль X ладонью вниз —
    // сгиб к ладони — поворот вокруг Z (знак по стороне руки). Кости пальцев ищем один раз.
    if (!this.fingers) this.fingers = Object.keys(this.bones).filter(n => /^(index|middle|ring|pinky)_0[123]_[lr]$/.test(n));
    for (const n of this.fingers) {
      const right = n.endsWith('_r'), side = right ? -sL : sL, j = +n.match(/_0(\d)_/)[1];
      const curl = right ? [0, 1.2, 1.35, 0.9][j] : [0, 0.35, 0.45, 0.3][j];
      this._rot(n, [[Z, -side * curl]]);
    }
    // ноги: бедро вперёд/назад, колено сгибается при выносе ноги вперёд
    this._rot('thigh_l', [[X, -s * 0.75]]);
    this._rot('thigh_r', [[X, s * 0.75]]);
    this._rot('calf_l', [[X, moving ? 0.15 + Math.max(0, c) * 1.1 : 0]]);
    this._rot('calf_r', [[X, moving ? 0.15 + Math.max(0, -c) * 1.1 : 0]]);
    // корпус: наклон при беге, дыхание, поворот плеч в такт
    this._rot('spine_01', [[X, moving ? 0.14 : 0]]);
    this._rot('spine_02', [[X, br * 0.012], [Y, moving ? -s * 0.12 : 0]]);
    this._rot('Head', [[X, moving ? -0.1 : 0], [Y, moving ? s * 0.06 : Math.sin(this.t * 0.4) * 0.06]]);
    if (this.bones.pelvis) this.model.position.y = moving ? Math.abs(Math.sin(ph)) * 0.05 - 0.03 : 0;   // подпрыгивание на шаге
  }

  // Одежда по надетым вещам: { shirt: 0xRRGGBB|null, pants, boots, gloves }
  setGear(gear) {
    if (!this.ready) { this._pendingGear = gear; return; }
    this._pendingGear = null;
    for (const [part, color] of Object.entries(gear)) {
      if (part === 'helmet' || part === 'bag') { this._extra(part, color); continue; }
      const sh = this.shells[part];
      if (!color) { if (sh) sh.visible = false; continue; }
      const mesh = sh || (this.shells[part] = this._shell(part));
      if (!mesh) continue;
      mesh.visible = true;
      mesh.material.color.setHex(color);
    }
  }

  // Оболочка: треугольники тела, все вершины которых принадлежат костям области, сдвинутые по нормали
  _shell(part) {
    const body = this.body, g = body.geometry, re = REGION[part];
    const bonesArr = body.skeleton.bones, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const n = g.attributes.position.count, inReg = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = comp(sw, i, k); if (w > bw) { bw = w; best = comp(si, i, k); } }
      inReg[i] = re.test(bonesArr[best]?.name || '') ? 1 : 0;
    }
    // треугольник берём, если хоть одна вершина в области — тогда между рубахой и штанами нет щели
    const idx = g.index ? g.index.array : null, tris = [], used = new Uint8Array(n);
    const cnt = idx ? idx.length : n;
    for (let t = 0; t < cnt; t += 3) {
      const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      if (inReg[a] || inReg[b] || inReg[c]) { tris.push(a, b, c); used[a] = used[b] = used[c] = 1; }
    }
    if (!tris.length) return null;
    const ng = new THREE.BufferGeometry();
    const pos = g.attributes.position.clone(), nor = g.attributes.normal;
    const inflate = part === 'shirt' ? 0.013 : part === 'pants' ? 0.009 : part === 'boots' ? 0.018 : 0.008;
    for (let i = 0; i < n; i++) if (used[i]) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * inflate, pos.getY(i) + nor.getY(i) * inflate, pos.getZ(i) + nor.getZ(i) * inflate);
    ng.setAttribute('position', pos);
    ng.setAttribute('normal', nor);
    if (g.attributes.uv) ng.setAttribute('uv', g.attributes.uv);
    ng.setAttribute('skinIndex', si); ng.setAttribute('skinWeight', sw);
    ng.setIndex(tris);
    const tex = fabric();
    const mat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.92, metalness: 0, map: tex, skinning: true, emissive: 0x161210 });   // skinning — для three 0.128
    if (part === 'boots') { mat.roughness = 0.6; }
    const sm = new THREE.SkinnedMesh(ng, mat);
    sm.bind(body.skeleton, body.bindMatrix);
    sm.castShadow = true; sm.frustumCulled = false;
    body.parent.add(sm);
    return sm;
  }

  // «Гнёзда» на костях, повёрнутые как сама модель (оружие, шлем, рюкзак): кости ориентированы по-разному,
  // а вещи проще ставить в осях модели (Y — вверх, Z — вперёд).
  _socket(boneName, ref, at) {
    const bone = this.bones[boneName], h = new THREE.Group();
    bone.add(h); this.sockets.push({ h, bone });
    this._alignSocket(h, bone, ref, at);
    return h;
  }
  // 0.15.5: гнездо выравнивается ОДИН раз — в позе покоя; дальше вещь двигается вместе с костью (кистью, головой)
  _alignSocket(h, bone, ref = 'Idle_Loop', at = 0) {
    const swing = this.swing, aim = this.aim; this.swing = 0; this.aim = 0;
    if (this.mixer && this.clips?.[ref]) {   // поза-образец из набора анимаций (кадр 0): в ней вещь смотрит вперёд
      const tmp = new THREE.AnimationMixer(this.model); tmp.clipAction(this.clips[ref]).play(); tmp.update(at);
      this.model.updateMatrixWorld(true);
      const qm = this.model.getWorldQuaternion(new THREE.Quaternion());
      h.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qm));
      tmp.stopAllAction(); tmp.uncacheRoot(this.model);
      this.swing = swing; this.aim = aim;
      return;
    }
    this._pose(0, false);
    this.model.updateMatrixWorld(true);
    const qm = this.model.getWorldQuaternion(new THREE.Quaternion());
    h.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qm));
    this.swing = swing; this.aim = aim;
  }

  // Оружие в правой руке: mesh из weaponMesh() (models.js) — его координаты даны от плеча, кисть на y = −0.74
  setWeapon(mesh, kind = null) {
    this.weaponKind = kind;   // 'gun' | 'melee' | null (кулаки) — какой удар и стойку показывать
    if (!this.ready) { this._pendingWeapon = mesh; return; }
    this._pendingWeapon = undefined;
    if (this.weapon) { this.weapon.parent?.remove(this.weapon); this.sockets = this.sockets.filter(s => s.h !== this.weapon); this.weapon = null; }
    if (!mesh) return;
    // огнестрел выравниваем по кадру выстрела (рука вытянута к цели) — тогда ствол смотрит на врага
    const h = this.weapon = this._socket('hand_r', this.weaponKind === 'gun' ? 'Pistol_Shoot' : this.weaponKind === 'melee' ? 'Sword_Idle' : 'Idle_Loop', this.weaponKind === 'gun' ? 0.12 : 0);
    h.position.set(0, 0.06, 0);
    mesh.rotation.x += 0.35;   // остриём вперёд-вниз, как держат в опущенной руке
    mesh.position.y += 0.74; mesh.position.multiplyScalar(0.9);
    h.add(mesh);
  }

  // Шлем и рюкзак — простые формы на костях (цвет — по картинке вещи)
  _extra(kind, color) {
    const cur = this.extras[kind];
    if (cur) { cur.visible = !!color; if (color) cur.userData.mat.color.setHex(color); return; }
    if (!color) return;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: kind === 'helmet' ? 0.5 : 0.9, metalness: kind === 'helmet' ? 0.35 : 0, map: kind === 'bag' ? fabric() : null });
    const h = this._socket(kind === 'helmet' ? 'Head' : 'spine_03');
    let m;
    if (kind === 'helmet') { m = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat); m.position.set(0, 0.085, 0.0); m.scale.set(1.05, 1.0, 1.15);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 20), mat); rim.rotation.x = Math.PI / 2; rim.position.y = 0.085; rim.scale.set(1.05, 1.15, 1); h.add(rim); }
    else { m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.14), mat); m.position.set(0, -0.08, -0.17); }
    m.castShadow = true; h.add(m);
    h.userData.mat = mat;
    this.extras[kind] = h;
  }

  _dispose(o) { o.traverse(x => { if (x.isMesh) { x.geometry !== this.body?.geometry && x.geometry?.dispose?.(); } }); }
}
