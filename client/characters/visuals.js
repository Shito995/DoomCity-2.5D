// ВНЕШНИЙ ВИД (только графика). Ключи — оригинальные ID из data/registry.js.
// Здесь нельзя хранить игровые параметры: урон, здоровье, ОД, цены — только в data/.
// speed — скорость «бродилки» на экране (косметика), не влияет на бой.
export const MONSTER_VISUALS = {
  600141: { emoji: '🐀', art: 'enemy_rat', model: 'rat', speed: 2.4 },                                   // Крыса
  600142: { emoji: '🐀', art: 'enemy_mutorat', model: 'rat', scale: 1.6, color: 0x6b4f3a, speed: 2.6 },  // Мутокрыса
  600144: { emoji: '🐕', art: 'enemy_dog', model: 'dog', speed: 3.4 },                                   // Пес
  600145: { emoji: '🐺', art: 'enemy_dog_leader', model: 'dog', scale: 1.25, color: 0x2e2620, speed: 3.6 }, // Пес вожак
  600147: { emoji: '🦂', art: 'enemy_arachno', model: 'arachno', speed: 2.8 },                           // Арахноящер
  600148: { emoji: '🦂', art: 'enemy_arachno_spiked', model: 'arachno', spikes: true, scale: 1.15, speed: 2.8 } // Шипастый арахноящер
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

// Иконки и 3D-вид предметов по оригинальным ID.
export const ITEM_VISUALS = {
  2000024: { icon: '👊', mesh: null },        // Кулак
  2000139: { icon: '🏏', mesh: 'club' },      // Дубина «Усмиритель»
  2000031: { icon: '🔪', mesh: 'machete' },   // Мачете «Рубикон»
  2000041: { icon: '🔫', mesh: 'shotgun' },   // Обрез «Бобик»
  2000185: { icon: '🧥' },                     // Куртка «Охотник»
  2000172: { icon: '🦺' },                     // Бронежилет «Штурмовик»
  2000300: { icon: '💊' },                     // Стимулятор
  2000086: { icon: '🧨' }                      // Патрон 12мм
};
export const itemIcon = (id) => ITEM_VISUALS[id]?.icon || '📦';
