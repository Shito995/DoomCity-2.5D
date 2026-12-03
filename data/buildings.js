// Здания. Ключ — info_id здания на карте оригинала (data/original/locations.js).
// Название и описание — из оригинала; услуги, цены, реплики — ТЕСТОВЫЕ.
import { LOCATIONS } from './registry.js';

export const BUILDINGS = {
  // «Hunter's Pub» — в оригинале магазин оружия, где до сих пор наливают. Здесь: выпивка, ночлег, слухи, задания.
  1000452: {
    type: 'bar',
    title: LOCATIONS[1000452].name,
    about: LOCATIONS[1000452].long,
    npc: { art: 'npc_barman' },
    greeting: '«Заходи, странник. Выпить, переночевать, послушать, что люди говорят? Или работу ищешь?»',
    lore: true,
    services: [
      { id: 'drink', name: 'Кружка пива', price: 5, heal: 15, reply: '«Пей, пока холодное. Ну, почти холодное.»' },
      { id: 'room', name: 'Комната на ночь', price: 15, healFull: true, reply: 'Вы проспали до утра. Здоровье восстановлено.' }
    ]
  },
  // «The Big Caliber Store»
  1000437: {
    type: 'shop',
    title: LOCATIONS[1000437].name,
    about: LOCATIONS[1000437].long,
    shopId: 1000437,
    npc: { art: 'npc_trader' },
    greeting: '«Калибр решает всё, запомни. Ну, что берёшь?»'
  }
};
