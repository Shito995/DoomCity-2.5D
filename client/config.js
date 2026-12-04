// Настройки ТОЛЬКО клиента (отображение и поведение ботов-«бродилок»).
// Игровые правила здесь не хранятся — они в core/ и на сервере.
export const CLIENT_CONFIG = {
  // 0.18: id заметки GitHub Gist, куда DoomCity Server Manager пишет адрес сервера 2.5D (doomcity-server.json); пусто — адрес вводится на экране входа
  serverGist: "e4db6144dc60dbb8eb2c140b832dba69",
  // …или публичная заметка этого владельца GitHub с файлом doomcity-server.json (Server Manager создаёт её сам)
  serverGistOwner: "",
  chunkLoadRadius: 1,          // сколько соседних чанков держать загруженными
  monsterPollMs: 4000,         // как часто спрашивать у сервера список тварей в чанке
  aggroRadius: 7.5,            // с какого расстояния тварь бежит к игроку (косметика)
  combatTriggerRadius: 4.5,    // с какого расстояния просить сервер начать бой
  playerSpeed: 5.4,
  playerRadius: 0.4,
  doorRadius: 1.8,
  cameraDistance: 2.2, // отдаление камеры (подобрано в игре)
  zoomMin: 0.55,
  zoomMax: 1.6
};
