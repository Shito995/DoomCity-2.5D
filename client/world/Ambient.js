import * as THREE from 'three';

// Атмосфера: падающий пепел, мерцание огня в бочках, маркер точки назначения.
export class Ambient {
  constructor({ render, world }) {
    this.render = render;
    this.world = world;
    const N = 400, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 40 - 20; pos[i * 3 + 1] = Math.random() * 14; pos[i * 3 + 2] = Math.random() * 40 - 20; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ash = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xa89c90, size: 0.09, transparent: true, opacity: 0.7 }));
    render.scene.add(this.ash);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 24), new THREE.MeshBasicMaterial({ color: 0xf0c070, transparent: true, opacity: 0 }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.y = 0.05;
    render.scene.add(this.marker);
  }

  showMarker(p) { this.marker.position.set(p.x, 0.05, p.z); this.marker.material.opacity = 1; this.marker.scale.set(1.4, 1.4, 1.4); }

  update(dt, t, center) {
    for (const f of this.world.fires) {
      f.ph += dt * 12;
      const s = 1 + Math.sin(f.ph) * 0.12 + Math.sin(f.ph * 2.3) * 0.08;
      f.fl.scale.set(s, s * 1.1, s);
      f.pl.intensity = 1.8 + Math.sin(f.ph * 1.7) * 0.4;
    }
    const p = this.ash.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * 0.7; if (y < 0) y += 14; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t + i) * dt * 0.3); }
    p.needsUpdate = true;
    this.ash.position.set(center.x, 0, center.z);
    const m = this.marker;
    if (m.material.opacity > 0) { m.material.opacity = Math.max(0, m.material.opacity - dt * 1.5); const s = Math.max(0.6, m.scale.x - dt * 0.8); m.scale.set(s, s, 1); }
  }
}
