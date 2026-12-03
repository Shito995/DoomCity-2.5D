// Внешний вид (только графика). Игровые параметры монстров — в data/monsters.js.
export const MONSTER_VISUALS = {
  rat: { emoji: '🐀', art: 'enemy_rat', model: 'rat' },
  mutorat: { emoji: '🐀', art: 'enemy_mutorat', model: 'rat', scale: 1.6, color: 0x6b4f3a },
  dog: { emoji: '🐕', art: 'enemy_dog', model: 'dog' },
  dog_leader: { emoji: '🐺', art: 'enemy_dog_leader', model: 'dog', scale: 1.25, color: 0x2e2620 },
  arachno: { emoji: '🦂', art: 'enemy_arachno', model: 'arachno' },
  arachno_spiked: { emoji: '🦂', art: 'enemy_arachno_spiked', model: 'arachno', spikes: true, scale: 1.15 },
  raider: { emoji: '💀', art: 'enemy_raider', model: 'human', colors: { jacket: 0x5a2a20, pants: 0x2a2a2a, skin: 0x9a7a60, hair: 0x1a1a1a, mask: true, spikes: true }, weapon: 'shotgun' }
};
export const PLAYER_VISUAL = { emoji: '🧍', art: 'hero', colors: { jacket: 0x3d4a2e, pants: 0x3a3630, skin: 0xc99a78, hair: 0x2a1d14, pack: 0x5a4630 } };
export const monsterVisual = (type) => MONSTER_VISUALS[type] || { emoji: '👾', art: null, model: 'rat' };
