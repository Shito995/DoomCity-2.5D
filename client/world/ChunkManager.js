import { WorldCollision } from '../../core/world/WorldCollision.js';
import { chunkKey, worldToChunk, parseChunkKey } from '../../core/world/ChunkCoords.js';
import { buildChunk, disposeGroup } from './WorldBuilder.js';
import { CLIENT_CONFIG } from '../config.js';

// ChunkManager — загрузка и выгрузка чанков вокруг игрока.
// Данные чанков приходят ТОЛЬКО через GameAPI (локально или с PHP-сервера).
export class ChunkManager {
  constructor({ api, render, monsters, radius = CLIENT_CONFIG.chunkLoadRadius }) {
    Object.assign(this, { api, render, monsters, radius });
    this.defs = new Map();     // key → def | null (null = чанка нет на карте)
    this.loaded = new Map();   // key → { group, clickable, occluders, doors, fires, def }
    this.pending = new Map();
    this.center = null;
    this.collision = new WorldCollision((cx, cy) => this.defs.get(chunkKey(cx, cy)) || null);
  }

  isBlocked(x, z, r) { return this.collision.isBlocked(x, z, r); }
  obstaclesIn(x0, x1, z0, z1) { return this.collision.obstaclesIn(x0, x1, z0, z1); }
  // Названия построек (вывески) — прячутся в бою
  setSignsVisible(on) { this.signsOn = on; for (const c of this.loaded.values()) c.group.traverse(o => { if (o.userData.sign) o.visible = on; }); }
  defAt(x, z) { const c = worldToChunk(x, z); return this.defs.get(chunkKey(c.cx, c.cy)) || null; }
  get clickable() { return [...this.loaded.values()].flatMap(c => c.clickable); }
  get doors() { return [...this.loaded.values()].flatMap(c => c.doors); }
  get fires() { return [...this.loaded.values()].flatMap(c => c.fires); }

  // Вызывать при движении игрока. Возвращает Promise, когда соседние чанки загружены.
  update(x, z) {
    const c = worldToChunk(x, z);
    const key = chunkKey(c.cx, c.cy);
    if (this.center === key) return Promise.resolve();
    this.center = key;
    const want = new Set();
    const jobs = [];
    for (let i = -this.radius; i <= this.radius; i++) for (let j = -this.radius; j <= this.radius; j++) {
      const k = chunkKey(c.cx + i, c.cy + j);
      want.add(k);
      jobs.push(this.load(c.cx + i, c.cy + j));
    }
    for (const k of [...this.loaded.keys()]) {
      const p = parseChunkKey(k);
      if (Math.max(Math.abs(p.cx - c.cx), Math.abs(p.cy - c.cy)) > this.radius + 1) this.unload(k);
    }
    return Promise.all(jobs);
  }

  load(cx, cy) {
    const key = chunkKey(cx, cy);
    if (this.loaded.has(key) || this.defs.get(key) === null) return Promise.resolve();
    if (this.pending.has(key)) return this.pending.get(key);
    const job = this.api.getChunk(cx, cy).then(res => {
      this.pending.delete(key);
      if (!res.ok) return;
      const def = res.data.chunk;
      this.defs.set(key, def || null);
      this.collision.invalidate();
      if (!def) return;
      const built = buildChunk(def);
      if (this.signsOn === false) built.group.traverse(o => { if (o.userData.sign) o.visible = false; });
      this.render.scene.add(built.group);
      built.occluders.forEach(m => this.render.addOccluder(m));
      this.loaded.set(key, { ...built, def });
      this.monsters.sync(cx, cy, res.data.monsters || []);
    });
    this.pending.set(key, job);
    return job;
  }

  unload(key) {
    const c = this.loaded.get(key);
    if (!c) return;
    c.occluders.forEach(m => this.render.removeOccluder(m));
    this.render.scene.remove(c.group);
    disposeGroup(c.group);
    this.loaded.delete(key);
    this.defs.delete(key);
    this.collision.invalidate();
    const { cx, cy } = parseChunkKey(key);
    this.monsters.removeChunk(cx, cy);
  }

  // Периодически сверяем список тварей с сервером (новые появились, убитые исчезли).
  async refreshMonsters() {
    for (const [key, c] of this.loaded) {
      if (!c.def.spawns) continue;
      const { cx, cy } = parseChunkKey(key);
      const res = await this.api.getChunkMonsters(cx, cy);
      if (res.ok && this.loaded.has(key)) this.monsters.sync(cx, cy, res.data.monsters);
    }
  }
}
