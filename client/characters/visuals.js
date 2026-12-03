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
  9: { emoji: '🦂', art: 'enemy_arachno_spiked', model: 'arachno', spikes: true, scale: 1.15, speed: 2.8 } // Шипастый арахноящер
};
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
export const itemIcon = (id) => itemVisual(id).icon;
