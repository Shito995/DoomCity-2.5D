// ПОДТВЕРЖДЁННЫЕ ДАННЫЕ ОРИГИНАЛА — мобы.
// Только то, что есть в исходниках. Ключ — оригинальный ID. Поле src — откуда взято.
// Не редактировать вручную ради баланса или графики; обновляется импортом (tools/import/).
// Сверка с источником: tests/original.test.js.
// infoId — ID текста моба (#6001xx). mobId (ID в таблице мобов БД) пока неизвестен.
// group — ID текста группы («Крысы» 600140, «Псы» 600143, «Арахноящеры» 600146).
// weaponItemId — предположение по названию (Зубы крысы 2001003, Хвост ящера 2001006/2001007): status 'probable'.
export const ORIGINAL_MONSTERS = {
  600141: { infoId: 600141, mobId: null, group: 600140, groupName: "Крысы", name: "Крыса", lvl: 2, weaponName: "Зубы",
    weaponItemId: 2001003, weaponItemStatus: 'probable',
    desc: "Самая обычная серая крыса - Rattus norvegicus, какими город был забит ещё до катаклизма.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600141' },
  600142: { infoId: 600142, mobId: null, group: 600140, groupName: "Крысы", name: "Мутокрыса", lvl: 4, weaponName: "Зубы мутокрысы",
    weaponItemId: null,
    desc: "Эта крыса почти во всём выглядит как обычная. За исключением того, что она размером с крупную собаку.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600142' },
  600144: { infoId: 600144, mobId: null, group: 600143, groupName: "Псы", name: "Пес", lvl: 3, weaponName: "Зубы пса",
    weaponItemId: null,
    desc: "Бродячая собака, которая избежала участи натурального заменителя коровьего мяса.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600144' },
  600145: { infoId: 600145, mobId: null, group: 600143, groupName: "Псы", name: "Пес вожак", lvl: 5, weaponName: "Зубы пса",
    weaponItemId: null,
    desc: "Этот пёс мало чем отличается от любой другой собаки. Разве, что выглядит как-то более злобно.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600145' },
  600147: { infoId: 600147, mobId: null, group: 600146, groupName: "Арахноящеры", name: "Арахноящер", lvl: 4, weaponName: "Хвост",
    weaponItemId: 2001006, weaponItemStatus: 'probable',
    desc: "Это существо имеет восемь лап, а его спина и морда покрыты толстыми роговыми пластинами. На покачивающемся хвосте заметен острый шип.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600147' },
  600148: { infoId: 600148, mobId: null, group: 600146, groupName: "Арахноящеры", name: "Шипастый арахноящер", lvl: 5, weaponName: "Хвост",
    weaponItemId: 2001007, weaponItemStatus: 'probable',
    desc: "Хитиновый панцирь этого Арахноящера покрыт прочными и острыми шипами. На некоторых заметны окровавленные клочки одежды.",
    src: 'GamePHP/game_other/trans/TheLastCity_text2translate.csv#600148' },
};
