// Ввод: касания (тап), два пальца (масштаб), колесо мыши, клавиатура.
// Только сообщает о жестах — решения принимают контроллеры.
export class Input {
  constructor(canvas, { onTap, onZoom }) {
    this.keys = {};
    const pointers = new Map();
    let pinchD = 0, tapStart = null;
    const pdist = () => { const a = [...pointers.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
    addEventListener('keydown', e => { this.keys[e.code] = true; });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    canvas.addEventListener('wheel', e => onZoom(e.deltaY > 0 ? 1.1 : 0.9), { passive: true });
    canvas.addEventListener('pointerdown', e => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
      else { tapStart = null; pinchD = pdist(); }
    });
    canvas.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) { const d = pdist(); if (pinchD > 0) onZoom(pinchD / d); pinchD = d; }
    });
    canvas.addEventListener('pointerup', e => {
      pointers.delete(e.pointerId);
      if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 14 && performance.now() - tapStart.t < 500) onTap(e.clientX, e.clientY);
      tapStart = null;
      if (pointers.size < 2) pinchD = 0;
    });
    canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); tapStart = null; });
  }

  // Направление с клавиатуры в мировых осях (камера смотрит вдоль (-1, -1)).
  keyDirection() {
    const k = this.keys;
    let kx = 0, kz = 0;
    if (k.KeyW || k.ArrowUp) kz += 1;
    if (k.KeyS || k.ArrowDown) kz -= 1;
    if (k.KeyD || k.ArrowRight) kx += 1;
    if (k.KeyA || k.ArrowLeft) kx -= 1;
    if (!kx && !kz) return null;
    const x = -kz + kx, z = -kz - kx, l = Math.hypot(x, z);
    return { x: x / l, z: z / l };
  }
}
