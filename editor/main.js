// Редактор карты и чанков — ЗАГОТОВКА.
// Сейчас: просмотр чанков сверху (здания, стены, предметы, двери, зоны появления тварей),
// выгрузка JSON. Дальше (см. ROADMAP.md): перетаскивание объектов, сохранение, импорт карты оригинала.
import { CHUNKS } from '../data/chunks/index.js';
import { CHUNK_W, CHUNK_D } from '../core/world/ChunkCoords.js';
import { propSize } from '../core/world/WorldCollision.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), c = cv.getContext('2d');
const S = 10; // пикселей на метр
const keys = Object.keys(CHUNKS);
$('chunk').innerHTML = keys.map(k => `<option value="${k}">${k} — ${CHUNKS[k].name}</option>`).join('');

const COLORS = { tex_asphalt: '#3a3a3c', tex_sidewalk: '#5f5b55', tex_dirt: '#5a4733', tex_brick: '#7a3e2b', tex_concrete: '#77726a', tex_rust: '#6a3c22' };
const X = (x) => (x + CHUNK_W / 2) * S, Z = (z) => (z + CHUNK_D / 2) * S;

function draw() {
  const def = CHUNKS[$('chunk').value];
  c.clearRect(0, 0, cv.width, cv.height);
  for (const g of [...(def.grounds || []), ...(def.roads || [])]) { c.fillStyle = COLORS[g.tex] || '#444'; c.fillRect(X(g.x - g.w / 2), Z(g.z - g.d / 2), g.w * S, g.d * S); }
  if ($('grid').checked) {
    c.strokeStyle = 'rgba(255,255,255,.07)';
    for (let x = 0; x <= CHUNK_W; x += 4) { c.beginPath(); c.moveTo(x * S, 0); c.lineTo(x * S, CHUNK_D * S); c.stroke(); }
    for (let z = 0; z <= CHUNK_D; z += 4) { c.beginPath(); c.moveTo(0, z * S); c.lineTo(CHUNK_W * S, z * S); c.stroke(); }
  }
  if ($('spawns').checked && def.spawns) {
    const r = def.spawns.rect; c.strokeStyle = '#f44'; c.setLineDash([6, 4]); c.strokeRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * S, (r.z1 - r.z0) * S); c.setLineDash([]);
    c.fillStyle = 'rgba(255,60,60,.12)'; for (const a of def.spawns.avoid || []) c.fillRect(X(a.x0), Z(a.z0), (a.x1 - a.x0) * S, (a.z1 - a.z0) * S);
  }
  for (const b of def.buildings || []) {
    c.fillStyle = COLORS[b.tex] || '#888'; c.globalAlpha = b.wall ? 0.9 : 1;
    c.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * S, b.d * S); c.globalAlpha = 1;
    c.strokeStyle = b.ruined ? '#f90' : '#000'; c.strokeRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * S, b.d * S);
    if (b.buildingId) { c.fillStyle = '#ffd36a'; c.beginPath(); c.arc(X(b.door.x), Z(b.door.z), 5, 0, 7); c.fill(); c.font = '12px sans-serif'; c.fillText(b.name, X(b.x - b.w / 2), Z(b.z - b.d / 2) - 4); }
  }
  for (const p of def.props || []) {
    const s = propSize(p); if (!s) continue;
    c.fillStyle = { car: '#8a6a5a', barrel: p.fire ? '#ff8030' : '#6a3c22', lamp: '#ddd', tree: '#3a5a2a', rock: '#7a6f64' }[p.type] || '#fff';
    c.fillRect(X(p.x - s[0] / 2), Z(p.z - s[1] / 2), Math.max(2, s[0] * S), Math.max(2, s[1] * S));
  }
  const counts = (def.props || []).reduce((a, p) => (a[p.type] = (a[p.type] || 0) + 1, a), {});
  $('info').innerHTML = `<h3>${def.name} <small>(клетка глобальной карты ${def.cx}, ${def.cy})</small></h3>
    <p>Размер чанка: ${CHUNK_W}×${CHUNK_D} м · безопасная зона: ${def.safe ? 'да' : 'нет'}</p>
    <p>Зданий/стен: ${(def.buildings || []).length} · предметы: ${Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ')}</p>
    <p>Тварей при старте: ${def.spawns ? def.spawns.count : 0}</p>
    <div class="legend"><span><i class="sw" style="background:#ffd36a"></i>дверь</span><span><i class="sw" style="background:#ff8030"></i>горящая бочка</span><span><i class="sw" style="border-color:#f44"></i>зона тварей</span></div>
    <pre id="json"></pre>`;
  $('json').textContent = JSON.stringify(def, null, 1);
}
for (const id of ['chunk', 'grid', 'spawns']) $(id).onchange = draw;
$('copy').onclick = () => navigator.clipboard?.writeText(JSON.stringify(CHUNKS[$('chunk').value], null, 2));
draw();
