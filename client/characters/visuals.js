// ВНЕШНИЙ ВИД (только графика). Ключи — оригинальные ID из data/registry.js.
// Здесь нельзя хранить игровые параметры: урон, здоровье, ОД, цены — только в data/.
// speed — скорость «бродилки» на экране (косметика), не влияет на бой.
export const MONSTER_VISUALS = {
  1: { emoji: '🦀', art: 'enemy_crab_small', model: 'crab', scale: 0.8, speed: 2.2 },               // Краб прыгун
  2: { emoji: '🦀', art: 'enemy_crab', model: 'crab', speed: 2.0 },                                 // Взрослый краб
  3: { emoji: '🦀', art: 'enemy_crab_leader', model: 'crab', scale: 1.3, color: 0x8a3a24, speed: 2.0 }, // Краб вожак
  4: { emoji: '🐀', art: 'enemy_rat', model: 'rat', speed: 2.4 },                                   // Крыса
  5: { emoji: '🐀', art: 'enemy_mutorat', model: 'rat', scale: 1.6, color: 0x6b4f3a, speed: 2.6 },  // Мутокрыса
  6: { emoji: '🐕', art: 'enemy_dog', model: 'dog', speed: 3.4 },                                   // Пес
  7: { emoji: '🐺', art: 'enemy_dog_leader', model: 'dog', scale: 1.25, color: 0x2e2620, speed: 3.6 }, // Пес вожак
  8: { emoji: '🦂', art: 'enemy_arachno', model: 'arachno', speed: 2.8 },                           // Арахноящер
  9: { emoji: '🦂', art: 'enemy_arachno_spiked', model: 'arachno', spikes: true, scale: 1.15, speed: 2.8 }, // Шипастый арахноящер
  // Пустоши региона новичка (0.9): временные низкополигональные модели из имеющихся, пока нет рисунков GPT
  10: { emoji: '🦂', model: 'arachno', spikes: true, scale: 1.3, speed: 2.6 },                       // Арахноящер отшельник
  11: { emoji: '🟢', model: 'crab', color: 0x5b7a2e, scale: 1.2, speed: 1.4 },                       // Гниль
  12: { emoji: '🟢', model: 'crab', color: 0x46602a, scale: 1.45, speed: 1.3 },                      // Старая гниль
  1000: { emoji: '🟢', model: 'crab', color: 0x3a5222, scale: 2.0, speed: 1.2 },                     // Разросшаяся гниль (босс)
  76: { emoji: '🟢', model: 'crab', color: 0x2f4a1c, scale: 2.2, speed: 1.2 },                       // Гидра-гниль
  13: { emoji: '🐛', model: 'rat', color: 0x6f7a3a, scale: 1.3, speed: 2.0 },                        // Смертоглист
  14: { emoji: '🐛', model: 'rat', color: 0x5d6a2e, scale: 1.6, speed: 2.0 },                        // Большой смертоглист
  15: { emoji: '🐛', model: 'rat', color: 0x4a5426, scale: 1.8, speed: 2.2 },                        // Смертоглист падальщик
  16: { emoji: '🧟', model: 'human', colors: { jacket: 0x4b4b44, pants: 0x34322c, skin: 0x9a9a88, hair: 0x222222, pack: 0x3a3530 }, speed: 2.4 }, // Молчун
  17: { emoji: '🧟', model: 'human', colors: { jacket: 0x2c3a5a, pants: 0x232a3a, skin: 0x9a9a88, hair: 0x111111, pack: 0x2a2a2a }, speed: 2.4 }, // Молчун полицейский
  18: { emoji: '🧟', model: 'human', colors: { jacket: 0x4a5a2e, pants: 0x3a3a2a, skin: 0x9a9a88, hair: 0x221a10, pack: 0x4a3a28 }, speed: 2.6 }, // Молчун охотник
  19: { emoji: '🧟', model: 'human', colors: { jacket: 0x3e4a30, pants: 0x2e3326, skin: 0x9a9a88, hair: 0x111111, pack: 0x30332a }, speed: 2.4 }, // Молчун солдат
  20: { emoji: '🧟', model: 'human', colors: { jacket: 0x3a2222, pants: 0x2a1c1c, skin: 0x9a9a88, hair: 0x111111, pack: 0x2a1c1c }, speed: 2.8 }, // Молчун убийца
  21: { emoji: '🐗', model: 'dog', color: 0x9a6a5a, scale: 1.5, speed: 2.8 },                        // Мутохряк
  22: { emoji: '🐗', model: 'dog', color: 0x7a4a4a, scale: 1.6, speed: 2.8 },                        // Мутохряк-химера
  23: { emoji: '🐗', model: 'dog', color: 0x6a4a6a, scale: 1.6, speed: 2.8 },                        // Мутохряк-псионик
  1001: { emoji: '🦛', model: 'dog', color: 0x5a5a60, scale: 2.4, speed: 2.0 },                      // Бегемот (босс)
  24: { emoji: '🧟', model: 'human', colors: { jacket: 0xd8d0b8, pants: 0xbab29a, skin: 0xd8d0b8, hair: 0xd8d0b8, pack: 0x8a7a5a }, speed: 2.6 }, // Бинтовик-охотник
  25: { emoji: '🧟', model: 'human', colors: { jacket: 0xc8bca0, pants: 0xa89c80, skin: 0xc8bca0, hair: 0xc8bca0, pack: 0x6a5a3a }, speed: 2.8 }, // Бинтовик-убийца
  26: { emoji: '🧟', model: 'human', colors: { jacket: 0xa89070, pants: 0x8a7a5a, skin: 0xa89070, hair: 0xa89070, pack: 0x5a4a2a }, speed: 2.8 }, // Бинтовик-дьявол
  32: { emoji: '🐝', model: 'arachno', scale: 0.9, speed: 3.4 },                                     // Изменённый шершень
  33: { emoji: '🐝', model: 'arachno', spikes: true, scale: 1.4, speed: 2.6 }                       // Матка шершней
};
// Портреты NPC построек по b_id (рисунки GPT добавляются сюда). Нет рисунка — значок по типу постройки.
export const BUILDING_NPC_ART = {};
export const buildingNpcArt = (bId) => BUILDING_NPC_ART[bId] || null;
export const PLAYER_VISUAL = { emoji: '🧍', art: 'hero', colors: { jacket: 0x3d4a2e, pants: 0x3a3630, skin: 0xc99a78, hair: 0x2a1d14, pack: 0x5a4630 } };
// Облик героя по Семье (faction_id 1…5). sprite — рисованный спрайт из assets/sprites/,
// portrait — из assets/portraits/. null — Семьи ещё нет (новичок), low-poly модель.
// faces — куда смотрит герой на картинке *_front.png.
export const HERO_LOOKS = {
  5: { key: 'hero_5', portrait: 'hero_5', height: 2.35, aspect: 249 / 512, faces: 'left' }  // Полиция (арт GPT)
};
export const heroLook = (familyId) => HERO_LOOKS[familyId] || null;
export const monsterVisual = (id) => MONSTER_VISUALS[id] || { emoji: '👾', art: null, model: 'rat', speed: 2.5 };

// Иконки и 3D-вид предметов по item_id. Для остальных — по виду предмета (kind/навык из данных).
import { CATALOG } from '../../data/registry.js';
export const ITEM_VISUALS = {
  24: { icon: '👊', mesh: null },          // Кулак
  27: { icon: '🔪', mesh: 'knife' },       // Нож «Крысорез»
  115: { icon: '🦯', mesh: 'club' },       // Кусок арматуры
  114: { icon: '🪨', mesh: null },         // Ухватистый бульник
  40: { icon: '🔫', mesh: 'shotgun' },     // Дробовик «Партизан»
  106: { icon: '🔫', mesh: 'shotgun' }     // Самопал
};
const BY_SKILL = { 1: { icon: '🔪', mesh: 'knife' }, 2: { icon: '🪨', mesh: 'club' }, 3: { icon: '🔫', mesh: 'pistol' }, 4: { icon: '🎯', mesh: 'shotgun' }, 5: { icon: '💣', mesh: 'shotgun' } };
const BY_KIND = { armor: '🧥', ammo: '🧨', drink: '🍶', trophy: '🦴', bag: '🎒', other: '📦' };
const BY_SLOT = { 1: '🧢', 3: '🧥', 4: '👖', 5: '🥾', 6: '🧤' };
export function itemVisual(id) {
  if (ITEM_VISUALS[id]) return ITEM_VISUALS[id];
  const it = CATALOG[id];
  if (!it) return { icon: '📦' };
  if (it.kind === 'weapon') return { ...(BY_SKILL[it.skill] || { icon: '🗡', mesh: 'knife' }), mesh: it.slot === 310 ? 'shotgun' : (BY_SKILL[it.skill]?.mesh || 'knife') };
  if (it.kind === 'armor') return { icon: BY_SLOT[it.slot] || '🧥' };
  return { icon: BY_KIND[it.kind] || '📦' };
}
// Оригинальные картинки (image/item/<item_id>_<размер>.gif → assets/items/<item_id>.gif, tools/import/import-images.mjs).
// Есть картинка — <img>, нет — значок. В автономной сборке картинки встраиваются в файл.
const itemFiles = import.meta.glob('../../assets/items/*.{gif,png,webp}', { eager: true, query: '?url', import: 'default' });
const mobFiles = import.meta.glob('../../assets/mobs/*.{gif,png,webp}', { eager: true, query: '?url', import: 'default' });
const mobBigFiles = import.meta.glob('../../assets/mobs-big/*.{jpg,png,webp}', { eager: true, query: '?url', import: 'default' });
const idOf = (p) => Number(p.split('/').pop().replace(/\.[^.]+$/, ''));
export const ITEM_IMAGE_URLS = Object.fromEntries(Object.entries(itemFiles).map(([p, u]) => [idOf(p), u]));
export const MOB_IMAGE_URLS = Object.fromEntries(Object.entries(mobFiles).map(([p, u]) => [idOf(p), u]));
export const MOB_PORTRAIT_URLS = Object.fromEntries(Object.entries(mobBigFiles).map(([p, u]) => [idOf(p), u]));
export const itemImageUrl = (id) => ITEM_IMAGE_URLS[id] || null;
export const itemIcon = (id, cls = 'iimg') => ITEM_IMAGE_URLS[id] ? `<img class="${cls}" src="${ITEM_IMAGE_URLS[id]}" alt="">` : `<span class="${cls} iemo">${itemVisual(id).icon}</span>`;
export const mobIcon = (id, cls = 'iimg') => MOB_IMAGE_URLS[id] ? `<img class="${cls}" src="${MOB_IMAGE_URLS[id]}" alt="">` : `<span class="${cls} iemo">${monsterVisual(id).emoji}</span>`;
