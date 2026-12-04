import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import streetsUrl from '../../assets/models/streets.glb?url';

// Дороги и уличные мелочи (0.17.0): Quaternius «Downtown City MegaKit» (CC0), assets/models/streets.glb (≈0.7 МБ).
// Модели: Street_4Lane, Street_2Lane, Street_4WayIntersection, Street_TIntersection, Sidewalk_Straight_3m,
// Sidewalk_Corner_Round_3m, Decal_Crosswalk_Wide, Prop_ManholeCover, Prop_Drain, Prop_Bollard, Prop_Planter_Single.
// Только внешний вид: ЧТО и ГДЕ стоит — в данных клетки (roads[].kit, decor[type=kit]);
// этот же формат потом будет заполнять админка (ручная расстановка).
export const STREET_Y = 0.4;   // бордюр ниже (15 см → 6 см), чтобы герой не «тонул» в тротуаре
let kit = null, loading = null;

export function loadStreets() {
  if (loading) return loading;
  loading = new Promise((res) => new GLTFLoader().load(streetsUrl, (g) => {
    kit = {};
    for (const s of g.scenes) {
      s.traverse(o => {
        if (!o.isMesh) return;
        o.receiveShadow = true;
        o.castShadow = /Prop_Bollard|Prop_Planter/.test(s.name);
        o.userData.shared = true;   // общие геометрия и материалы — не удалять при выгрузке клетки
        for (const m of [].concat(o.material)) {
          if (m.map) m.map.encoding = THREE.LinearEncoding;   // как вся графика игры (без sRGB)
          m.metalness = 0; m.roughness = 0.92; m.vertexColors = false;
          if (/Decal/.test(m.name)) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; }
        }
      });
      kit[s.name] = s;
    }
    res(kit);
  }, undefined, () => res(null)));
  return loading;
}

export const streetsReady = () => !!kit;

// Модель из набора или null (набор не загружен — останется простая плоскость/ничего).
// e: { kit, x, z, y?, rot?, sx?, sz?, s? }
export function kitModel(e) {
  const src = kit && kit[e.kit];
  if (!src) return null;
  const t = src.clone();
  const flat = /^(Street|Sidewalk|Decal)/.test(e.kit);
  t.scale.set((e.sx || 1) * (e.s || 1), flat ? STREET_Y : (e.s || 1), (e.sz || 1) * (e.s || 1));
  t.rotation.y = e.rot || 0;
  t.position.set(e.x, (e.y || 0) + (flat ? 0.15 * STREET_Y + 0.03 : 0), e.z);
  return t;
}
