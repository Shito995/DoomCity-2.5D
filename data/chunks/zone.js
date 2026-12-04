// Чанки из карты оригинала (game.map): ОДНА КЛЕТКА КАРТЫ = ОДИН ЧАНК.
// Клетка [x:y] → чанк (cx = x, cy = −y): в оригинале y растёт на юг, в 3D юг — это +Z.
// Из оригинала: какие клетки есть, их названия и описания, проходимость (move_cost > 0),
// популяция тварей (pop_id), постройки (game.building) и их типы.
// Расстановка внутри клетки (где стоит дом, где камни) — придумана для 3D, на правила не влияет.
import { createRng } from '../../core/Rng.js';
import { chunkObstacles, propSize } from '../../core/world/WorldCollision.js';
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

// Места построек в клетке без наложений: до 6 -- как раньше (SLOTS), больше -- ряды
// по северному и южному краю (до 12), ещё больше -- по два ряда с каждой стороны,
// между рядами проход. Центр клетки и проходы к соседям свободны. Только графика.
export function layoutBuildings(n) {
  if (n <= SLOTS.length) return SLOTS.slice(0, n).map(([x, z]) => ({ x, z, w: 10, d: 7 }));
  const rows = n <= 12 ? [-16, 16] : [-21, 21, -9, 9];
  const d = n <= 12 ? 7 : 5, per = Math.ceil(n / rows.length), half = Math.ceil(per / 2), out = [];
  // по центру клетки -- проход к соседям (|x| < 5): дома только в полосах [-35, -5] и [5, 35]
  const span = 30 / half, w = Math.min(10, span - 1.6);
  rows.forEach((z) => {
    for (let k = 0; k < per && out.length < n; k++) {
      const side = k % 2 ? 1 : -1, idx = Math.floor(k / 2);
      out.push({ x: +(side * (5 + (idx + 0.5) * span)).toFixed(2), z, w: +w.toFixed(2), d });
    }
  });
  return out;
}

// Вид клетки по её названию в game.map (Река, Лес, Килкени-стрит, Развалины…) — ТОЛЬКО графика,
// на правила не влияет: проходимость, популяция и постройки — из оригинала.
export function biomeOf(cell) {
  const n = (cell.name || '').toLowerCase();
  if (!cell.walkable) {
    if (/болот/.test(n)) return 'swamp';
    if (/рек|вод|заводь|озер|море/.test(n)) return 'water';
    if (/границ/.test(n)) return 'border';
    return 'rubble';
  }
  if (/аномал|изменённ|изменен/.test(n)) return 'anomaly';
  if (/военн|олпк|передов|вч|укреплен|ангар/.test(n)) return 'military';
  if (/завод|пром\.|нии|фабрик/.test(n)) return 'industrial';
  if (/мост/.test(n)) return 'bridge';
  if (/стрит|роуд|вэй|сквер|дорог|площад|ул\.|пл\.|отель|комплекс/.test(n)) return 'street';
  if (/развалин|обломк|дом|владени|блок|двор/.test(n)) return 'ruins';
  if (/мёртв|мертв/.test(n)) return 'deadwood';
  if (/лес|сосн|глушь/.test(n)) return 'forest';
  if (/грязь|болот/.test(n)) return 'mud';
  if (/пригород|поля|берег/.test(n)) return 'suburb';
  if (/остров/.test(n)) return 'island';
  return 'wasteland';
}

// Земля, дороги и что разбросано по клетке — для каждого вида.
const BIOME = {
  wasteland:  { ground: 'tex_dirt', tint: 0xb8a58a, trees: 8, rocks: 16, cars: 1, walls: 0, lamps: 0, barrels: 1 },
  island:     { ground: 'tex_dirt', tint: 0xb0a890, trees: 6, rocks: 12, cars: 0, walls: 0, lamps: 0, barrels: 1 },
  mud:        { ground: 'tex_dirt', tint: 0x7a6a50, trees: 4, rocks: 10, cars: 1, walls: 0, lamps: 0, barrels: 2, puddles: 6 },
  forest:     { ground: 'tex_dirt', tint: 0x8a9a6a, trees: 34, rocks: 8, cars: 0, walls: 0, lamps: 0, barrels: 0 },
  deadwood:   { ground: 'tex_dirt', tint: 0x9a8a78, trees: 26, rocks: 12, cars: 0, walls: 0, lamps: 0, barrels: 0 },
  anomaly:    { ground: 'tex_dirt', tint: 0x8ab088, trees: 10, rocks: 14, cars: 1, walls: 0, lamps: 0, barrels: 0, glow: 5 },
  street:     { ground: 'tex_asphalt', tint: 0xffffff, road: true, trees: 2, rocks: 6, cars: 5, walls: 4, lamps: 6, barrels: 3 },
  ruins:      { ground: 'tex_concrete', tint: 0xc0b8ac, trees: 2, rocks: 18, cars: 2, walls: 9, lamps: 1, barrels: 2 },
  military:   { ground: 'tex_concrete', tint: 0xa8b0a0, trees: 1, rocks: 6, cars: 4, walls: 6, lamps: 3, barrels: 6, crates: 8 },
  industrial: { ground: 'tex_concrete', tint: 0xb0a898, trees: 1, rocks: 8, cars: 3, walls: 7, lamps: 3, barrels: 5, crates: 6 },
  suburb:     { ground: 'tex_dirt', tint: 0xb8b090, trees: 12, rocks: 8, cars: 2, walls: 5, lamps: 2, barrels: 1 },
  bridge:     { ground: 'tex_water', tint: 0xffffff, deck: true, trees: 0, rocks: 0, cars: 2, walls: 0, lamps: 4, barrels: 0 },
  camp:       { ground: 'tex_dirt', tint: 0xffffff, trees: 4, rocks: 6, cars: 0, walls: 0, lamps: 0, barrels: 4 }
};

function cellDef(key, cell) {
  const { cx, cy } = cellToChunk(key);
  const base = { cx, cy, cell: key, locationId: cell.infoId, name: (cell.name || '').trim(), description: cell.long || cell.short || '', factionOwner: cell.factionOwner || 0 };
  const biome = biomeOf(cell);
  if (cell.closed) {
    // Клетка, которой нет в пакете: видна, но закрыта завалом.
    return scatter({ ...base, closed: true, blocked: true, safe: true, biome: 'closed',
      grounds: [{ tex: 'tex_concrete', x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11 }], roads: [], buildings: [], props: [], decor: [],
      signs: [{ text: (base.name || 'Город') + ' — пока закрыто', x: 0, y: 3, z: 0, w: 7 }], spawns: null }, cell.x * 1000 + cell.y, 40);
  }
  if (!cell.walkable) {
    if (biome === 'border' || biome === 'rubble') {
      // Граница Города: стена из бетона и завалы (непроходимо, как в оригинале)
      return scatter({ ...base, blocked: true, safe: true, biome,
        grounds: [{ tex: 'tex_concrete', x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11, color: 0x8a8278 }], roads: [], buildings: [], props: [], decor: [],
        signs: [], spawns: null }, cell.x * 1000 + cell.y, 26);
    }
    return { ...base, water: true, blocked: true, safe: true, biome,
      grounds: [{ tex: 'tex_water', x: 0, z: 0, w: 80, d: 56, rx: 10, ry: 7, color: biome === 'swamp' ? 0x6a7a52 : 0xffffff }], buildings: [], props: [], decor: [], signs: [], spawns: null };
  }
  const blds = Object.values(BUILDINGS).filter(b => b.x === cell.x && b.y === cell.y && b.status === 1).sort((a, b) => a.bId - b.bId);
  const settled = blds.length > 0;
  const look = settled && ['wasteland', 'island', 'bridge'].includes(biome) ? 'camp' : biome;
  const B = BIOME[look] || BIOME.wasteland;
  const def = { ...base, biome: look, safe: !cell.popId, moveCost: cell.moveCost,
    grounds: [{ tex: B.ground, x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11, color: B.tint }],
    roads: [], buildings: [], props: [], decor: [], signs: [],
    spawns: cell.popId ? { popId: cell.popId, rect: { x0: -32, x1: 32, z0: -22, z1: 22 } } : null };
  if (settled) def.roads.push({ tex: 'tex_sidewalk', x: 0, z: -1, w: 58, d: 40, rx: 12, ry: 8, y: 0.02 });
  if (B.deck) def.roads.push({ tex: 'tex_concrete', x: 0, z: 0, w: 80, d: 16, rx: 16, ry: 3, y: 0.3, color: 0x9a9088 });
  // Табличка с названием рисуется на самой постройке (WorldBuilder) -- второй не нужно.
  layoutBuildings(blds.length).forEach((slot, i) => {
    const b = blds[i], L = LOOK[b.type] || { tex: 'tex_concrete', h: 4 };
    const { x, z, w, d } = slot, front = z < 0 ? 1 : -1; // дверь смотрит в центр клетки
    def.buildings.push({ buildingId: b.bId, name: b.name, type: b.type, x, z, w, d, h: L.h, tex: L.tex, ruined: !!L.ruined,
      door: { x, z: z + front * (d / 2 + 0.4) } });
  });
  if (B.road) streetCross(def);
  if (B.deck) {
    // мост: по воде идти нельзя, только по настилу
    def.decor.push({ type: 'waterEdge', z0: -28, z1: -8 }, { type: 'waterEdge', z0: 8, z1: 28 });
  }
  return scatter(def, cell.x * 1000 + cell.y, 0, B);
}

// Улица (0.17.0): перекрёсток в центре и 4 дороги к краям клетки из плиток набора (roads[].kit).
// Плитка с домом под ней не кладётся. У каждой плитки есть запасной вид (tex, w, d) — простая плоскость,
// если набор моделей не загрузился. Тот же формат будет у ручной расстановки через админку.
// Только графика: проходимость не меняется (тротуар и дорога — не препятствия).
const ROAD = { tex: 'tex_asphalt', rx: 1, ry: 3, y: 0.03, color: 0x8a8a8a };
const CROSS = 12.33, ROAD_W = 18;   // половина перекрёстка, ширина дороги с тротуарами
export function streetCross(def) {
  const hit = (x, z, w, d) => def.buildings.some(b => Math.abs(b.x - x) < (b.w + w) / 2 - 0.2 && Math.abs(b.z - z) < (b.d + d) / 2 - 0.2);
  const put = (e) => { e.rx = Math.max(1, Math.round(e.w / 6)); e.ry = Math.max(1, Math.round(e.d / 6)); if (!hit(e.x, e.z, e.w, e.d)) def.roads.push({ ...ROAD, ...e }); return !hit(e.x, e.z, e.w, e.d); };
  put({ kit: 'Street_4WayIntersection', x: 0, z: 0, w: CROSS * 2, d: CROSS * 2 });
  const arm = (from, to, n, horiz, sign) => {
    const len = (to - from) / n;
    for (let k = 0; k < n; k++) {
      const c = +(sign * (from + len * (k + 0.5))).toFixed(3);
      const ok = horiz ? put({ kit: 'Street_4Lane', x: c, z: 0, sx: +(len / 6).toFixed(4), w: len, d: ROAD_W })
                       : put({ kit: 'Street_4Lane', x: 0, z: c, rot: +(Math.PI / 2).toFixed(4), sx: +(len / 6).toFixed(4), w: ROAD_W, d: len });
      if (ok && k === 1) def.decor.push(horiz ? { type: 'kit', kit: 'Prop_ManholeCover', x: c, z: sign * 3 } : { type: 'kit', kit: 'Prop_ManholeCover', x: -3 * sign, z: c });
      if (ok && k === n - 1) def.decor.push(horiz ? { type: 'kit', kit: 'Prop_Drain', x: c, z: 5.6 } : { type: 'kit', kit: 'Prop_Drain', x: 5.6, z: c });
    }
  };
  arm(CROSS, 40, 5, true, 1); arm(CROSS, 40, 5, true, -1);
  arm(CROSS, 28, 3, false, 1); arm(CROSS, 28, 3, false, -1);
  // столбики на углах перекрёстка
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (!hit(sx * 10.6, sz * 10.6, 1, 1)) def.decor.push({ type: 'kit', kit: 'Prop_Bollard', x: sx * 10.6, z: sz * 10.6 });
}

// Камни, деревья и бочки — детерминированно (seed = клетка), чтобы клиент и логика видели один мир.
function scatter(def, seed, rubble = 0, B = null) {
  const rng = createRng(seed);
  const local = { ...def, cx: 0, cy: 0 };
  const doors = (def.buildings || []).map(b => b.door);
  // предмет занимает свой прямоугольник (propSize) + 1.5 зазора; у дверей -- 3 единицы свободно
  const free = (p) => {
    const sz = propSize(p) || [3.2, 3.2], hx = sz[0] / 2 + 1.5, hz = sz[1] / 2 + 1.5;
    if (doors.some(d => Math.abs(d.x - p.x) < hx + 1.5 && Math.abs(d.z - p.z) < hz + 1.5)) return false;
    return !chunkObstacles(local).some(o => p.x + hx > o.minX && p.x - hx < o.maxX && p.z + hz > o.minZ && p.z - hz < o.maxZ);
  };
  // центр клетки и «крест» дорог к соседям держим свободными, чтобы по городу можно было пройти
  const lane = (p) => { const sz = propSize(p) || [0, 0]; return Math.abs(p.x) < 5 + sz[0] / 2 || Math.abs(p.z) < 4 + sz[1] / 2; };
  const add = (n, gen) => { let k = 0, guard = 0; while (k < n && guard++ < 3000) { const p = gen(); if (lane(p)) continue; if (!free(p)) continue; local.props = [...local.props, p]; k++; } };
  const X = () => +rng.range(-36, 36).toFixed(2), Z = () => +rng.range(-25, 25).toFixed(2);
  if (rubble) {  // завал или граница: камни и обломки стен без проверки места (клетка всё равно непроходима)
    for (let k = 0; k < rubble; k++) local.props.push(rng.next() < 0.5
      ? { type: 'rock', x: +rng.range(-38, 38).toFixed(2), z: +rng.range(-26, 26).toFixed(2), s: +rng.range(0.8, 2.2).toFixed(2) }
      : { type: 'wall', x: +rng.range(-36, 36).toFixed(2), z: +rng.range(-24, 24).toFixed(2), w: +rng.range(3, 9).toFixed(1), h: +rng.range(1.5, 4.5).toFixed(1), rot: rng.next() < 0.5 ? 0 : 1 });
    return { ...def, props: local.props };
  }
  const M = B || BIOME.wasteland;
  if (def.biome === 'bridge') { const props = []; for (let k = 0; k < M.lamps; k++) props.push({ type: 'lamp', x: -30 + k * 20, z: k % 2 ? 7 : -7 }); return { ...def, props }; }
  add(M.walls || 0, () => ({ type: 'wall', x: X(), z: Z(), w: +rng.range(4, 10).toFixed(1), h: +rng.range(1.2, 5).toFixed(1), rot: rng.next() < 0.5 ? 0 : 1 }));
  add(M.cars || 0, () => ({ type: 'car', x: X(), z: Z(), rot: +(rng.next() * 3.14).toFixed(2) }));
  add(M.crates || 0, () => ({ type: 'crate', x: X(), z: Z(), s: +rng.range(0.8, 1.4).toFixed(2) }));
  add(M.trees || 0, () => ({ type: 'tree', x: X(), z: Z() }));
  add(M.rocks || 0, () => ({ type: 'rock', x: X(), z: Z(), s: +rng.range(0.5, 1.4).toFixed(2) }));
  add(M.lamps || 0, () => ({ type: 'lamp', x: X(), z: Z() }));
  if (def.biome === 'camp') add(M.barrels, () => ({ type: 'barrel', x: +rng.range(-14, 14).toFixed(2), z: +rng.range(-8, 8).toFixed(2), fire: rng.next() < 0.5 }));
  else add(M.barrels || 0, () => ({ type: 'barrel', x: X(), z: Z(), fire: rng.next() < 0.3 }));
  const decor = [...(def.decor || [])];
  for (let k = 0; k < (M.puddles || 0); k++) decor.push({ type: 'puddle', x: X(), z: Z(), r: +rng.range(1.5, 4).toFixed(1) });
  for (let k = 0; k < (M.glow || 0); k++) decor.push({ type: 'glow', x: X(), z: Z(), r: +rng.range(1.2, 3).toFixed(1) });
  return { ...def, props: local.props, decor };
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
