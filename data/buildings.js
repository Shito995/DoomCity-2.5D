// Содержимое зданий (логика). Расположение зданий — в data/chunks/*.js.
export const BUILDINGS = {
  bar: {
    type: 'bar',
    title: 'Бар «Ржавый гвоздь»',
    icon: '🍺',
    npc: { art: 'npc_barman', emoji: '🧔' },
    greeting: '«Заходи, странник. Тут тепло, и пока никто не стреляет. Чего надо?»',
    services: [
      { id: 'drink', icon: '🍺', name: 'Кружка браги', price: 5, heal: 15, reply: '«Пей, пока тёплая. Ну, почти тёплая.»' },
      { id: 'room', icon: '🛏', name: 'Комната на ночь', price: 15, healFull: true, reply: 'Вы проспали до утра. Здоровье восстановлено.' }
    ]
  },
  shop: {
    type: 'shop',
    title: 'Лавка Барыги',
    icon: '🛒',
    shopId: 'baryga',
    npc: { art: 'npc_trader', emoji: '🧑‍🔧' },
    greeting: '«Смотри, но руками не трогай. Всё по-честному: деньги — товар.»'
  }
};
