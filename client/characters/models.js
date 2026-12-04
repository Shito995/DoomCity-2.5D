import * as THREE from 'three';
import { monsterVisual, itemVisual } from './visuals.js';

// Процедурные low-poly модели. Позже их можно заменить GLB-моделями из assets/models/.
const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));

export function makeHuman(c) {
  const g = new THREE.Group();
  const mJ = M({ color: c.jacket }), mP = M({ color: c.pants }), mS = M({ color: c.skin }), mH = M({ color: c.hair }), mB = M({ color: 0x24180f });
  const add = (geo, mat, x, y, z, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
  const torso = add(new THREE.BoxGeometry(0.62, 0.78, 0.36), mJ, 0, 1.17, 0);
  const head = add(new THREE.BoxGeometry(0.4, 0.42, 0.4), mS, 0, 1.8, 0);
  add(new THREE.BoxGeometry(0.44, 0.14, 0.44), mH, 0, 2.05, 0);
  if (c.mask) {
    add(new THREE.BoxGeometry(0.42, 0.24, 0.06), M({ color: 0x111111 }), 0, 1.76, 0.21);
    for (const x of [-0.1, 0.1]) add(new THREE.BoxGeometry(0.08, 0.05, 0.02), M({ color: 0xff3010, emissive: 0xff2000, emissiveIntensity: 2 }), x, 1.84, 0.245);
  } else {
    for (const x of [-0.09, 0.09]) add(new THREE.BoxGeometry(0.07, 0.07, 0.02), M({ color: 0x111111 }), x, 1.84, 0.205);
  }
  const parts = { legs: [], boots: [], sleeves: [], hands: [] };   // для превью экипировки (0.14.4)
  const hip = (x) => { const h = new THREE.Group(); h.position.set(x, 0.78, 0); g.add(h); parts.legs.push(add(new THREE.BoxGeometry(0.24, 0.78, 0.28), mP, 0, -0.39, 0, h)); parts.boots.push(add(new THREE.BoxGeometry(0.26, 0.16, 0.36), mB, 0, -0.72, 0.04, h)); return h; };
  const sh = (x) => { const s = new THREE.Group(); s.position.set(x, 1.5, 0); g.add(s); parts.sleeves.push(add(new THREE.BoxGeometry(0.18, 0.72, 0.2), mJ, 0, -0.33, 0, s)); parts.hands.push(add(new THREE.BoxGeometry(0.16, 0.15, 0.16), mS, 0, -0.74, 0, s)); return s; };
  const lL = hip(-0.16), lR = hip(0.16), aL = sh(-0.42), aR = sh(0.42);
  if (c.pack) add(new THREE.BoxGeometry(0.46, 0.52, 0.22), M({ color: c.pack }), 0, 1.2, -0.3);
  if (c.spikes) for (const x of [-0.36, 0.36]) add(new THREE.ConeGeometry(0.1, 0.3, 6), M({ color: 0x999999, metalness: 0.7 }), x, 1.68, 0);
  g.userData = { kind: 'human', lL, lR, aL, aR, torso, head, parts };
  return g;
}

export function makeRat(color = 0x5b4a3c) {
  const g = new THREE.Group(); const m = M({ color }), pk = M({ color: 0xb07a70 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 1.1), m); body.position.y = 0.38; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.5), m); head.position.set(0, 0.45, 0.75); g.add(head);
  for (const x of [-0.14, 0.14]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), M({ color: 0xff2000, emissive: 0xff2000, emissiveIntensity: 2 })); e.position.set(x, 0.55, 1); g.add(e);
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), pk); ear.position.set(x * 1.3, 0.7, 0.65); g.add(ear);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1.1, 5), pk); tail.rotation.x = Math.PI / 2.3; tail.position.set(0, 0.3, -1); g.add(tail);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData = { kind: 'rat', body };
  return g;
}

export function makeDog(color = 0x4a3b2e) {
  const g = new THREE.Group(); const m = M({ color });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 1.3), m); body.position.y = 0.8; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.5), m); head.position.set(0, 1.05, 0.82); g.add(head);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.3), M({ color: 0x2a2018 })); snout.position.set(0, 0.95, 1.15); g.add(snout);
  for (const x of [-0.12, 0.12]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), M({ color: 0xffcc00, emissive: 0xffaa00, emissiveIntensity: 2 })); e.position.set(x, 1.13, 1.08); g.add(e); }
  const legs = [];
  for (const [x, z] of [[-0.18, 0.5], [0.18, 0.5], [-0.18, -0.5], [0.18, -0.5]]) {
    const p = new THREE.Group(); p.position.set(x, 0.6, z);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), m); l.position.y = -0.3; l.castShadow = true; p.add(l); g.add(p); legs.push(p);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.5), m); tail.position.set(0, 1, -0.8); tail.rotation.x = -0.5; g.add(tail);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData = { kind: 'dog', legs };
  return g;
}

// Арахноящер: восемь лап, спина и морда в роговых пластинах, хвост с шипом (описание из оригинала).
export function makeArachno(spikes = false) {
  const g = new THREE.Group();
  const shell = M({ color: 0x5a5a3a, roughness: 0.7 }), plate = M({ color: 0x77714c, roughness: 0.6 }), dark = M({ color: 0x2a281c });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 1.3), shell); body.position.y = 0.55; g.add(body);
  for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.36), plate); p.position.set(0, 0.8, -0.4 + k * 0.4); g.add(p); }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.45), plate); head.position.set(0, 0.6, 0.85); g.add(head);
  for (const x of [-0.13, 0.13]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), M({ color: 0x99ff33, emissive: 0x66cc00, emissiveIntensity: 2 })); e.position.set(x, 0.7, 1.08); g.add(e); }
  const legs = [];
  for (let k = 0; k < 4; k++) for (const sgn of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(sgn * 0.4, 0.55, -0.45 + k * 0.32);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), dark); l.position.set(sgn * 0.27, -0.12, 0); l.rotation.z = sgn * -0.6; p.add(l);
    g.add(p); legs.push(p);
  }
  const tail = new THREE.Group(); tail.position.set(0, 0.7, -0.65); g.add(tail);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.8), shell); t1.position.set(0, 0.25, -0.3); t1.rotation.x = -0.7; tail.add(t1);
  const sting = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 6), M({ color: 0xd8d0b0, metalness: 0.3 })); sting.position.set(0, 0.6, -0.55); sting.rotation.x = 0.8; tail.add(sting);
  if (spikes) for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.25, 5), M({ color: 0xb8b090 })); s.position.set(k % 2 ? 0.25 : -0.25, 0.95, -0.45 + Math.floor(k / 2) * 0.4); g.add(s); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData = { kind: 'arachno', legs, tail };
  return g;
}

export function makeCrab(color = 0xb0552e) {
  const g = new THREE.Group(); const m = M({ color }), dark = M({ color: 0x3a1a10 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 6), m); body.scale.set(1.25, 0.45, 1); body.position.y = 0.36; g.add(body);
  const legs = [];
  for (const sx of [-1, 1]) for (const k of [-0.22, 0, 0.22]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), m); l.position.set(sx * 0.58, 0.22, k); l.rotation.z = sx * 0.5; g.add(l); legs.push(l);
  }
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.34), m); c.position.set(sx * 0.42, 0.38, 0.55); g.add(c);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), dark); e.position.set(sx * 0.14, 0.6, 0.36); g.add(e);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData = { kind: 'crab', legs, body };
  return g;
}

export function animModel(m, moving, ph) {
  if (m.userData.avatar?.ready) { m.userData.avatar.pose(ph, moving); return; }   // 3D-герой (HeroAvatar)
  const u = m.userData, s = moving ? Math.sin(ph) : 0, k = moving ? 1 : 0;
  if (u.sprite) { u.sprite.position.y = u.sprite.userData.baseY + (moving ? Math.abs(s) * 0.07 : 0); return; }
  if (u.kind === 'human') { u.lL.rotation.x = s * 0.6; u.lR.rotation.x = -s * 0.6; u.aL.rotation.x = -s * 0.5; u.aR.rotation.x = s * 0.5 * k; }
  else if (u.kind === 'dog') u.legs.forEach((l, i) => { l.rotation.x = (i % 3 === 0 ? s : -s) * 0.7; });
  else if (u.kind === 'crab') u.legs.forEach((l, i) => { l.rotation.y = (i % 2 ? s : -s) * 0.4; });
  else if (u.kind === 'rat') u.body.position.y = 0.38 + Math.abs(s) * 0.06;
  else if (u.kind === 'arachno') { u.legs.forEach((l, i) => { l.rotation.y = (i % 2 ? s : -s) * 0.35; }); u.tail.rotation.x = Math.sin(ph * 0.5) * 0.15; }
}

// Оружие в правой руке (только внешний вид).
export function attachWeapon(model, weaponId) {
  const arm = model.userData.aR;
  if (!arm) return;
  if (model.userData.wpn) { arm.remove(model.userData.wpn); model.userData.wpn = null; }
  model.userData.wpnId = weaponId;
  const m = weaponMesh(weaponId);
  if (!m) return;
  arm.add(m);
  model.userData.wpn = m;
}

// Вид оружия для анимаций героя: огнестрел / холодное / кулаки (только графика)
export function weaponKind(weaponId) {
  const k = typeof weaponId === 'string' ? weaponId : itemVisual(weaponId)?.mesh;
  return !k ? null : ['pistol', 'shotgun', 'rifle'].includes(k) ? 'gun' : 'melee';
}

// Модель оружия в руке (только внешний вид). Положение — относительно плеча опущенной руки (кисть на y = −0.74).
export function weaponMesh(weaponId) {
  const kind = typeof weaponId === 'string' ? weaponId : itemVisual(weaponId)?.mesh;
  if (!kind) return null;
  // 0.15.5: оружие из нескольких частей (рукоять, клинок/ствол); длинная ось — вперёд (+Z), рукоять у кисти
  const g = new THREE.Group();
  const part = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const steel = M({ color: 0xb8bcc0, metalness: 0.85, roughness: 0.3 }), dark = M({ color: 0x26282a, metalness: 0.6, roughness: 0.45 });
  const wood = M({ color: 0x5a3a22, roughness: 0.8 }), tape = M({ color: 0x3a3028, roughness: 0.95 });
  if (kind === 'knife') {
    part(new THREE.BoxGeometry(0.035, 0.03, 0.11), tape, 0, 0, 0.0);                        // обмотанная рукоять
    part(new THREE.BoxGeometry(0.012, 0.045, 0.22), steel, 0, 0.004, 0.16);                 // клинок
    part(new THREE.BoxGeometry(0.012, 0.02, 0.05), steel, 0, 0.012, 0.29, 0.45);            // острие
  } else if (kind === 'machete') {
    part(new THREE.BoxGeometry(0.035, 0.03, 0.13), wood, 0, 0, 0);
    part(new THREE.BoxGeometry(0.012, 0.07, 0.5), steel, 0, 0.01, 0.31);
  } else if (kind === 'club') {
    part(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 6), M({ color: 0x6a5a4a, metalness: 0.5, roughness: 0.6 }), 0, 0, 0.3, Math.PI / 2);   // арматура
    for (const z of [0.1, 0.25, 0.4, 0.55]) part(new THREE.TorusGeometry(0.027, 0.006, 4, 8), dark, 0, 0, z);
  } else if (kind === 'pistol') {
    part(new THREE.BoxGeometry(0.035, 0.11, 0.05), dark, 0, -0.04, 0.0, -0.25);             // рукоять
    part(new THREE.BoxGeometry(0.04, 0.05, 0.22), dark, 0, 0.02, 0.07);                     // затвор
    part(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 6), steel, 0, 0.025, 0.2, Math.PI / 2);   // ствол
  } else {   // ружьё / дробовик / самопал (две руки)
    part(new THREE.BoxGeometry(0.05, 0.09, 0.3), wood, 0, -0.02, -0.12);                    // приклад
    part(new THREE.BoxGeometry(0.05, 0.06, 0.22), dark, 0, 0.01, 0.13);                     // коробка
    part(new THREE.CylinderGeometry(0.016, 0.016, 0.5, 8), dark, 0, 0.03, 0.47, Math.PI / 2);   // ствол
    part(new THREE.BoxGeometry(0.045, 0.045, 0.16), wood, 0, -0.01, 0.34);                  // цевьё
  }
  // для простой модели: кисть опущенной руки на y = −0.74 от плеча
  g.position.set(0, -0.72, kind === 'knife' ? 0.08 : 0.06);
  return g;
}

export function makeMonsterModel(type) {
  const v = monsterVisual(type);
  let mesh;
  if (v.model === 'human') { mesh = makeHuman(v.colors); if (v.weapon) attachWeapon(mesh, v.weapon); }
  else if (v.model === 'dog') mesh = makeDog(v.color);
  else if (v.model === 'arachno') mesh = makeArachno(v.spikes);
  else if (v.model === 'crab') mesh = makeCrab(v.color);
  else mesh = makeRat(v.color);
  if (v.scale) mesh.scale.setScalar(v.scale);
  return mesh;
}
