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
npm run build             # сайт в dist/ (игра + редактор)
npm run build:standalone  # один файл dist-standalone/index.html для телефона
```
Параметры адреса: `?debug=1` открывает режим отладки, `?lab=1` — режим тестирования боя (он же кнопка ⚔), `?seed=123` фиксирует случайности,
а `?server=php&api=https://сайт/api.php` переключает игру на PHP-сервер.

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
GitHub Actions на каждый push в `main`/`dev` прогоняет тесты, собирает сайт и автономный HTML и публикует всё на GitHub Pages.
Автономный файл лежит на сайте как `doomcity-standalone.html`, а также в артефактах сборки. Есть и настройка для Vercel (`vercel.json`).

## Правила работы
- Разработка ведётся в ветке `dev`, в `main` изменения попадают через Pull Request.
- Тесты запускаются автоматически перед каждым коммитом (`.githooks/pre-commit`).
- Пароли, токены и доступы к БД в репозиторий не кладутся (`.env.local` в `.gitignore`).
