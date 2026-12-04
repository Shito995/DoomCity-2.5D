import { chunkKey, chunkOrigin, worldToChunk } from './ChunkCoords.js';

// Размеры препятствий берутся из ДАННЫХ чанка, а не из 3D-моделей.
export function propSize(p) {
  switch (p.type) {
    case 'car': {
      const side = Math.abs(Math.sin(p.rot || 0)) > 0.7;
      return side ? [4.2, 2] : [2, 4.2];
    }
    case 'barrel': return [0.9, 0.9];
    case 'lamp': return [0.3, 0.3];
    case 'tree': return [0.6, 0.6];
    case 'rock': return [p.s * 1.4, p.s * 1.4];
    case 'crate': return [p.s, p.s];
    case 'wall': return p.rot ? [0.7, p.w] : [p.w, 0.7];
    default: return null;
  }
}

// Прямоугольники препятствий чанка в МИРОВЫХ координатах.
export function chunkObstacles(def) {
  const o = chunkOrigin(def.cx, def.cy);
  const out = [];
  if (def.blocked) { out.push({ minX: o.x - 40, maxX: o.x + 40, minZ: o.z - 28, maxZ: o.z + 28 }); return out; } // вода/непроходимая клетка
  const add = (x, z, w, d) => out.push({ minX: o.x + x - w / 2, maxX: o.x + x + w / 2, minZ: o.z + z - d / 2, maxZ: o.z + z + d / 2 });
  for (const b of def.buildings || []) add(b.x, b.z, b.w, b.d);
  for (const p of def.props || []) {
    const s = propSize(p);
    if (s) add(p.x, p.z, s[0], s[1]);
  }
  for (const d of def.decor || []) {
    if (d.type === 'hole') add(d.x, d.z, d.r * 2, d.r * 2);
    if (d.type === 'waterEdge') add(0, (d.z0 + d.z1) / 2, 80, d.z1 - d.z0);   // вода по сторонам моста
  }
  return out;
}

// Проверка проходимости мира, собранного из чанков.
// getDef(cx, cy) → определение чанка или null/undefined (чанка нет или он не загружен = непроходимо).
export class WorldCollision {
  constructor(getDef) {
    this.getDef = getDef;
    this.cache = new Map();
  }
  invalidate() { this.cache.clear(); }
  _obstacles(cx, cy) {
    const k = chunkKey(cx, cy);
    if (this.cache.has(k)) return this.cache.get(k);
    const def = this.getDef(cx, cy);
    if (!def) return null;
    const obs = chunkObstacles(def);
    this.cache.set(k, obs);
    return obs;
  }
  exists(x, z) {
    const c = worldToChunk(x, z);
    return !!this.getDef(c.cx, c.cy);
  }
  // Все препятствия, пересекающие прямоугольник (для отладки боя).
  obstaclesIn(minX, maxX, minZ, maxZ) {
    const out = [], a = worldToChunk(minX, minZ), b = worldToChunk(maxX, maxZ);
    for (let cx = Math.min(a.cx, b.cx); cx <= Math.max(a.cx, b.cx); cx++) for (let cy = Math.min(a.cy, b.cy); cy <= Math.max(a.cy, b.cy); cy++)
      for (const o of this._obstacles(cx, cy) || []) if (o.maxX > minX && o.minX < maxX && o.maxZ > minZ && o.minZ < maxZ) out.push(o);
    return out;
  }
  // Только постройки и предметы (без края мира) — для «вытаскивания» бойца из дома
  inObstacle(x, z, r = 0) {
    const c = worldToChunk(x, z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const o of this._obstacles(c.cx + i, c.cy + j) || []) if (x + r > o.minX && x - r < o.maxX && z + r > o.minZ && z - r < o.maxZ) return true;
    return false;
  }
  isBlocked(x, z, r = 0) {
    for (const [dx, dz] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) {
      if (!this.exists(x + dx, z + dz)) return true;
    }
    const c = worldToChunk(x, z);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const obs = this._obstacles(c.cx + i, c.cy + j);
        if (!obs) continue;
        for (const o of obs) {
          if (x + r > o.minX && x - r < o.maxX && z + r > o.minZ && z - r < o.maxZ) return true;
        }
      }
    }
    return false;
  }
}
