// Монстры. Имена, уровни, описания и названия оружия — из текстов оригинала
// (TheLastCity_text2translate.csv #600141…600148). Здоровье, урон, ОД, деньги и характеристики — ТЕСТОВЫЕ
// (в найденных файлах их нет; заменить по таблицам БД оригинала).
// family — вид (для заданий): rat, dog, arachno.  stats — ловкость, сообразительность, навык, маскировка.
const stats = (lvl) => ({ dex: 12 + 3 * lvl, vit: 5 + lvl, skill: 18 + 3 * lvl, mask: 8 + 2 * lvl });

export const MONSTERS = {
  rat: {
    id: 'rat', family: 'rat', name: "Крыса", lvl: 2, hp: 18, stats: stats(2), xp: 10, money: [3, 6],
    ap: 60, range: 1, attack: {n: 'Зубы', ap: 20, dmg: [2, 4]},
    desc: "Самая обычная серая крыса - Rattus norvegicus, какими город был забит ещё до катаклизма.",
    speed: 2.4
  },
  mutorat: {
    id: 'mutorat', family: 'rat', name: "Мутокрыса", lvl: 4, hp: 30, stats: stats(4), xp: 20, money: [6, 11],
    ap: 70, range: 1, attack: {n: 'Зубы мутокрысы', ap: 25, dmg: [3, 7]},
    desc: "Эта крыса почти во всём выглядит как обычная. За исключением того, что она размером с крупную собаку.",
    speed: 2.6
  },
  dog: {
    id: 'dog', family: 'dog', name: "Пёс", lvl: 3, hp: 26, stats: stats(3), xp: 15, money: [4, 8],
    ap: 80, range: 1, attack: {n: 'Зубы пса', ap: 25, dmg: [3, 6]},
    desc: "Бродячая собака, которая избежала участи натурального заменителя коровьего мяса.",
    speed: 3.4
  },
  dog_leader: {
    id: 'dog_leader', family: 'dog', name: "Пёс вожак", lvl: 5, hp: 40, stats: stats(5), xp: 28, money: [8, 14],
    ap: 90, range: 1, attack: {n: 'Зубы пса', ap: 25, dmg: [4, 8]},
    desc: "Этот пёс мало чем отличается от любой другой собаки. Разве, что выглядит как-то более злобно.",
    speed: 3.6
  },
  arachno: {
    id: 'arachno', family: 'arachno', name: "Арахноящер", lvl: 4, hp: 34, stats: stats(4), xp: 22, money: [7, 12],
    ap: 80, range: 1, attack: {n: 'Хвост', ap: 30, dmg: [4, 7], crit: 0.03},
    desc: "Это существо имеет восемь лап, а его спина и морда покрыты толстыми роговыми пластинами. На покачивающемся хвосте заметен острый шип.",
    speed: 2.8
  },
  arachno_spiked: {
    id: 'arachno_spiked', family: 'arachno', name: "Шипастый арахноящер", lvl: 5, hp: 44, stats: stats(5), xp: 32, money: [10, 16],
    ap: 90, range: 1, attack: {n: 'Хвост', ap: 30, dmg: [5, 9], crit: 0.05},
    desc: "Хитиновый панцирь этого Арахноящера покрыт прочными и острыми шипами. На некоторых заметны окровавленные клочки одежды.",
    speed: 2.8
  },
};
