// Соответствие таблиц БД оригинала и данных новой версии.
// Известные таблицы и поля — из скриптов оригинала (GamePHP/game_other/scripts/dps.pl, other_scripts/map_editor.cgi)
// и шаблонов (main/stat_and_skill.tmpl). Неизвестное помечено status: 'unknown' — уточнить по дампу.
export const DB_MAPPING = {
  'game.item': {
    status: 'known-from-dps.pl',
    key: 'item_id',
    target: 'items',
    textKey: 'info_id',          // → game.info_text0 (m1 — название, m2 — краткое, m3 — полное)
    fields: {
      info_id: 'infoId', dam: 'damage', range: 'range', need_ammo_num: 'clip', slot_id: 'slot', skill_id: 'skill',
      attack_1_type: 'attack1Type', attack_2_type: 'attack2Type', min_level: 'minLevel',
      bonus_def: 'bonusDef', bonus_ad: 'bonusAd', bonus_rating: 'bonusRating', is_system: 'isSystem'
    }
  },
  'game.attack_type': {
    status: 'known-from-dps.pl',
    key: 'attack_type',
    target: 'attackTypes',
    fields: { bonus_acc: 'acc', bonus_dam: 'dam', ammo_cost: 'ammo', bonus_crit: 'crit', ap_cost: 'ap' }
  },
  'game.bonus': {
    status: 'known-from-dps.pl',
    key: 'bonus_id',
    target: 'bonuses',
    fields: {
      b_weapon_acc: 'weaponAcc', b_m_weapon_dam: 'weaponDamMult', b_weapon_crit: 'weaponCrit',
      b_attack_od: 'attackAp', b_weapon_range: 'weaponRange', b_move_od: 'moveAp', b_ap: 'ap',
      b_weapon_evan: 'evasion', b_armor: 'armor', b_max_hp: 'maxHp', b_heal_round: 'healRound'
    }
  },
  'game.info_text0': {
    status: 'known-from-map_editor.cgi',
    key: 'info_id',
    target: 'texts',
    filter: 'lang_id = 0',
    fields: { m1: 'name', m2: 'short', m3: 'long' }
  },
  'game.map': {
    status: 'known-from-map_editor.cgi',
    key: ['loc_x', 'loc_y'],
    target: 'locations',
    fields: { loc_x: 'locX', loc_y: 'locY', info_id: 'infoId' }
  },
  'game.mob (?)': { status: 'unknown', target: 'monsters', note: 'Таблица мобов не найдена в исходниках — имя уточнить по дампу' },
  'game.perk (?)': { status: 'unknown', target: 'perks', note: 'Перки: есть шаблоны perk/*.tmpl, таблица неизвестна' },
  'game.faction (?)': { status: 'unknown', target: 'families', note: 'faction_id 1…5 используется в шаблонах' }
};
