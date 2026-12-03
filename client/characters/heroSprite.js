import * as THREE from 'three';

// Рисованный герой (2D-спрайт в 3D-мире, всегда смотрит в камеру).
// Картинки: assets/sprites/<key>_front.png и <key>_back.png (фон прозрачный).
// Ракурс выбирается по направлению взгляда модели: к камере — front, от камеры — back;
// влево/вправо — зеркалим. Только графика, на правила не влияет.
const files = import.meta.glob('../../assets/sprites/*.{png,webp}', { eager: true, query: '?url', import: 'default' });
const stem = (p) => p.split('/').pop().replace(/\.[^.]+$/, '');
export const SPRITE_URLS = Object.fromEntries(Object.entries(files).map(([p, u]) => [stem(p), u]));
export const hasHeroSprite = (key) => !!(key && SPRITE_URLS[key + '_front'] && SPRITE_URLS[key + '_back']);

const loader = new THREE.TextureLoader();
function load(url, mirror) {
  const t = loader.load(url);
  t.encoding = THREE.sRGBEncoding;
  if (mirror) { t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; }
  return t;
}

const tmpF = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpR = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

// look: { key, height, aspect, faces: 'left'|'right' } — faces: куда смотрит персонаж на картинке front.
export function attachHeroSprite(group, look) {
  removeHeroSprite(group);
  const u = group.userData;
  const tex = {
    front: load(SPRITE_URLS[look.key + '_front'], false), frontM: load(SPRITE_URLS[look.key + '_front'], true),
    back: load(SPRITE_URLS[look.key + '_back'], false), backM: load(SPRITE_URLS[look.key + '_back'], true)
  };
  const mat = new THREE.SpriteMaterial({ map: tex.front, transparent: true, alphaTest: 0.5 });
  const sp = new THREE.Sprite(mat);
  const h = look.height || 2.3;
  sp.scale.set(h * (look.aspect || 0.5), h, 1);
  sp.center.set(0.5, 0);
  sp.position.y = 0.02;
  sp.userData.baseY = 0.02;
  // тень-пятно под ногами (спрайт сам тень не отбрасывает)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
  group.add(sp, shadow);
  // прячем low-poly тело
  group.children.forEach(c => { if (c !== sp && c !== shadow) { c.visible = false; } });
  u.sprite = sp; u.spriteShadow = shadow;

  sp.onBeforeRender = (renderer, scene, camera) => {
    const ry = group.rotation.y;
    tmpF.set(Math.sin(ry), 0, Math.cos(ry));                       // куда смотрит персонаж
    tmpC.copy(camera.position).sub(group.position).setY(0).normalize(); // к камере
    tmpR.crossVectors(up, tmpC);                                    // «вправо» на экране
    const toCam = tmpF.dot(tmpC) > -0.4;
    const goesLeft = tmpF.dot(tmpR) < 0;
    // на front персонаж смотрит в сторону look.faces, на back — в обратную
    const imgLeft = toCam ? look.faces === 'left' : look.faces !== 'left';
    const mirror = goesLeft !== imgLeft;
    const map = toCam ? (mirror ? tex.frontM : tex.front) : (mirror ? tex.backM : tex.back);
    if (mat.map !== map) { mat.map = map; mat.needsUpdate = true; }
    mat.rotation = group.rotation.z * (goesLeft ? 1 : -1);          // падение в бою
  };
}

export function removeHeroSprite(group) {
  const u = group.userData;
  if (!u.sprite) return;
  group.remove(u.sprite, u.spriteShadow);
  u.sprite.material.dispose();
  u.sprite = null; u.spriteShadow = null;
  group.children.forEach(c => { c.visible = true; });
}
