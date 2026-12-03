<?php
// Сверка боевой математики: вызывает НАСТОЯЩИЙ php_game CombatFormulaCalculator на векторах из JSON.
//   php tools/parity/run-php.php <путь к php_game/src> <vectors.json> > out.json
// Исходники php_game в репозиторий не копируются — только результат (tests/fixtures/php-parity.json).
[$self, $src, $vectorsFile] = $argv;
require $src . '/Combat/Domain/Stage7Rules.php';
require $src . '/Combat/Domain/Calculator/CombatFormulaCalculator.php';
$c = new PhpGame\Combat\Domain\Calculator\CombatFormulaCalculator();
$vectors = json_decode(file_get_contents($vectorsFile), true);
$out = [];
foreach ($vectors as $v) {
    $args = $v['args'];
    if ($v['fn'] === 'effects') {
        $units = $v['units'];
        $args[] = function () use (&$units) { return array_shift($units) ?? 0.5; };
    }
    try { $r = $c->{$v['fn']}(...$args); } catch (Throwable $e) { $r = ['error' => $e->getMessage()]; }
    $out[] = ['fn' => $v['fn'], 'args' => $v['args'], 'units' => $v['units'] ?? null, 'result' => $r];
}
echo json_encode($out, JSON_PRESERVE_ZERO_FRACTION);
