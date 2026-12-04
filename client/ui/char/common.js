import { esc } from '../Modal.js';
import { uiIcon, rankIcon, factionColor } from '../OrigIcons.js';
import { itemImageUrl } from '../../characters/visuals.js';

// Общие куски экрана персонажа (0.14.4): шапка, картинка предмета, полоса прочности, категории сумки.
export const kg = (g) => (g / 1000).toFixed(1);
export const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// Слоты на кукле (game.slot): левая и правая колонки, подпись и силуэт пустого слота
export const SLOT_INFO = {
  1: ['Голова', 'slot_head'], 2: ['Шея', 'slot_neck'], 7: ['Очки', 'slot_glasses'], 3: ['Броня', 'slot_armor'],
  6: ['Перчатки', 'slot_gloves'], 4: ['Ноги', 'slot_legs'], 5: ['Обувь', 'slot_boots'], 8: ['Кольцо', 'slot_ring'],
  9: ['Браслет', 'slot_bracelet'], 1000: ['Сумка', 'slot_bag'], main: ['Правая рука', 'slot_right'], left: ['Левая рука', 'slot_left']
};
export const DOLL_LEFT = [1, 3, 6, 1000, 'main', 9];
export const DOLL_RIGHT = [2, 7, 4, 5, 8, 'left'];

// Категории сумки — по типу (kind) и слоту предмета из каталога оригинала (только отбор на экране)
export const CATS = [
  ['all', 'Всё', 'cat_all', () => true],
  ['weapon', 'Оружие', 'cat_weapon', (b) => b.kind === 'weapon' || b.kind === 'rod'],
  ['clothes', 'Одежда и броня', 'cat_clothes', (b) => b.kind === 'armor' && [1, 3, 4, 5, 6].includes(b.slot)],
  ['med', 'Медицина', 'cat_med', (b) => b.kind === 'drink'],
  ['ammo', 'Боеприпасы', 'cat_ammo', (b) => b.kind === 'ammo'],
  ['acc', 'Аксессуары', 'cat_acc', (b) => (b.kind === 'armor' && [2, 7, 8, 9].includes(b.slot)) || b.kind === 'bag'],
  ['other', 'Прочее', 'cat_other', (b) => ['trophy', 'other'].includes(b.kind)]
];
const KIND_ICON = { weapon: 'cat_weapon', rod: 'cat_weapon', armor: 'cat_clothes', drink: 'cat_med', ammo: 'cat_ammo', bag: 'slot_bag' };

// Оригинальная картинка предмета или значок категории (без эмодзи)
export function itemPic(id, kind, cls = 'ipic') {
  const u = itemImageUrl(id);
  return u ? `<img class="${cls}" src="${u}" alt="" draggable="false">` : `<span class="${cls} ipic-none">${uiIcon(KIND_ICON[kind] || 'cat_other')}</span>`;
}
export function wearBar(state, max) {
  if (state == null || !max) return '';
  const p = Math.max(0, Math.min(100, Math.round(state / max * 100)));
  return `<i class="wbar ${p < 25 ? 'low' : p < 60 ? 'mid' : ''}"><b style="width:${p}%"></b></i>`;
}

// Шапка окна: Имя [уровень] Звание [значок] ■ Семья (как в HUD)
export function headerHtml(p) {
  if (!p) return '';
  const fid = p.faction?.id ?? 0, col = factionColor(fid, p.faction?.color);
  return `<div class="cshead"><u>${esc(p.name || 'Странник')} [${p.lvl}]</u><span class="rk">${esc(p.rank?.name || '')}</span>${p.rank ? rankIcon(p.sexId || 1, fid, p.rank) : ''}
    <i class="fbox" style="background:${col}"></i><b style="color:${col}">${esc(p.faction?.name || 'Новичок')}</b></div>`;
}
