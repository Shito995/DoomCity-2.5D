<?php
/**
 * ПРИМЕР точки входа для PHPGameAdapter. Это заготовка, а не игра:
 * здесь нужно вызвать функции оригинального «Города без надежд».
 *
 * Клиент шлёт: POST api.php?action=<действие>
 *   { "action": "combat.move", "params": { "i": 2, "j": 3 }, "client": "doomcity-2.5d/0.3" }
 * Сервер отвечает JSON-конвертом:
 *   { "ok": true, "data": {...}, "events": [...], "player": {...} }
 *   { "ok": false, "error": { "code": "NOT_ENOUGH_AP", "message": "Не хватает ОД" } }
 *
 * Пароли БД берите из переменных окружения или конфигурации ВНЕ репозитория.
 */
declare(strict_types=1);
session_start();
header('Content-Type: application/json; charset=utf-8');

// Если клиент открыт с другого домена (GitHub Pages), разрешите его явно:
// header('Access-Control-Allow-Origin: https://<логин>.github.io');
// header('Access-Control-Allow-Credentials: true');

function reply(array $body): never { echo json_encode($body, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $code, string $message): never { reply(['ok' => false, 'error' => ['code' => $code, 'message' => $message]]); }

$in = json_decode(file_get_contents('php://input') ?: '{}', true) ?: [];
$action = $_GET['action'] ?? ($in['action'] ?? '');
$params = $in['params'] ?? [];

$userId = $_SESSION['user_id'] ?? null;
if (!$userId && $action !== 'init') fail('AUTH', 'Войдите в игру');

// $db = new PDO(getenv('DC_DSN'), getenv('DC_USER'), getenv('DC_PASS'));

switch ($action) {
    case 'init':
        // reply(['ok' => true, 'data' => ['version' => 'original', 'location' => ...], 'events' => [], 'player' => playerSnapshot($userId)]);
    case 'player.get':
    case 'world.chunk':
    case 'combat.start':
    case 'combat.move':
    case 'combat.attack':
    case 'combat.endTurn':
    // ... остальные действия см. docs/API.md
    default:
        fail('NOT_IMPLEMENTED', 'Действие ещё не подключено: ' . $action);
}
