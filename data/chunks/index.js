import { ZONE_CHUNKS, START_CELL, cellToChunk } from './zone.js';
import { RULES } from '../registry.js';

// Все чанки мира. Ключ — "cx_cy". Чанки строятся из карты оригинала (data/chunks/zone.js).
// Когда подключится сервер оригинала, чанки будет отдавать он (метод getChunk).
export const CHUNKS = ZONE_CHUNKS;
const start = cellToChunk(RULES.start.cell || START_CELL);
export const START_CHUNK = start;
// Точка появления в стартовой клетке (локальные координаты) — у центра лагеря.
CHUNKS[`${start.cx}_${start.cy}`].spawnPoint = { x: 0, z: 4 };
CHUNKS[`${start.cx}_${start.cy}`].respawnPoint = { x: 0, z: 4 };
