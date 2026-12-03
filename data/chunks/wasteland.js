// Чанк (0, 1) к северу от Кросс-стрит. Координаты ЛОКАЛЬНЫЕ.
// locationId — info_id клетки оригинала («Bare land» 3000908). Расстановка — тестовая.
// Деревья и камни расставляются детерминированно (seed), чтобы клиент и логика видели один и тот же мир.
import { createRng } from '../../core/Rng.js';
import { chunkObstacles } from '../../core/world/WorldCollision.js';
import { LOCATIONS } from '../registry.js';

const H = Math.PI / 2;

const base = {
  cx: 0, cy: 1,
  locationId: 3000908,
  name: LOCATIONS[3000908].name,
  biome: 'wasteland',
  description: LOCATIONS[3000908].long,
  safe: false,
  grounds: [{ tex: 'tex_dirt', x: 0, z: 0, w: 80, d: 56, rx: 16, ry: 11 }],
  roads: [{ tex: 'tex_asphalt', x: 0, z: 13, w: 6, d: 30, rx: 1, ry: 5, y: 0.02 }],
  dashes: null,
  buildings: [
    { x: -20, z: 7, w: 6, d: 0.8, h: 2.5, tex: 'tex_concrete' },
    { x: 20, z: 14, w: 0.8, d: 7, h: 3, tex: 'tex_concrete' },
    { x: 8, z: -16, w: 9, d: 0.8, h: 2, tex: 'tex_concrete' },
    { x: -28, z: -6, w: 0.8, d: 6, h: 3.5, tex: 'tex_concrete' },
    { x: 24, z: -10, w: 5, d: 5, h: 3, tex: 'tex_concrete', ruined: true }
  ],
  props: [
    { type: 'car', x: -12, z: 12, rot: 0 },
    { type: 'car', x: 18, z: -4, rot: H },
    { type: 'car', x: -25, z: -16, rot: 0 }
  ],
  // Логова и норы — места из оригинала: «Rat House» (#1000461) и «Arachno-Lizard's Lair» (#1000394…1000398)
  decor: [
    { type: 'hole', locationId: 1000461, x: -8, z: 18, r: 1.4 },
    { type: 'hole', locationId: 1000394, x: 14, z: -20, r: 1.2 },
    { type: 'hole', locationId: 1000394, x: -22, z: -14, r: 1.0 }
  ],
  signs: [
    { text: LOCATIONS[1000461].name, x: -8, y: 2.6, z: 18, w: 3.6 },
    { text: LOCATIONS[1000394].name, x: 14, y: 2.6, z: -20, w: 5 }
  ],
  spawns: {
    count: 9,
    rect: { x0: -34, x1: 34, z0: -24, z1: 20 },
    avoid: [{ x0: -6, x1: 6, z0: 16, z1: 28 }],
    zones: [
      { z0: 4, z1: 28, types: [600141, 600141, 600144, 600142] },          // Крыса, Пес, Мутокрыса
      { z0: -28, z1: 4, types: [600144, 600145, 600147, 600147, 600148, 600142] }  // + Пес вожак, Арахноящеры
    ]
  }
};

function scatter(def, seed) {
  const rng = createRng(seed);
  const local = { ...def, cx: 0, cy: 0 }; // проверка пересечений в локальных координатах
  const hits = (x, z, r) => chunkObstacles(local).some(o => x + r > o.minX && x - r < o.maxX && z + r > o.minZ && z - r < o.maxZ);
  let n = 0, guard = 0;
  while (n < 12 && guard++ < 2000) {
    const x = rng.range(-35, 35), z = rng.range(-25, 22);
    if (Math.abs(x) < 5 && z > -3) continue;
    if (hits(x, z, 1.5)) continue;
    local.props = [...local.props, { type: 'tree', x: +x.toFixed(2), z: +z.toFixed(2) }]; n++;
  }
  n = 0; guard = 0;
  while (n < 26 && guard++ < 4000) {
    const x = rng.range(-36, 36), z = rng.range(-26, 24);
    if (Math.abs(x) < 4 && z > 2) continue;
    if (hits(x, z, 1.6)) continue;
    local.props = [...local.props, { type: 'rock', x: +x.toFixed(2), z: +z.toFixed(2), s: +rng.range(0.5, 1.5).toFixed(2) }]; n++;
  }
  return { ...def, props: local.props };
}

export const WASTELAND = scatter(base, 1337);
