import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import treesUrl from '../../assets/models/trees.glb?url';

// Деревья (0.16.0): Quaternius «Textured Stylized Trees» (CC0) — 20 моделей, ≈0.6 МБ (assets/models/trees.glb).
// Только внешний вид: где стоят деревья, решают данные клетки (props: tree), здесь — какое дерево и какого размера.
// В пустошах и городе — сухие деревья, в лесу — живые и сосны, в мёртвом лесу — мёртвые, у аномалий — берёзы.
const SETS = {
  forest: ['Tree_1', 'Tree_3', 'Tree_5', 'Tree_7', 'Tree_9', 'Pine_1', 'Pine_3', 'Pine_5', 'Birch_2', 'Birch_4', 'Birch_6', 'DeadTree_2'],
  island: ['Pine_1', 'Pine_3', 'Pine_5', 'Tree_3', 'Tree_7', 'DeadTree_4'],
  suburb: ['Tree_1', 'Tree_5', 'Tree_9', 'DeadTree_1', 'DeadTree_6', 'DeadBirch_3'],
  anomaly: ['DeadBirch_1', 'DeadBirch_3', 'DeadBirch_5', 'Birch_2', 'Birch_6'],
  deadwood: ['DeadTree_1', 'DeadTree_2', 'DeadTree_4', 'DeadTree_6', 'DeadTree_8', 'DeadTree_10', 'DeadBirch_1', 'DeadBirch_3', 'DeadBirch_5'],
  dead: ['DeadTree_1', 'DeadTree_2', 'DeadTree_4', 'DeadTree_6', 'DeadTree_8', 'DeadTree_10', 'DeadBirch_3']
};
const setFor = (biome) => SETS[biome] || SETS.dead;

let kit = null, loading = null;
export function loadTrees() {
  if (loading) return loading;
  loading = new Promise((res) => new GLTFLoader().load(treesUrl, (g) => {
    kit = {};
    for (const s of g.scenes) {
      s.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.userData.shared = true;   // общие геометрия и материалы — не удалять при выгрузке клетки
        for (const m of [].concat(o.material)) {
          if (m.map) m.map.encoding = THREE.LinearEncoding;   // как вся графика игры (без sRGB)
          if (/Leaves/.test(m.name)) { m.transparent = false; m.alphaTest = 0.5; m.side = THREE.DoubleSide; m.depthWrite = true; }
          m.roughness = 0.9; m.metalness = 0;
        }
      });
      kit[s.name] = s;
    }
    res(kit);
  }, undefined, () => res(null)));
  return loading;
}

// Детерминированно по месту: одно и то же дерево на одном месте при каждой загрузке клетки
const hash = (x, z) => { let h = Math.imul((x * 100) | 0, 73856093) ^ Math.imul((z * 100) | 0, 19349663); h ^= h >>> 13; return Math.abs(Math.imul(h, 0x5bd1e995)) >>> 0; };

// Модель дерева или null (набор ещё не загружен — останется простое дерево)
export function treeModel(biome, x, z) {
  if (!kit) return null;
  const set = setFor(biome), h = hash(x, z), src = kit[set[h % set.length]];
  if (!src) return null;
  const t = src.clone();
  const s = 0.75 + ((h >>> 8) % 100) / 100 * 0.45;   // 0.75…1.2
  t.scale.setScalar(s);
  t.rotation.y = ((h >>> 4) % 628) / 100;
  t.position.set(x, 0, z);
  return t;
}
