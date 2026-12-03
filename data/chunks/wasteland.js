// Чанк (0, 1) — Пустошь к северу от города. Координаты ЛОКАЛЬНЫЕ.
// Деревья и камни расставляются детерминированно (seed), чтобы клиент и логика видели один и тот же мир.
import { createRng } from '../../core/Rng.js';
import { chunkObstacles } from '../../core/world/WorldCollision.js';

const H = Math.PI / 2;

const base = {
  cx: 0, cy: 1,
  name: 'Голая земля',
  biome: 'wasteland',
  // «Bare land» (Карта1 #3000908 / #3001119), перевод с английской версии
  description: 'Большую часть Города Катаклизм даже не разрушил — он стёр её с лица земли и из памяти людей, будто нарочно. Там, где стояли дома и учреждения, теперь лишь пустырь, заросший жёсткой дикой травой, кучи битого камня, обломки бетона. И не догадаешься, что здесь что-то было.',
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
    { type: 'hole', x: -8, z: 18, r: 1.4 },
    { type: 'hole', x: 14, z: -20, r: 1.2 },
    { type: 'hole', x: -22, z: -14, r: 1.0 }
  ],
  signs: [
    { text: 'Крысятник', x: -8, y: 2.6, z: 18, w: 3.6 },
    { text: 'Логово арахноящеров', x: 14, y: 2.6, z: -20, w: 5 }
  ],
  spawns: {
    count: 9,
    rect: { x0: -34, x1: 34, z0: -24, z1: 20 },
    avoid: [{ x0: -6, x1: 6, z0: 16, z1: 28 }],
    zones: [
      { z0: 4, z1: 28, types: ['rat', 'rat', 'dog', 'mutorat'] },
      { z0: -28, z1: 4, types: ['dog', 'dog_leader', 'arachno', 'arachno', 'arachno_spiked', 'mutorat'] }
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
