import { itemImageUrl } from './visuals.js';

// Цвет вещи для 3D-одежды: средний цвет её оригинальной картинки (без фона и белых/чёрных краёв). Только графика.
const PALETTE = [0x4a5a3a, 0x5a4a32, 0x3a3f44, 0x6a5030, 0x50402e, 0x2e3a30, 0x5e5a50, 0x704a2a];
export const hashColor = (id) => PALETTE[Math.abs(Number(id) * 2654435761 | 0) % PALETTE.length];
const cache = new Map();
export function itemColor(id) {
  if (cache.has(id)) return Promise.resolve(cache.get(id));
  const url = itemImageUrl(id);
  if (!url || typeof Image === 'undefined') { cache.set(id, hashColor(id)); return Promise.resolve(cache.get(id)); }
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3], s = d[i] + d[i + 1] + d[i + 2];
          if (a < 128 || s > 690 || s < 30) continue;
          r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
        }
        cache.set(id, n ? ((r / n) << 16) | ((gg / n) << 8) | (b / n) : hashColor(id));
      } catch { cache.set(id, hashColor(id)); }
      res(cache.get(id));
    };
    img.onerror = () => { cache.set(id, hashColor(id)); res(cache.get(id)); };
    img.src = url;
  });
}

// Надетое (game.slot) → одежда 3D-героя: 3 броник/куртка, 4 брюки, 5 обувь, 6 перчатки, 1 голова, 1000 сумка.
// Средний цвет картинки здесь не годится: у картинок оригинала свой цветной фон (все вещи выходят одного цвета).
// Поэтому цвет — из палитры слота (по item_id, всегда одинаковый для одной вещи). Только графика.
const SLOT_PALETTE = {
  3: [0x4a5a3a, 0x6a5a40, 0x3e4a52, 0x5a3a2a, 0x7a6a50, 0x3a3a3a, 0x58623a, 0x6e4a32],   // рубахи, куртки, броники
  4: [0x2e3e5a, 0x3a3a40, 0x4a3a2a, 0x2a3442, 0x504a40, 0x34405a],                       // штаны, джинсы (без зелёного — не сливаются с рубахой)
  5: [0x3a2a1e, 0x2a2420, 0x4a3420, 0x1e1a18],                                           // обувь
  6: [0x2a2420, 0x4a3828, 0x3a3a3a],                                                     // перчатки
  1: [0x5a5a50, 0x4a5040, 0x6a5a40, 0x3a3a3a],                                           // шлемы, шапки
  1000: [0x5a4630, 0x4a5236, 0x6a5a3a]                                                   // сумки
};
export const slotColor = (slot, id) => { const p = SLOT_PALETTE[slot] || PALETTE; return p[Math.abs(Number(id) * 2654435761 | 0) % p.length]; };
export async function gearColors(wear = {}) {
  const c = (slot) => wear[slot] ? slotColor(slot, wear[slot]) : null;
  return { shirt: c(3), pants: c(4), boots: c(5), gloves: c(6), helmet: c(1), bag: c(1000) };
}
