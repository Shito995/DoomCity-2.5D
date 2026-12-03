import { chunkKey } from '../../core/world/ChunkCoords.js';
import { CITY } from './city.js';
import { WASTELAND } from './wasteland.js';

// Все известные чанки тестового мира. Ключ — "cx_cy" (клетка глобальной карты).
// Когда подключится оригинал, чанки будет отдавать сервер (метод getChunk).
export const CHUNKS = Object.fromEntries([CITY, WASTELAND].map(c => [chunkKey(c.cx, c.cy), c]));
export const START_CHUNK = { cx: 0, cy: 0 };
