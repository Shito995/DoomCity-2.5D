// Значки интерфейса. Порядок выбора картинки:
//   1) assets/ui-art/<имя>.png — рисунки для 2.5D (рисует GPT, docs/UI_ART.md);
//   2) assets/ui/<имя>.gif — оригинальные значки game/image/design/... (tools/import/import-images.mjs);
//   3) встроенный временный SVG-значок (ниже), чтобы интерфейс работал без картинок.
// Звания и квадрат Семьи — всегда по данным оригинала (rank/<пол>/<Семья>_<звание>.gif, цвета .fraction_N).
import { EXTRA_SVG } from './UiIconsExtra.js';
const artFiles = import.meta.glob('../../assets/ui-art/*.{png,webp,gif,jpg}', { eager: true, query: '?url', import: 'default' });
const uiFiles = import.meta.glob('../../assets/ui/*.{gif,png}', { eager: true, query: '?url', import: 'default' });
const rankFiles = import.meta.glob('../../assets/ranks/*.{gif,png}', { eager: true, query: '?url', import: 'default' });
const base = (p) => p.split('/').pop().replace(/\.[^.]+$/, '');
const map = (files) => Object.fromEntries(Object.entries(files).map(([p, u]) => [base(p), u]));
export const ART_URLS = map(artFiles), UI_URLS = map(uiFiles), RANK_URLS = map(rankFiles);

// имя значка 2.5D -> файл оригинала (assets/ui), если он есть
const ORIGINAL = { hud_heart: 'hp', hud_ferr: 'ferr', hud_premium: 'premium', nav_menu: 'fast_menu' };

// Временные значки (свои, простые контуры). Заменяются картинками из assets/ui-art.
const SVG = {
  hud_heart: '<path fill="#d22" stroke="#600" d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
  hud_star: '<path fill="#f2c230" stroke="#7a5a10" d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8z"/>',
  hud_ferr: '<path fill="#e6e6e6" stroke="#555" d="M21 9H10l2.5-3H9L4 10.5V15h3l2 2h9a1.5 1.5 0 0 0 0-3h1a1.5 1.5 0 0 0 0-3h1a1 1 0 0 0 0-2z"/>',
  hud_pin: '<path fill="#e0b060" stroke="#6a4a1a" d="M12 22s7-7.3 7-12.5a7 7 0 0 0-14 0C5 14.7 12 22 12 22z"/><circle cx="12" cy="9.5" r="2.6" fill="#3a2614"/>',
  hud_eye: '<g fill="none" stroke="#f0d9a8" stroke-width="2"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></g>',
  nav_hero: '<g fill="#e8c890"><circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.5 3.6-7.5 8-7.5s8 3 8 7.5z"/></g>',
  nav_map: '<g fill="none" stroke="#e8c890" stroke-width="2" stroke-linejoin="round"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></g>',
  nav_places: '<path fill="#e8c890" d="M12 22s7-7.3 7-12.5a7 7 0 0 0-14 0C5 14.7 12 22 12 22z"/><circle cx="12" cy="9.5" r="2.6" fill="#3a2614"/>',
  nav_quests: '<g fill="none" stroke="#e8c890" stroke-width="2"><path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6"/><path d="M6 3a2 2 0 0 0-2 2v1h4V5a2 2 0 0 0-2-2zM9 8h7M9 12h7M9 16h5"/></g>',
  nav_bag: '<g fill="#e8c890"><path d="M9 6V5a3 3 0 0 1 6 0v1h-1.6V5a1.4 1.4 0 0 0-2.8 0v1z"/><path d="M5 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/></g><path fill="#3a2614" d="M8 12h8v4H8z"/>',
  nav_menu: '<g stroke="#e8c890" stroke-width="2.6" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></g>',
  nav_dev: '<g fill="none" stroke="#9fd39f" stroke-width="2"><path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/></g>',
  map_plus: '<g stroke="#f0d9a8" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></g>',
  map_minus: '<g stroke="#f0d9a8" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></g>',
  map_fit: '<g fill="none" stroke="#f0d9a8" stroke-width="2.2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></g>',
  map_fold: '<path fill="none" stroke="#f0d9a8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7"/>',
  map_north: '<path fill="#f0d9a8" d="M12 3l5 17-5-4-5 4z"/>'
};

Object.assign(SVG, EXTRA_SVG);

export const uiUrl = (name) => ART_URLS[name] || UI_URLS[ORIGINAL[name] || name] || null;
// rank/<sex_id>/<faction_id>_<rank_id>.gif (main.tmpl); нет женского варианта — берём мужской
export const rankUrl = (sexId, factionId, rankId) => RANK_URLS[`${sexId}_${factionId}_${rankId}`] || RANK_URLS[`1_${factionId}_${rankId}`] || null;
// Цвета Семей: классы .fraction_N из partner_def/doomcity/css4.tmpl
export const FACTION_COLORS = { 0: '#aaa', 1: '#8c0098', 2: '#f66200', 3: '#00b200', 4: '#b60000', 5: '#008ff4', 10: '#fff', 100: '#8d000f' };
export const factionColor = (id, fallback) => FACTION_COLORS[id] || fallback || '#aaa';

// <img> (рисунок или оригинал) или временный SVG
export function uiIcon(name, label = '', cls = 'oico') {
  const u = uiUrl(name);
  if (u) return `<img class="${cls}" src="${u}" alt="${label}"${label ? ` title="${label}"` : ''}>`;
  const s = SVG[name];
  return s ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${s}</svg>` : `<span class="${cls} otxt">${label}</span>`;
}
// Временный значок звания: флажок цвета Семьи (как rank/*.gif оригинала) с числом-ступенью
export function rankIcon(sexId, factionId, rank) {
  const u = rankUrl(sexId, factionId, rank.id);
  if (u) return `<img class="rimg" src="${u}" alt="" title="${rank.name}">`;
  return `<svg class="rimg" viewBox="0 0 32 16"><title>${rank.name}</title><rect x=".5" y=".5" width="31" height="15" fill="${factionColor(factionId)}" stroke="#000"/><text x="16" y="12" font-size="10" text-anchor="middle" fill="${light(factionColor(factionId)) ? '#000' : '#fff'}" font-family="Arial" font-weight="700">${rank.id}</text></svg>`;
}
const light = (hex) => { const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h; const [r, g, b] = [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16)); return r * .3 + g * .59 + b * .11 > 150; };
export const SVG_NAMES = Object.keys(SVG);

// Рамки, текстуры и фоны (nine-slice через CSS border-image). Есть рисунок — на <body> ставится класс art-<имя>
// и CSS-переменная --art-<имя>; нет — работают CSS-рамки из styles.css. Список файлов — docs/UI_ART.md.
export const FRAME_ART = ['frame_metal', 'frame_paper', 'tex_metal', 'tex_paper', 'bg_ruins', 'btn_normal', 'btn_active', 'btn_disabled', 'tab_on', 'tab_off', 'slot_frame'];
export function applyUiArt(root = document.documentElement, body = document.body) {
  for (const n of FRAME_ART) {
    const u = ART_URLS[n];
    if (!u) continue;
    root.style.setProperty('--art-' + n, `url("${u}")`);
    body.classList.add('art-' + n);
  }
}
