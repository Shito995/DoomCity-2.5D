// Чанки из карты оригинала (game.map): ОДНА КЛЕТКА КАРТЫ = ОДИН ЧАНК.
// Клетка [x:y] → чанк (cx = x, cy = −y): в оригинале y растёт на юг, в 3D юг — это +Z.
// Из оригинала: какие клетки есть, их названия и описания, проходимость (move_cost > 0),
// популяция тварей (pop_id), постройки (game.building) и их типы.
// Расстановка внутри клетки (где стоит дом, где камни) — придумана для 3D, на правила не влияет.
import { createRng } from '../../core/Rng.js';
import { chunkObstacles } from '../../core/world/WorldCollision.js';
import { MAP, BUILDINGS, DB } from '../registry.js';

export const cellToChunk = (key) => { const [x, y] = key.split(':').map(Number); return { cx: x, cy: -y }; };
export const chunkToCell = (cx, cy) => `${cx}:${-cy}`;

// Вид постройки по типу оригинала (game.building_type) — только для 3D.
const LOOK = {
  0: { tex: 'tex_rust', h: 4 },          // магазин
  1: { tex: 'tex_wood', h: 3.5 },        // ломбард
  2: { tex: 'tex_brick', h: 7 },         // храм
  3: { tex: 'tex_brick', h: 4.5 },       // госпиталь
  4: { tex: 'tex_rust', h: 4 },          // мастерская
  7: { tex: 'tex_concrete', h: 2.6 },    // метро / туннель
  8: { tex: 'tex_concrete', h: 3, ruined: true }, // руины
  9: { tex: 'tex_concrete', h: 6 },      // ситихол (Штаб)
  14: { tex: 'tex_wood', h: 3 },         // тренировка
  16: { tex: 'tex_wood', h: 2.2 }        // рыбалка
};
const SLOTS = [[-21, -14], [0, -16], [21, -14], [-24, 11], [24, 11], [0, 16]];

function cellDef(key, cell) {
  const { cx, cy } = cellToChunk(key);
  const base = { cx, cy, cell: key, locationId: cell.infoId, name: (cell.name || '').trim(), description: cell.long || cell.short || '', factionOwner: cell.factionOwner || 0 };
  if (cell.closed) {
    // Клетка города, которая ещё не перенесена: видна, но закрыта завалом.
    return scatter({ ...base, closed: true, blocked: true, safe: true, biome: 'closed',
      grounds: [{ tex: 'tex_concrete', x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11 }], roads: [], buildings: [], props: [], decor: [],
      signs: [{ text: (base.name || 'Город') + ' — пока закрыто', x: 0, y: 3, z: 0, w: 7 }], spawns: null }, cell.x * 1000 + cell.y, 40);
  }
  if (!cell.walkable) {
    return { ...base, water: true, blocked: true, safe: true, biome: 'water',
      grounds: [{ tex: 'tex_water', x: 0, z: 0, w: 80, d: 56, rx: 10, ry: 7 }], buildings: [], props: [], decor: [], signs: [], spawns: null };
  }
  const blds = Object.values(BUILDINGS).filter(b => b.x === cell.x && b.y === cell.y && b.status === 1).sort((a, b) => a.bId - b.bId);
  const settled = blds.length > 0;
  const def = { ...base, biome: settled ? 'camp' : 'wasteland', safe: !cell.popId, moveCost: cell.moveCost,
    grounds: [{ tex: 'tex_dirt', x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11 }],
    roads: settled ? [{ tex: 'tex_sidewalk', x: 0, z: -1, w: 58, d: 40, rx: 12, ry: 8, y: 0.02 }] : [],
    buildings: [], props: [], decor: [], signs: [],
    spawns: cell.popId ? { popId: cell.popId, rect: { x0: -32, x1: 32, z0: -22, z1: 22 } } : null };
  blds.forEach((b, i) => {
    const [x, z] = SLOTS[i % SLOTS.length], L = LOOK[b.type] || { tex: 'tex_concrete', h: 4 };
    const w = 10, d = 7, front = z < 0 ? 1 : -1; // дверь смотрит в центр клетки
    def.buildings.push({ buildingId: b.bId, name: b.name, type: b.type, x, z, w, d, h: L.h, tex: L.tex, ruined: !!L.ruined,
      door: { x, z: z + front * (d / 2 + 0.4) } });
    def.signs.push({ text: b.name, x, y: L.h + 1.4, z: z + front * (d / 2), w: Math.min(7, 1.2 + b.name.length * 0.28) });
  });
  return scatter(def, cell.x * 1000 + cell.y);
}

// Камни, деревья и бочки — детерминированно (seed = клетка), чтобы клиент и логика видели один мир.
function scatter(def, seed, rubble = 0) {
  const rng = createRng(seed);
  const local = { ...def, cx: 0, cy: 0 };
  const free = (x, z, r) => !chunkObstacles(local).some(o => x + r > o.minX - 1.5 && x - r < o.maxX + 1.5 && z + r > o.minZ - 1.5 && z - r < o.maxZ + 1.5);
  const add = (n, gen) => { let k = 0, guard = 0; while (k < n && guard++ < 3000) { const p = gen(); if (Math.abs(p.x) < 5 || Math.abs(p.z) < 4) continue; if (!free(p.x, p.z, 1.6)) continue; local.props = [...local.props, p]; k++; } };
  if (rubble) {  // завал: камни без проверки свободного места (клетка всё равно непроходима)
    for (let k = 0; k < rubble; k++) local.props.push({ type: 'rock', x: +rng.range(-38, 38).toFixed(2), z: +rng.range(-26, 26).toFixed(2), s: +rng.range(0.8, 2.2).toFixed(2) });
    return { ...def, props: local.props };
  }
  const camp = def.biome === 'camp';
  add(camp ? 4 : 10, () => ({ type: 'tree', x: +rng.range(-36, 36).toFixed(2), z: +rng.range(-25, 25).toFixed(2) }));
  add(camp ? 6 : 18, () => ({ type: 'rock', x: +rng.range(-36, 36).toFixed(2), z: +rng.range(-25, 25).toFixed(2), s: +rng.range(0.5, 1.4).toFixed(2) }));
  if (camp) add(4, () => ({ type: 'barrel', x: +rng.range(-14, 14).toFixed(2), z: +rng.range(-8, 8).toFixed(2), fire: rng.next() < 0.5 }));
  return { ...def, props: local.props };
}

export const ZONE_CHUNKS = Object.fromEntries(Object.entries(MAP).map(([key, cell]) => {
  const d = cellDef(key, cell);
  return [`${d.cx}_${d.cy}`, d];
}));
export const START_CELL = DB.zone.starts[0];
export const CAPITAL_CELLS = DB.zone.capitals;
// Точка появления: в центре клетки, чуть южнее (на площади перед постройками).
for (const key of [START_CELL, ...Object.values(CAPITAL_CELLS)]) {
  const { cx, cy } = cellToChunk(key), d = ZONE_CHUNKS[`${cx}_${cy}`];
  if (d) { d.spawnPoint = { x: 0, z: 4 }; d.respawnPoint = { x: 0, z: 4 }; }
}
