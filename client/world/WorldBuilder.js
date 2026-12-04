import * as THREE from 'three';
import { tex } from '../engine/textures.js';
import { chunkOrigin } from '../../core/world/ChunkCoords.js';
import { treeModel } from './TreeKit.js';
import { kitModel } from './StreetKit.js';

// Строит 3D-группу чанка из ДАННЫХ чанка (data/chunks или ответ сервера).
// Размеры препятствий для логики берутся из тех же данных, а не из этих мешей.
const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9, metalness: 0 }, o));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

function makeSign(text, w = 6) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const c = cv.getContext('2d');
  c.fillStyle = 'rgba(22,14,9,.9)'; c.fillRect(0, 0, 512, 96); c.strokeStyle = '#d0903a'; c.lineWidth = 5; c.strokeRect(4, 4, 504, 88);
  c.fillStyle = '#f3c776'; c.font = 'bold 38px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 50);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false }));
  s.scale.set(w, w * 96 / 512, 1);
  return s;
}

// Знак метро над станцией (game.building type 7): синий круг с «М» — видно издалека (только графика).
function makeMetroSign() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
  c.fillStyle = '#1a5fb4'; c.beginPath(); c.arc(128, 128, 118, 0, 7); c.fill();
  c.lineWidth = 14; c.strokeStyle = '#ffffff'; c.stroke();
  c.fillStyle = '#ffffff'; c.font = 'bold 150px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('М', 128, 138);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false }));
  s.scale.set(2.6, 2.6, 1);
  return s;
}

export function buildChunk(def) {
  const o = chunkOrigin(def.cx, def.cy);
  const group = new THREE.Group();
  group.position.set(o.x, 0, o.z);
  group.name = 'chunk_' + def.cx + '_' + def.cy;
  const out = { group, clickable: [], occluders: [], doors: [], fires: [] };

  const plane = (p, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.d), M(p.color != null ? { map: tex(p.tex, p.rx, p.ry), color: p.color } : { map: tex(p.tex, p.rx, p.ry) }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, p.y ?? y, p.z); m.receiveShadow = true; group.add(m); return m;
  };
  for (const g of def.grounds || []) plane(g, 0);
  // дорога: модель из набора (kit), если загружен; иначе простая плоскость с текстурой
  for (const r of def.roads || []) {
    const k = r.kit && kitModel(r);
    if (k) group.add(k); else if (r.tex) plane(r, 0.02);
  }

  if (def.dashes) {
    const dash = M({ color: 0xb89a3a });
    const { rows, skipX, x0, x1 } = def.dashes;
    for (let x = x0; x < x1; x += 4) {
      if (skipX.some(s => Math.abs(x - s) < 4)) continue;
      for (const z of rows) {
        if (Math.random() < 0.25) continue;
        const d = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.18), dash);
        d.rotation.x = -Math.PI / 2; d.position.set(x, 0.03, z); group.add(d);
      }
    }
  }

  for (const b of def.buildings || []) makeBuilding(b, group, out, o);
  for (const p of def.props || []) makeProp(p, group, out, def);
  for (const d of def.decor || []) {
    if (d.type === 'kit') { const k = kitModel(d); if (k) group.add(k); continue; }   // люк, водосток, столбик, переход
    if (d.type === 'gateBar') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(d.w, 0.4, 0.4), M({ map: tex('tex_rust', 2, 1) }));
      bar.position.set(d.x, d.y, d.z); bar.castShadow = true; group.add(bar);
    } else if (d.type === 'puddle') {
      const pd = new THREE.Mesh(new THREE.CircleGeometry(d.r, 18), M({ color: 0x2a2620, roughness: 0.2, metalness: 0.3 }));
      pd.rotation.x = -Math.PI / 2; pd.position.set(d.x, 0.035, d.z); pd.scale.set(1, 0.7, 1); group.add(pd);
    } else if (d.type === 'glow') {
      // аномалия: зеленоватое свечение над землёй
      const gl = new THREE.Mesh(new THREE.CircleGeometry(d.r, 20), new THREE.MeshBasicMaterial({ color: 0x7cff8a, transparent: true, opacity: 0.22, depthWrite: false }));
      gl.rotation.x = -Math.PI / 2; gl.position.set(d.x, 0.05, d.z); group.add(gl);
      const pl = new THREE.PointLight(0x6cff7a, 0.9, 8, 1.6); pl.position.set(d.x, 1.2, d.z); group.add(pl);
    } else if (d.type === 'waterEdge') {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(80, 0.6, 0.3), M({ map: tex('tex_rust', 8, 1) }));
      rail.position.set(0, 0.6, d.z0 < 0 ? d.z1 : d.z0); rail.castShadow = true; group.add(rail);
    } else if (d.type === 'hole') {
      // нора: тёмная яма и камни вокруг
      const hole = new THREE.Mesh(new THREE.CircleGeometry(d.r, 20), new THREE.MeshBasicMaterial({ color: 0x080605 }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(d.x, 0.04, d.z); group.add(hole);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.22, 6, 18), M({ color: 0x4a3a2a }));
      rim.rotation.x = Math.PI / 2; rim.position.set(d.x, 0.08, d.z); rim.receiveShadow = true; group.add(rim);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2 + Math.random(), s = rnd(0.2, 0.45);
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), M({ color: pick([0x5d5248, 0x4a423a]) }));
        st.position.set(d.x + Math.cos(a) * (d.r + 0.4), s * 0.4, d.z + Math.sin(a) * (d.r + 0.4)); st.castShadow = true; group.add(st);
      }
    }
  }
  for (const s of def.signs || []) { const sp = makeSign(s.text, s.w); sp.position.set(s.x, s.y, s.z); sp.userData.sign = true; group.add(sp); }
  return out;
}

function makeBuilding(b, group, out, origin) {
  const r = (v) => Math.max(1, Math.round(v / 4));
  const opt = { roughness: 0.95, transparent: true };
  const sx = M({ map: tex(b.tex, r(b.d), r(b.h)), ...opt });
  const sz = M({ map: tex(b.tex, r(b.w), r(b.h)), ...opt });
  const rf = M({ map: tex('tex_roof', r(b.w), r(b.d)), ...opt });
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), [sx, sx, rf, rf, sz, sz]);
  m.position.set(b.x, b.h / 2, b.z); m.castShadow = m.receiveShadow = true; group.add(m);
  m.userData.mats = [sx, sz, rf];
  out.occluders.push(m);   // любая постройка может закрыть бойца (в бою поле часто заходит под дом)
  if (b.ruined) {
    for (let i = 0; i < 4; i++) {
      const cw = b.w * rnd(0.2, 0.45), cd = b.d * rnd(0.2, 0.45), ch = rnd(1, 3.2);
      const cm = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), [sx, sx, rf, rf, sz, sz]);
      cm.position.set(rnd(-b.w / 2 + cw / 2, b.w / 2 - cw / 2), b.h / 2 + ch / 2, rnd(-b.d / 2 + cd / 2, b.d / 2 - cd / 2));
      cm.castShadow = true; m.add(cm);
    }
    for (let i = 0; i < 5; i++) {
      const s = rnd(0.3, 0.9); const rb = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.6, s), M({ color: 0x6a645c }));
      const side = Math.random() < 0.5;
      rb.position.set(b.x + (side ? rnd(-b.w / 2, b.w / 2) : (Math.random() < 0.5 ? -1 : 1) * (b.w / 2 + 0.5)), s * 0.3, b.z + (side ? (Math.random() < 0.5 ? -1 : 1) * (b.d / 2 + 0.5) : rnd(-b.d / 2, b.d / 2)));
      rb.rotation.y = Math.random() * 3; rb.castShadow = true; group.add(rb);
    }
  }
  if (b.buildingId) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 0.2), M({ map: tex('tex_wood', 1, 1) }));
    door.position.set(b.door.x, 1.3, b.z + b.d / 2 + 0.05); group.add(door);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), M({ color: 0xffc070, emissive: 0xffa040, emissiveIntensity: 2 }));
    lamp.position.set(b.door.x, 2.95, b.z + b.d / 2 + 0.3); group.add(lamp);
    const pl = new THREE.PointLight(0xffa050, 1.3, 10, 1.6); pl.position.set(b.door.x, 2.8, b.z + b.d / 2 + 1); group.add(pl);
    const s = makeSign(b.type === 7 ? 'Ⓜ ' + b.name : b.name, 6.5); s.position.set(b.x, b.h + 1.1, b.z + b.d / 2); s.userData.sign = true; group.add(s);
    if (b.type === 7) {
      // знак «М» виден и в бою, и издалека; табличка с названием -- как у всех построек
      const m = makeMetroSign(); m.position.set(b.x, b.h + 3.2, b.z); group.add(m);
    }
    const doorWorld = { buildingId: b.buildingId, name: b.name, x: origin.x + b.door.x, z: origin.z + b.door.z,
      // войти можно с любой стороны постройки, не только у двери
      rect: { minX: origin.x + b.x - b.w / 2, maxX: origin.x + b.x + b.w / 2, minZ: origin.z + b.z - b.d / 2, maxZ: origin.z + b.z + b.d / 2 } };
    m.userData.door = doorWorld;
    out.clickable.push(m);
    out.doors.push(doorWorld);
  }
}

function makeProp(p, group, out, def = {}) {
  switch (p.type) {
    case 'car': {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.75, 4.2), M({ map: tex('tex_rust', 1, 2), color: 0x8a6a5a })); body.position.y = 0.55;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 2), M({ color: 0x1e1612 })); cab.position.set(0, 1.25, -0.2);
      for (const [wx, wz] of [[-1, 1.3], [1, 1.3], [-1, -1.3], [1, -1.3]]) {
        if (Math.random() >= 0.6) continue;
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 10), M({ color: 0x111111 })); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.25, wz); g.add(w);
      }
      g.add(body, cab); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.position.set(p.x, 0, p.z); g.rotation.y = p.rot || 0; group.add(g);
      break;
    }
    case 'barrel': {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 12), M({ map: tex('tex_rust', 1, 1) }));
      b.position.set(p.x, 0.52, p.z); b.castShadow = true; group.add(b);
      if (p.fire) {
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), M({ color: 0xffa030, emissive: 0xff6010, emissiveIntensity: 2.2, transparent: true, opacity: 0.9 }));
        fl.position.set(p.x, 1.45, p.z); group.add(fl);
        const pl = new THREE.PointLight(0xff7a2a, 2, 12, 1.5); pl.position.set(p.x, 2, p.z); group.add(pl);
        out.fires.push({ fl, pl, ph: Math.random() * 9 });
      }
      break;
    }
    case 'lamp': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 6), M({ color: 0x2a2a2a, metalness: 0.4 }));
      pole.position.set(p.x, 2.3, p.z); pole.castShadow = true; group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1), M({ color: 0x2a2a2a })); arm.position.set(p.x, 4.5, p.z + 0.45); group.add(arm);
      const on = Math.random() < 0.6;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), M({ color: on ? 0xffd590 : 0x444444, emissive: on ? 0xffb050 : 0, emissiveIntensity: 1.6 }));
      bulb.position.set(p.x, 4.38, p.z + 0.9); group.add(bulb);
      break;
    }
    case 'tree': {
      const model = treeModel(def.biome, p.x, p.z);   // 0.16.0: модель из набора деревьев (CC0)
      if (model) { group.add(model); break; }
      const mat = M({ color: 0x2e2218 }); const g = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 3.4, 6), mat); tr.position.y = 1.7; g.add(tr);
      for (let i = 0; i < 4; i++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.1, 1.6, 5), mat); br.position.set(0, rnd(2, 3.2), 0); br.rotation.set(rnd(0.5, 1.1), Math.random() * 6, 0); br.translateY(0.7); g.add(br); }
      g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.position.set(p.x, 0, p.z); group.add(g);
      break;
    }
    case 'wall': {
      // обломок стены разрушенного дома
      const w = new THREE.Mesh(new THREE.BoxGeometry(p.rot ? 0.7 : p.w, p.h, p.rot ? p.w : 0.7), M({ map: tex(pick(['tex_brick', 'tex_concrete']), Math.max(1, p.w / 3), Math.max(1, p.h / 3)) }));
      w.position.set(p.x, p.h / 2, p.z); w.castShadow = w.receiveShadow = true; group.add(w);
      break;
    }
    case 'crate': {
      const c = new THREE.Mesh(new THREE.BoxGeometry(p.s, p.s, p.s), M({ map: tex('tex_wood', 1, 1) }));
      c.position.set(p.x, p.s / 2, p.z); c.rotation.y = p.x % 1.3; c.castShadow = c.receiveShadow = true; group.add(c);
      break;
    }
    case 'rock': {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(p.s, 0), M({ color: pick([0x5d5248, 0x4a423a, 0x6b5f52]) }));
      r.scale.y = 0.65; r.position.set(p.x, p.s * 0.3, p.z); r.rotation.set(Math.random(), Math.random() * 6, 0); r.castShadow = r.receiveShadow = true; group.add(r);
      break;
    }
  }
}

export function disposeGroup(group) {
  group.traverse(o => {
    if (o.userData?.shared) return;   // деревья из набора: общие для всех клеток
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { m.map?.dispose(); m.dispose(); }
  });
}
