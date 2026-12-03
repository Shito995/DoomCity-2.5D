import { ZONE_CHUNKS, START_CELL, CAPITAL_CELLS, cellToChunk } from './zone.js';
import { RULES } from '../registry.js';

// Все чанки мира. Ключ — "cx_cy". Чанки строятся из карты оригинала (data/chunks/zone.js).
// Когда подключится сервер оригинала, чанки будет отдавать он (метод getChunk).
export const CHUNKS = ZONE_CHUNKS;
const start = cellToChunk(RULES.start.cell || START_CELL);
export const START_CHUNK = start;
// Столицы Семей (game.respawn, city 0): чанк, куда переносит выбор Семьи и где возрождается боец Семьи.
export const CAPITAL_CHUNKS = Object.fromEntries(Object.entries(CAPITAL_CELLS).map(([f, cell]) => [f, cellToChunk(cell)]));
