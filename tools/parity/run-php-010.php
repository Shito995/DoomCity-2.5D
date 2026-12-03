<?php
// Эталон для 0.10: лабиринты (LabyrinthLayout), ремонт (RepairCalculator), рыбалка (FishingCalculator)
// из настоящего php_game. Использование: php tools/parity/run-php-010.php <php_game/src> <game.json> > tests/fixtures/php-parity-010.json
$src = $argv[1]; $game = json_decode(file_get_contents($argv[2]), true);
foreach (['Labyrinth/Domain/LabyrinthLayout.php', 'Economy/Domain/Stage6Rules.php', 'Economy/Domain/Calculator/RepairCalculator.php', 'Building/Domain/Calculator/FishingCalculator.php'] as $f) require $src . '/' . $f;
use PhpGame\Labyrinth\Domain\LabyrinthLayout; use PhpGame\Economy\Domain\Calculator\RepairCalculator; use PhpGame\Building\Domain\Calculator\FishingCalculator;
$out = ['labyrinth' => [], 'repair' => [], 'fishing' => []];
foreach ($game['ruins'] as $r) {
  if (!$r['leveled']) continue;
  $desc = [];
  foreach ([$r['roomDescId'], $r['turnsDescId'], $r['exitDescId']] as $g) $desc[$g] = array_map(fn($d) => $d['infoId'], $game['ruinDesc'][(string)$g]);
  $L = new LabyrinthLayout($r['bId'], $r['maxRuinLevel'], $r['minTurns'], $r['maxTurns'], $r['roomDescId'], $r['turnsDescId'], $r['exitDescId'], $desc);
  for ($lvl = 1; $lvl <= $r['maxRuinLevel']; $lvl++) $out['labyrinth'][] = ['bId' => $r['bId'], 'level' => $lvl, 'room' => $L->roomInfoId($lvl), 'exit' => $L->hasExit($lvl), 'transitions' => $L->transitions($lvl)];
}
$R = new RepairCalculator();
mt_srand(2026);
for ($i = 0; $i < 300; $i++) { $max = mt_rand(1, 5000); $state = mt_rand(0, $max - 1); $cost = mt_rand(0, 30000); $rar = mt_rand(0, 1); $rating = [0, 500, 1000, 1500, 5000, 40000][mt_rand(0, 5)];
  $out['repair'][] = ['in' => [$cost, $state, $max, $rar, $rating], 'out' => $R->normal($cost, $state, $max, $rar, $rating)]; }
$F = new FishingCalculator();
for ($i = 0; $i < 300; $i++) { $roll = mt_rand() / mt_getrandmax(); $a = [$roll, mt_rand(1, 4), mt_rand(0, 40) / 2, mt_rand(0, 60) / 10, mt_rand(1, 4), mt_rand(1, 70), mt_rand(5, 119) + 0.5, mt_rand(5, 60), mt_rand(1, 3), mt_rand(1, 3), mt_rand(1, 3), mt_rand(0, 3) / 1, mt_rand(25, 100), mt_rand(0, 100) / 10];
  $out['fishing'][] = ['in' => $a, 'out' => [
    $F->fishSize($a[0], $a[1], $a[2]), $F->lineBreakChance($a[3], $a[4], $a[5], $a[6]), $F->biteSeconds($a[7], $a[8], $a[9], $a[10], $a[1] % 3 + 1),
    $F->terrainBreakChance($a[10], $a[11], $a[8], $a[3], $a[6]), $F->jerkForce($a[3], $a[0], $a[12]), $F->escapeChance($a[13], $a[4]),
    $F->reelDistance(max(0.1, $a[3]), $a[6], $a[4], $a[5]), $F->skillGain($a[5], $a[7], $a[6], $a[0] + 0.5)]]; }
echo json_encode($out);
