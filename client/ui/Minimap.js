import { chunkOrigin, CHUNK_W, CHUNK_D } from '../../core/world/ChunkCoords.js';

// Мини-карта: клетки вокруг бойца (север — вверх), постройки, NPC, руины, переходы, видимые твари,
// цели текущих заданий (!) и сам боец. Только то, что уже пришло от API (чанки, твари, сводка заданий).
const NPC_TYPES = new Set([0, 1, 2, 3, 4, 9, 10, 15]);   // постройки с хозяином (магазин, ломбард, храм, госпиталь, мастерская, Штаб, аукцион, гильдия)
export const FILL = { water: '#1d3a52', swamp: '#2e3a28', border: '#2a2826', rubble: '#353230', closed: '#3a3a3a', camp: '#5a4a32',
  wasteland: '#4a3d2a', island: '#4d4230', mud: '#3d3222', forest: '#2f3d24', deadwood: '#3a352a', anomaly: '#2f4a36',
  street: '#4a4a4a', ruins: '#55504a', military: '#3e4636', industrial: '#4a4440', suburb: '#4c4630', bridge: '#5a5a5a' };

export class Minimap {
  constructor({ canvas, world, monsters, player, getQuest, getFaction, range = 70 }) {
    Object.assign(this, { cv: canvas, world, monsters, player, getQuest, getFaction, range });
    this.g = canvas.getContext('2d');
    this.t = 0;
  }

  // 0.14: кнопки +/− на рамке мини-карты (только масштаб отображения)
  zoomBy(f) { this.range = Math.max(30, Math.min(220, this.range * f)); this.draw(); }

  update(dt) {
    this.t += dt;
    if (this.t < 0.2) return;      // 5 кадров в секунду достаточно
    this.t = 0;
    this.draw();
  }

  draw() {
    const g = this.g, W = this.cv.width, H = this.cv.height, R = this.range, k = W / (2 * R);
    const P = this.player.position, sx = (x) => (x - P.x) * k + W / 2, sy = (z) => (z - P.z) * k + H / 2;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#121212'; g.fillRect(0, 0, W, H);
    const q = this.getQuest() || {}, tg = q.targets || { buildings: [], types: [], ownTypes: [], cells: [] };
    for (const { def } of this.world.loaded.values()) {
      const o = chunkOrigin(def.cx, def.cy);
      g.fillStyle = FILL[def.biome] || FILL.wasteland;
      g.fillRect(sx(o.x - CHUNK_W / 2), sy(o.z - CHUNK_D / 2), CHUNK_W * k + 0.5, CHUNK_D * k + 0.5);
      if (tg.cells.includes(def.cell)) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.strokeRect(sx(o.x - CHUNK_W / 2) + 1, sy(o.z - CHUNK_D / 2) + 1, CHUNK_W * k - 2, CHUNK_D * k - 2); }
    }
    for (const { def } of this.world.loaded.values()) {
      const o = chunkOrigin(def.cx, def.cy);
      for (const b of def.buildings || []) {
        const x = sx(o.x + b.x), y = sy(o.z + b.z);
        g.fillStyle = b.type === 8 ? '#7a2e2e' : b.type === 7 ? '#2e8a9a' : '#8a8a80';
        g.fillRect(x - b.w * k / 2, y - b.d * k / 2, b.w * k, b.d * k);
        if (NPC_TYPES.has(b.type)) { g.fillStyle = '#f0c040'; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
        if (b.type === 7) { g.fillStyle = '#1a5fb4'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('М', x, y + 0.5); g.textBaseline = 'alphabetic'; }
        const isTarget = tg.buildings.includes(b.buildingId) || tg.types.includes(b.type) || (tg.ownTypes.includes(b.type) && def.factionOwner === this.getFaction());
        if (isTarget) { g.fillStyle = '#ffd34d'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.fillText('!', x, y - 4); }
      }
    }
    g.fillStyle = '#e04a3a';
    for (const m of this.monsters.dots()) { const x = sx(m.x), y = sy(m.z); if (x > -3 && x < W + 3 && y > -3 && y < H + 3) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); } }
    // боец — стрелка по направлению взгляда
    const a = this.player.mesh.rotation.y;
    g.save(); g.translate(W / 2, H / 2); g.rotate(-a + Math.PI);
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(4.5, 5); g.lineTo(-4.5, 5); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = '#8a5e30'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
  }
}
