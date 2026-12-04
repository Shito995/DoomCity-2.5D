# Город без надежд — 2.5D

2.5D-клиент (Three.js) для браузерной RPG «Город без надежд» с **отделённой игровой логикой**.
Сейчас игра работает в тестовом режиме с ботами (LocalGameAdapter). Позже её можно подключить
к PHP-серверу оригинала (PHPGameAdapter), и графический клиент при этом переписывать не придётся.

## Быстрый старт
```bash
npm install
npm run dev               # http://localhost:5173 (с --host — доступно и с телефона в той же сети)
npm test                  # автотесты игровых механик
npm run parity            # сверка боевых формул с PHP-оригиналом и боя с формулами
npm run sim:newbie        # прохождение новичка 1 → 15 через GameAPI
npm run import:images     # картинки предметов и мобов оригинала → assets/ (нужны исходники игры)
npm run build                 # версия для тестировщиков в dist/ (без меню «Разработчик»)
npm run build:dev             # версия разработчика в dist-dev/ (отладка, тест боя, сброс, редактор)
npm run build:standalone      # один файл dist-standalone/index.html (для тестировщиков)
npm run build:standalone-dev  # один файл dist-standalone-dev/index.html (разработчика)
```
В версии для тестировщиков инструменты разработчика вырезаются при сборке (`__DEV_TOOLS__`, `vite.config.js`):
нет раздела «Разработчик» в меню, окна отладки, `?debug`, `?lab` и доступа к игре из консоли.

Параметры адреса (только версия разработчика и `npm run dev`): `?debug=1` открывает режим отладки, `?lab=1` — режим тестирования боя, `?seed=123` фиксирует случайности,
а `?server=php&api=https://сайт/api.php` переключает игру на PHP-сервер.

## APK для тестировщиков
`android-shell/` — оболочка Android, открывающая версию для тестировщиков с сайта. Собирается на GitHub
(`.github/workflows/apk.yml`), готовый файл — в релизе `tester-apk`. Адрес игры меняется при ручном запуске сборки.

## Сторонние ресурсы
`assets/models/hero/` — Quaternius «Universal Base Characters» и «Universal Animation Library» [Standard], лицензия CC0 1.0 (свободно, без указания автора).
`assets/models/trees.glb` — Quaternius «Textured Stylized Trees», CC0 1.0.
`assets/models/streets.glb` — Quaternius «Downtown City MegaKit», CC0 1.0.

## Структура
```
client/      графический клиент: engine/ world/ characters/ combat/ ui/
core/        игровая логика без графики: formulas/ systems/ world/, GameEngine, GameAPI
adapters/    local/ (тест с ботами), php/ (сервер оригинала + пример api.php)
data/        оружие, броня, монстры, задания, магазины, чанки, баланс
assets/      items/ mobs/ mobs-big/ (картинки оригинала), models/ textures/ portraits/ sounds/
editor/      редактор карты и чанков (заготовка)
tests/       автотесты (vitest)
docs/        ARCHITECTURE.md, API.md, COMBAT.md, QUESTS.md, NEWBIE_SIM.md, DATA.md, MAPPING.md, OPEN_QUESTIONS.md, PHP_INTEGRATION.md, TESTING.md
```

## Публикация
GitHub Actions на каждый push в `main`/`dev` прогоняет тесты, собирает обе версии и автономный HTML и публикует на GitHub Pages:
корень сайта — версия для тестировщиков, `/dev/` — версия разработчика.
Автономный файл для тестировщиков лежит на сайте как `doomcity-standalone.html`, а также в артефактах сборки. Есть и настройка для Vercel (`vercel.json`).

## Правила работы
- Разработка ведётся в ветке `dev`, в `main` изменения попадают через Pull Request.
- Тесты запускаются автоматически перед каждым коммитом (`.githooks/pre-commit`).
- Пароли, токены и доступы к БД в репозиторий не кладутся (`.env.local` в `.gitignore`).
