// Система координат.
//
// Глобальная карта оригинальной игры состоит из клеток (cx, cy).
// ОДНА КЛЕТКА ГЛОБАЛЬНОЙ КАРТЫ = ОДИН ЧАНК 3D-мира.
// Внутри чанка — локальные координаты (lx, lz) в единицах мира, от центра чанка:
//   lx ∈ [-CHUNK_W/2, CHUNK_W/2), lz ∈ [-CHUNK_D/2, CHUNK_D/2).
// Ось cy глобальной карты растёт на север; в 3D север — это -Z.
export const CHUNK_W = 80;
export const CHUNK_D = 56;

export const chunkKey = (cx, cy) => `${cx}_${cy}`;

export function parseChunkKey(key) {
  const [cx, cy] = key.split('_').map(Number);
  return { cx, cy };
}

export function chunkOrigin(cx, cy) {
  return { x: cx * CHUNK_W, z: -cy * CHUNK_D };
}

export function localToWorld(cx, cy, lx, lz) {
  const o = chunkOrigin(cx, cy);
  return { x: o.x + lx, z: o.z + lz };
}

export function worldToChunk(x, z) {
  const cx = Math.round(x / CHUNK_W) + 0; // +0 убирает «минус ноль»
  const cy = Math.round(-z / CHUNK_D) + 0;
  const o = chunkOrigin(cx, cy);
  return { cx, cy, lx: x - o.x, lz: z - o.z };
}

export function chunkDistance(a, b) {
  return Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
}
