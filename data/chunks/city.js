// Чанк (0, 0) — Город. Все координаты ЛОКАЛЬНЫЕ (от центра чанка), см. core/world/ChunkCoords.js.
const H = Math.PI / 2;

export const CITY = {
  cx: 0, cy: 0,
  name: 'Кросс-стрит',
  biome: 'city',
  // «Cross Street» (Карта1 #3001017), перевод с английской версии
  description: 'Небольшая улица старых домов — большинство из них пережило ужасы Катаклизма. Кросс-стрит — одна из старейших в Городе: новых зданий здесь не строили лет семьдесят. Дома не выше двух-трёх этажей, но построены на совесть — наверное, поэтому и устояли.',
  safe: true,                 // твари сюда не заходят и не нападают
  spawnPoint: { x: 0, z: -1 },
  respawnPoint: { x: -9, z: -7.6 }, // у дверей паба: сюда приносят после поражения
  grounds: [
    { tex: 'tex_sidewalk', x: 0, z: -1, w: 80, d: 54, rx: 20, ry: 14 }
  ],
  roads: [
    { tex: 'tex_asphalt', x: 0, z: -4, w: 80, d: 6, rx: 13, ry: 1, y: 0.02 },
    { tex: 'tex_asphalt', x: 0, z: 14, w: 80, d: 6, rx: 13, ry: 1, y: 0.02 },
    { tex: 'tex_asphalt', x: -22, z: -1, w: 6, d: 54, rx: 1, ry: 9, y: 0.025 },
    { tex: 'tex_asphalt', x: 0, z: -1, w: 6, d: 54, rx: 1, ry: 9, y: 0.025 },
    { tex: 'tex_asphalt', x: 22, z: -1, w: 6, d: 54, rx: 1, ry: 9, y: 0.025 }
  ],
  dashes: { rows: [-4, 14], skipX: [-22, 0, 22], x0: -38, x1: 38 },
  buildings: [
    { id: 'bar', buildingId: 'bar', name: 'Охотничий паб', x: -9, z: -13, w: 9, d: 7, h: 5, tex: 'tex_brick', door: { x: -9, z: -8.6 } },
    { id: 'shop', buildingId: 'shop', name: 'Магазин «Большой калибр»', x: 9, z: -13, w: 8, d: 7, h: 4, tex: 'tex_rust', door: { x: 9, z: -8.6 } },
    { x: -30, z: -16, w: 8, d: 10, h: 9, tex: 'tex_concrete' },
    { x: -30, z: 5, w: 8, d: 9, h: 12, tex: 'tex_concrete' },
    { x: -30, z: 21, w: 8, d: 6, h: 6, tex: 'tex_brick' },
    { x: -12, z: 5, w: 10, d: 8, h: 7, tex: 'tex_concrete', ruined: true },
    { x: -14, z: -23, w: 8, d: 6, h: 6, tex: 'tex_brick', ruined: true },
    { x: 12, z: 5, w: 10, d: 8, h: 10, tex: 'tex_concrete' },
    { x: 30, z: -16, w: 8, d: 10, h: 13, tex: 'tex_concrete', ruined: true },
    { x: 30, z: 5, w: 8, d: 9, h: 8, tex: 'tex_brick' },
    { x: 30, z: 21, w: 8, d: 6, h: 5, tex: 'tex_rust' },
    { x: 12, z: 21, w: 9, d: 6, h: 6, tex: 'tex_brick', ruined: true },
    { x: -12, z: 21, w: 9, d: 6, h: 4, tex: 'tex_rust' },
    { x: 14, z: -23, w: 8, d: 6, h: 5, tex: 'tex_concrete', ruined: true },
    // стены города и ворота на север (в Пустошь)
    { x: -20.75, z: -28.3, w: 34.5, d: 0.6, h: 2.6, tex: 'tex_rust', wall: true },
    { x: 20.75, z: -28.3, w: 34.5, d: 0.6, h: 2.6, tex: 'tex_rust', wall: true },
    { x: 0, z: 25.7, w: 76, d: 0.6, h: 2.6, tex: 'tex_rust', wall: true },
    { x: -37.7, z: -1.3, w: 0.6, d: 53.4, h: 2.6, tex: 'tex_rust', wall: true },
    { x: 37.7, z: -1.3, w: 0.6, d: 53.4, h: 2.6, tex: 'tex_rust', wall: true },
    { x: -4.3, z: -28.3, w: 0.9, d: 0.9, h: 4.4, tex: 'tex_rust', wall: true },
    { x: 4.3, z: -28.3, w: 0.9, d: 0.9, h: 4.4, tex: 'tex_rust', wall: true }
  ],
  props: [
    { type: 'car', x: -16, z: -3, rot: H },
    { type: 'car', x: 14, z: -5.2, rot: H + 0.1 },
    { type: 'car', x: -22, z: 6, rot: 0.1 },
    { type: 'car', x: 22, z: -18, rot: -0.12 },
    { type: 'car', x: 6, z: 14.5, rot: H },
    { type: 'barrel', x: -3.6, z: -10.6, fire: true },
    { type: 'barrel', x: 5.6, z: -26.4, fire: true },
    { type: 'barrel', x: -6, z: -26.6 },
    { type: 'barrel', x: 15, z: -9 },
    { type: 'barrel', x: -18.5, z: -7.8 },
    { type: 'lamp', x: -4, z: -8 }, { type: 'lamp', x: 4, z: 0 },
    { type: 'lamp', x: -4, z: 10 }, { type: 'lamp', x: 4, z: 18 },
    { type: 'lamp', x: -18, z: 0 }, { type: 'lamp', x: 18, z: -8 },
    { type: 'lamp', x: 18, z: 10 }, { type: 'lamp', x: -18, z: 18 }
  ],
  decor: [{ type: 'gateBar', x: 0, y: 4.4, z: -28.3, w: 9.5 }],
  signs: [{ text: '☠ ГОЛАЯ ЗЕМЛЯ ☠', x: 0, y: 5.4, z: -28.3, w: 5.6 }],
  spawns: null
};
