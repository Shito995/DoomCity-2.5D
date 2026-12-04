import { describe, it, expect } from 'vitest';
import { worldToChunk, localToWorld, chunkKey, CHUNK_W, CHUNK_D } from '../core/world/ChunkCoords.js';
import { WorldCollision } from '../core/world/WorldCollision.js';
import { CHUNKS, START_CHUNK } from '../data/chunks/index.js';
import { cellToChunk, chunkToCell } from '../data/chunks/zone.js';
import { DB } from '../data/registry.js';

const col = new WorldCollision((cx, cy) => CHUNKS[chunkKey(cx, cy)] || null);
const center = (key) => { const c = cellToChunk(key); return localToWorld(c.cx, c.cy, 0, 0); };

describe('Чанки: одна клетка карты оригинала = один чанк', () => {
  it('перевод координат туда и обратно', () => {
    for (const [cx, cy, lx, lz] of [[0, 0, 0, 0], [53, -2, -10, 5], [3, -2, 39, -27]]) {
      const w = localToWorld(cx, cy, lx, lz);
      const c = worldToChunk(w.x, w.z);
      expect(c.cx).toBe(cx); expect(c.cy).toBe(cy);
      expect(c.lx).toBeCloseTo(lx); expect(c.lz).toBeCloseTo(lz);
    }
    expect(localToWorld(0, 1, 0, 0).z).toBe(-CHUNK_D);
    expect(localToWorld(1, 0, 0, 0).x).toBe(CHUNK_W);
  });

  it('клетка [x:y] ↔ чанк (x, −y): юг карты — это +Z', () => {
    expect(cellToChunk('53:2')).toEqual({ cx: 53, cy: -2 });
    expect(chunkToCell(53, -3)).toBe('53:3');
    expect(center('53:3').z).toBeGreaterThan(center('53:2').z);
  });

  it('мир: регион новичка (остров Северный + Пустоши за туннелем) и кварталы Семей; вокруг — река или закрытые клетки', () => {
    const walk = Object.values(CHUNKS).filter(c => !c.blocked);
    expect(walk.map(c => c.cell).sort()).toEqual(DB.zone.cells);
    const region = walk.filter(c => c.cx >= 50 && c.cx <= 62 && -c.cy >= 0 && -c.cy <= 12);
    expect(region).toHaveLength(64);
    for (const k of ['53:2', '56:6', '60:6', '54:10', '59:2', '61:9']) expect(region.map(c => c.cell)).toContain(k);  // лагерь, туннель, Стоянка, Застава, Нора шершней, Посёлок молчунов
    expect(CHUNKS['53_-2'].name).toBe('Лагерь беженцев');
    expect(START_CHUNK).toEqual({ cx: 53, cy: -2 });
    for (const c of Object.values(CHUNKS).filter(c => c.water)) expect(DB.map[c.cell].moveCost).toBe(0); // река, озеро, «мутная вода»
    for (const c of Object.values(CHUNKS).filter(c => c.closed)) expect(c.blocked).toBe(true);
    for (const cell of Object.values(DB.zone.capitals)) expect(CHUNKS[`${cellToChunk(cell).cx}_${cellToChunk(cell).cy}`].spawnPoint).toBeTruthy();
  });

  it('река и края карты непроходимы, соседние клетки острова — проходимы', () => {
    const r = center('53:1');
    expect(col.isBlocked(r.x, r.z, 0.4)).toBe(true);
    expect(col.isBlocked(-90000, 90000, 0.4)).toBe(true);   // за пределами карты
    const a = center('53:2'), b = center('53:3');
    expect(col.isBlocked(a.x, (a.z + b.z) / 2, 0.4)).toBe(false); // граница лагеря и двора
  });

  it('постройки оригинала стоят в своих клетках, у каждой двери можно встать', () => {
    const camp = CHUNKS['53_-2'].buildings.map(b => b.buildingId);
    expect(camp).toEqual([490, 492, 551, 581, 605]);
    for (const def of Object.values(CHUNKS)) for (const b of def.buildings.filter(b => b.buildingId)) {
      const w = localToWorld(def.cx, def.cy, b.door.x, b.door.z);
      expect(col.isBlocked(w.x, w.z, 0.4), b.name).toBe(false);
    }
  });

  it('точка появления свободна; твари водятся только там, где в оригинале есть популяция', () => {
    const s = CHUNKS['53_-2'];
    const p = localToWorld(s.cx, s.cy, s.spawnPoint.x, s.spawnPoint.z);
    expect(col.isBlocked(p.x, p.z, 0.4)).toBe(false);
    expect(s.safe).toBe(true);
    const pops = Object.values(CHUNKS).filter(c => c.spawns).map(c => [c.cell, c.spawns.popId]);
    for (const [cell, pop] of pops) expect(DB.map[cell].popId).toBe(pop);
    expect(pops.length).toBe(Object.values(DB.map).filter(m => m.walkable && m.popId).length);
    expect(pops.map(p => p[0])).toEqual(expect.arrayContaining(['52:5', '54:3', '58:3', '53:7']));
  });

  it('декорации расставлены детерминированно', async () => {
    const again = (await import('../data/chunks/zone.js?again')).ZONE_CHUNKS;
    expect(again['52_-3'].props).toEqual(CHUNKS['52_-3'].props);
  });
});

import { WorldCollision as WC2 } from '../core/world/WorldCollision.js';
describe('0.14.11: внутри постройки', () => {
  it('inObstacle видит только постройки, не край мира', () => {
    const wc = new WC2(() => null);
    expect(wc.inObstacle(5, 5, 0.3)).toBe(false);
    expect(wc.isBlocked(5, 5, 0.3)).toBe(true);   // нет клетки — край мира
  });
  it('центр постройки — внутри препятствия, рядом с ней есть свободное место', () => {
    const c = START_CHUNK;
    const def = CHUNKS[chunkKey(c.cx, c.cy)];
    const b = def.buildings.find(x => x.w && x.d);
    const p = localToWorld(c.cx, c.cy, b.x, b.z);
    expect(col.inObstacle(p.x, p.z, 0.2)).toBe(true);
    let free = false;
    for (let d = 0.5; d <= 24 && !free; d += 0.5) for (let i = 0; i < 16 && !free; i++) { const a = i / 16 * Math.PI * 2; free = !col.isBlocked(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.4); }
    expect(free).toBe(true);
  });
});
