import { describe, it, expect } from 'vitest';
import { worldToChunk, localToWorld, chunkKey, CHUNK_W, CHUNK_D } from '../core/world/ChunkCoords.js';
import { WorldCollision } from '../core/world/WorldCollision.js';
import { CHUNKS } from '../data/chunks/index.js';

const col = new WorldCollision((cx, cy) => CHUNKS[chunkKey(cx, cy)] || null);

describe('Чанки: одна клетка глобальной карты = один чанк', () => {
  it('перевод координат туда и обратно', () => {
    for (const [cx, cy, lx, lz] of [[0, 0, 0, 0], [0, 1, -10, 5], [3, -2, 39, -27]]) {
      const w = localToWorld(cx, cy, lx, lz);
      const c = worldToChunk(w.x, w.z);
      expect(c.cx).toBe(cx); expect(c.cy).toBe(cy);
      expect(c.lx).toBeCloseTo(lx); expect(c.lz).toBeCloseTo(lz);
    }
  });

  it('север (cy+1) лежит в сторону -Z', () => {
    expect(localToWorld(0, 1, 0, 0).z).toBe(-CHUNK_D);
    expect(localToWorld(1, 0, 0, 0).x).toBe(CHUNK_W);
  });

  it('за пределами существующих чанков — непроходимо', () => {
    expect(col.isBlocked(0, 200, 0.4)).toBe(true);
    expect(col.isBlocked(200, 0, 0.4)).toBe(true);
  });

  it('стена города непроходима, ворота открыты', () => {
    expect(col.isBlocked(-10, -28.3, 0.4)).toBe(true);
    expect(col.isBlocked(0, -28.3, 0.4)).toBe(false);
  });

  it('у каждой двери можно встать', () => {
    for (const def of Object.values(CHUNKS)) for (const b of def.buildings.filter(b => b.buildingId)) {
      const w = localToWorld(def.cx, def.cy, b.door.x, b.door.z);
      expect(col.isBlocked(w.x, w.z, 0.4), b.name).toBe(false);
    }
  });

  it('точки появления и возрождения игрока свободны', () => {
    const city = CHUNKS['0_0'];
    for (const p of [city.spawnPoint, city.respawnPoint]) expect(col.isBlocked(p.x, p.z, 0.4)).toBe(false);
  });

  it('декорации Пустоши расставлены детерминированно', async () => {
    const again = (await import('../data/chunks/wasteland.js?again')).WASTELAND;
    expect(again.props).toEqual(CHUNKS['0_1'].props);
  });
});
