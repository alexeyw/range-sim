import * as THREE from 'three';
import { makeBeam, makeLens } from './optics.js';
import { Reload } from './reload.js';

// Пистолет, руки и обвес из моделей (assets/build_gun.py, build_hands.py, build_gear.py). Начало
// координат — вершина прорези целика, ствол смотрит в −z.

// Кисти держат пистолет и ходят вместе с ним, а предплечья идут за руками стрелка: отдача их
// почти не трогает. В модели у каждой точки записано, насколько она принадлежит предплечью.
const WRIST = {
  head: 'attribute float _arm;\nuniform mat4 arms;\n#include <common>',
  body: '#include <morphtarget_vertex>\ntransformed = mix(transformed, (arms * vec4(transformed, 1.0)).xyz, _arm);',
};

function bend(material, { arms, apart }, more) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.arms = arms;
    shader.uniforms.apart = apart;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', WRIST.head).replace('#include <morphtarget_vertex>', WRIST.body);
    more?.(shader);
  };
  material.customProgramCacheKey = () => `wrist-${material.type}`;
  return material;
}

// Кожа пропускает свет: граница тени на ней мягкая и тёплая, а в складках — красноватая.
function softenSkin(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_fragment_begin>', `${NO_FLASH}
      #if NUM_DIR_LIGHTS > 0
        float lit = dot(geometryNormal, directionalLights[0].direction);
        vec3 wrap = saturate((lit + vec3(0.45, 0.16, 0.10)) / (1.0 + vec3(0.45, 0.16, 0.10))) - saturate(lit);
        reflectedLight.directDiffuse += max(wrap, 0.0) * directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb) * 0.8;
      #endif`)
    .replace('#include <common>', 'uniform float apart;\n#include <common>')
    // Складки затенены для хвата; когда руки расходятся, тень соседней руки должна уйти.
    .replace('#include <color_fragment>', 'float folds = mix(vColor.g, 1.0, apart);\ndiffuseColor.rgb *= pow(vec3(max(folds, 0.08)), vec3(0.74, 1.0, 1.06));')
    .replace('#include <lights_fragment_end>', 'radiance *= folds;\n#include <lights_fragment_end>');
}

// Вспышка освещает стены, но не руки и не заднюю часть пистолета: между ними и дульным срезом
// сам пистолет, а тени от этого света игра не считает.
const { lights_fragment_begin: LIGHTS } = THREE.ShaderChunk;
const NO_FLASH = LIGHTS.replace('( NUM_POINT_LIGHTS > 0 )', '( 0 > 1 )');
if (NO_FLASH === LIGHTS) throw new Error('В этой версии three.js свет вспышки отключается иначе');

// Затенение щелей приглушает и отражения: без этого чёрный металл светится изнутри.
function shadeCrevices(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', NO_FLASH).replace('#include <lights_fragment_end>', 'float open = vColor.g * vColor.g;\nradiance *= open;\nreflectedLight.directSpecular *= open;\n#include <lights_fragment_end>');
  };
  material.customProgramCacheKey = () => 'crevices';
  return material;
}

const textured = (maps, more) => {
  const m = new THREE.MeshStandardMaterial({ ...maps, roughness: 1, vertexColors: true, ...more });
  m.normalScale.set(1, -1);
  return m;
};

// Краски и металлы одни на все пистолеты и обвес.
export function makeFinishes({ surfaces }) {
  return {
    Steel: shadeCrevices(textured(surfaces.slide, { metalness: 0.25 })),
    Polymer: shadeCrevices(textured(surfaces.polymer, { metalness: 0 })),
    BarrelSteel: shadeCrevices(textured({ normalMap: surfaces.slide.normalMap, roughnessMap: surfaces.slide.roughnessMap }, { color: 0x6d6e70, metalness: 0.9, roughness: 0.8 })),
    Follower: new THREE.MeshStandardMaterial({ color: 0xc24a12, roughness: 0.55 }),
    Brass: new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 1, roughness: 0.32 }),
    Copper: new THREE.MeshStandardMaterial({ color: 0xb87350, metalness: 1, roughness: 0.3 }),
    SightBlack: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.75 }),
    SightWhite: new THREE.MeshStandardMaterial({ color: 0xe9e8e0, roughness: 0.6 }),
    // Световод собирает свет боками и светится торцом.
    Fiber: new THREE.MeshStandardMaterial({ color: 0x3a0502, emissive: 0xff2a10, emissiveIntensity: 2.6, roughness: 0.4 }),
    LightGlass: new THREE.MeshStandardMaterial({ color: 0xb9c2c6, roughness: 0.15 }),
  };
}

function dress(object, finishes) {
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.material = finishes[mesh.material.name];
    mesh.castShadow = mesh.receiveShadow = true;
  });
  return object;
}

// Пламя одиночного выстрела и очереди, доли. В очереди оно мигает немногим больше, чем сам пистолет, когда
// трясётся перед мишенью: замер по правилу WCAG 2.3.1 в Chrome. [допущение]
const FULL = { size: 1, light: 1 }, EMBER = { size: 0.4, light: 0.3 };

const STOCK_SIGHTS = ['RearSight', 'FrontSight', 'RearOutline', 'FrontDot'], FIBER_SIGHTS = ['FiberRear', 'FiberFront', 'FiberDot'];

// model — сцены { gun, hands } этого пистолета, gear — сцена обвеса, finishes — из makeFinishes.
export function buildPistol(pistol, model, { skin, gear, finishes }) {
  const gun = dress(model.gun, finishes);
  const slide = gun.getObjectByName('SlideGroup');
  const trigger = gun.getObjectByName('TriggerGroup');
  const hammer = gun.getObjectByName('HammerGroup'); // у пистолетов с ударником курка нет
  const slideHome = slide.position.z;

  // Руки: сетка висит на пистолете, поправка для предплечий приходит каждый кадр.
  const arms = new THREE.Group();
  const side = (name) => {
    const own = { arms: { value: new THREE.Matrix4() }, apart: { value: 0 } };
    const flesh = { Hand: bend(textured(skin.hand), own, softenSkin), Arm: bend(textured(skin.arm), own, softenSkin) };
    const shadow = bend(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), own);
    const object = model.hands.getObjectByName(name);
    const meshes = [];
    object.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.material = flesh[mesh.material.name];
      mesh.customDepthMaterial = shadow;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      meshes.push(mesh);
    });
    const shape = (name, value) => {
      for (const mesh of meshes) mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]] = value;
    };
    return { object, shape, ...own };
  };
  const right = side('RightHand'), left = side('LeftHand');
  gun.add(model.hands);
  const reload = new Reload({ gun, hands: model.hands, timing: pistol.reload, works: pistol.works });

  // Обвес: каждая деталь стоит на своём месте и показывается, когда её поставили.
  const { muzzleZ } = pistol.body;
  const bore = -pistol.sights.heightOverBore;
  const attach = (name, parent, z) => {
    const part = dress(gear.getObjectByName(name).clone(), finishes);
    part.position.z = z;
    part.visible = false;
    parent.add(part);
    return part;
  };
  const extra = {};
  if (pistol.slots.sight.includes('dot')) extra.dot = attach('Dot', slide, pistol.mounts.dot);
  if (pistol.slots.muzzle.includes('compensator')) extra.compensator = attach('Compensator', gun, muzzleZ);
  if (pistol.slots.light.includes('light')) extra.light = attach('Light', gun, pistol.mounts.light);
  let beam = null;
  let ember = FULL;

  // Вспышка и пороховой дымок у дульного среза.
  const flash = new THREE.Group();
  const flame = (texture, size, z, bright, more) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, ...more }));
    sprite.material.color.setScalar(bright);
    sprite.position.z = z;
    sprite.userData = { size, wide: 1 };
    flash.add(sprite);
    return sprite;
  };
  // Затвор и руки закрывают дульный срез от стрелка, поэтому видно только то, что выходит за них:
  // языки пламени в 10–15 см и ореол. Ореол рождается в самом глазу и ложится поверх пистолета.
  const flames = [flame(flashTexture(1), 0.12, -0.012, 3), flame(flashTexture(2), 0.24, -0.05, 3.4), flame(flashTexture(3), 0.17, -0.09, 3)];
  const halo = flame(haloTexture(), 0.5, -0.03, 1, { depthTest: false });
  // Из окон компенсатора пламя бьёт вверх, и его видно над затвором.
  const jet = flame(jetTexture(), 0.1, 0.018, 2.6);
  jet.position.y = 0.045;
  flash.visible = false;
  const glow = new THREE.PointLight(0xffb968, 0, 12, 2);
  gun.add(flash, glow);
  const smoke = new Smoke();
  gun.add(smoke.group);

  // Курок: взведён, спущен или его отводит палец. Затвор на ходу назад прижимает его ещё дальше.
  let slack = 0;
  const cock = ({ travel, cocked, hammer: ready }, moving) => {
    const { cocked: angle } = pistol.works, { breakAt } = pistol.doubleAction;
    slack = cocked ? Math.min(slack, travel) : travel; // до этого места спуск курка не трогает
    const drawn = ready ? 1 : cocked ? (travel - slack) / (breakAt - slack) : 0;
    return angle * Math.max(drawn, 1.12 * Math.min(1, moving / 0.012));
  };
  let safe = 0;
  const inverse = new THREE.Matrix4(), toArms = new THREE.Matrix4();
  return {
    gun,
    arms,
    reload,
    cover: null, // стекло коллиматора, если оно заклеено
    port: new THREE.Vector3(...(pistol.body.port ?? [pistol.body.slideWidth / 2, -0.0105, -0.062])),
    // Ставит обвес из описания, собранного в src/sim/assemble.js.
    fit({ fitted, sights, body: { flashZ } }) {
      const show = (names, on) => names.forEach((name) => { const part = gun.getObjectByName(name); if (part) part.visible = on; });
      show(STOCK_SIGHTS, fitted.sight !== 'fiber');
      show(FIBER_SIGHTS, fitted.sight === 'fiber');
      if (extra.dot) extra.dot.visible = sights.kind === 'dot';
      if (extra.dot?.visible && !extra.dot.userData.lens) {
        const lens = (extra.dot.userData.lens = makeLens(sights));
        lens.position.y = sights.height;
        extra.dot.add(lens);
      }
      this.cover = sights.covered ? extra.dot.userData.lens : null;
      extra.dot?.userData.lens?.cover(Boolean(sights.covered));
      if (extra.compensator) extra.compensator.visible = fitted.muzzle === 'compensator';
      jet.visible = fitted.muzzle === 'compensator';
      if (extra.light) extra.light.visible = fitted.light === 'light';
      flash.position.set(0, bore, flashZ - 0.004);
      glow.position.set(0, bore, flashZ - 0.06);
      smoke.muzzle = flashZ;
    },
    // Луч фонаря: источники света появляются вместе с фонарём, иначе они зря нагружают видеокарту.
    shine(on, candela) {
      const fitted = Boolean(extra.light?.visible);
      if (fitted && !beam) {
        beam = makeBeam(candela);
        beam.group.position.set(0, -0.0575, pistol.mounts.light - 0.045);
        gun.add(beam.group);
      }
      if (!beam) return;
      beam.group.visible = fitted;
      beam.set(on && fitted);
    },
    // again — выстрел из очереди: языки остаются на месте и съёживаются, чтобы не мигали.
    fire(again) {
      ember = again ? EMBER : FULL;
      if (!again) for (const f of flames) {
        f.material.rotation = Math.random() * 6.28;
        f.userData.wide = 0.8 + Math.random() * 0.4;
      }
      smoke.puff();
    },
    // Пистолет и предплечья уже стоят там, где их держат руки у прицела; смена магазина уводит
    // пистолет оттуда, поэтому поправка для предплечий считается до неё.
    update({ slide: moving, trigger: finger, change, magazine, flash: flashLevel, away, head, aim }, dt) {
      const triggerTravel = finger.travel;
      slide.position.z = slideHome + moving.travel;
      if (hammer) hammer.rotation.x = cock(finger, moving.travel);
      trigger.rotation.x = -triggerTravel / 0.024;
      gun.updateMatrixWorld();
      arms.updateMatrixWorld();
      toArms.multiplyMatrices(inverse.copy(gun.matrixWorld).invert(), arms.matrixWorld);
      reload.update({ change, head, aim, magazine, slide: moving }, dt);
      // Палец лежит на спуске, а когда пистолет опущен или без магазина — вдоль рамки.
      safe += ((away ? 1 : 0) - safe) * Math.min(1, dt / 0.09);
      const pulled = Math.min(1, triggerTravel / pistol.trigger.fullTravel) * (1 - safe);
      right.shape('pulled', pulled);
      right.shape('safe', safe);
      for (const name of ['eject', 'drop']) right.shape(name, reload.shape[name]);
      for (const name of ['open', 'hold']) left.shape(name, reload.shape[name]);
      gun.updateMatrixWorld();
      reload.forearm('right', right.object, toArms, head, reload.busy, right.arms.value);
      reload.forearm('left', left.object, toArms, head, Math.max(reload.busy, reload.apart), left.arms.value);
      right.apart.value = 0.35 * reload.apart;
      left.apart.value = 0.7 * reload.apart;

      flash.visible = flashLevel > 0;
      const seen = flashLevel ** 1.6;
      for (const f of flames) {
        f.scale.setScalar(ember.size * f.userData.size * f.userData.wide * (0.6 + 0.4 * flashLevel));
        f.material.opacity = seen * ember.light;
      }
      halo.scale.setScalar(halo.userData.size);
      jet.scale.setScalar(ember.size * jet.userData.size * (0.7 + 0.3 * flashLevel));
      jet.material.opacity = seen * ember.light;
      halo.material.opacity = 0.2 * seen;
      glow.intensity = 5 * seen;
      smoke.update(dt);
    },
  };
}

// Дымок: несколько полупрозрачных клубов, которые быстро расходятся.
class Smoke {
  constructor() {
    this.group = new THREE.Group();
    this.muzzle = 0;
    const map = smokeTexture();
    this.puffs = Array.from({ length: 14 }, () => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x9a978f, transparent: true, opacity: 0, depthWrite: false }));
      sprite.visible = false;
      this.group.add(sprite);
      return { sprite, age: 9, v: new THREE.Vector3() };
    });
    this.next = 0;
  }

  puff() {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < 5; i++) {
      const p = this.puffs[this.next++ % this.puffs.length];
      p.age = 0;
      p.life = 0.45 + Math.random() * 0.5;
      p.sprite.position.set(r() * 0.01, -0.016 + r() * 0.01, this.muzzle - 0.03 - i * 0.035);
      p.sprite.material.rotation = Math.random() * 6.28;
      p.v.set(r() * 0.12, 0.06 + Math.random() * 0.08, -0.9 + i * 0.14);
    }
  }

  update(dt) {
    for (const p of this.puffs) {
      p.age += dt;
      const t = p.age / p.life;
      p.sprite.visible = t < 1;
      if (t >= 1) continue;
      p.v.multiplyScalar(Math.exp(-6 * dt));
      p.sprite.position.addScaledVector(p.v, dt);
      p.sprite.scale.setScalar(0.03 + 0.11 * Math.sqrt(t));
      p.sprite.material.opacity = 0.16 * (1 - t) ** 1.5 * Math.min(1, t * 12);
    }
  }
}

function picture(draw, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  draw(ctx, size / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Рваное пламя: ядро и языки разной длины.
function flashTexture(seed) {
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < 5; i++) random();
  return picture((ctx, R) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) {
      const a = random() * 6.283, reach = R * (0.3 + 0.65 * random() ** 2.2), wide = 0.06 + 0.16 * random();
      const x = Math.cos(a) * reach * 0.12, y = Math.sin(a) * reach * 0.12;
      const g = ctx.createRadialGradient(x, y, 0, x, y, reach * 0.8);
      g.addColorStop(0, 'rgba(255,226,170,0.34)');
      g.addColorStop(0.45, 'rgba(255,170,80,0.20)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach, a - wide, a + wide);
      ctx.fill();
    }
    // Края языков мягкие: раскалённый газ, а не лепестки из бумаги.
    ctx.filter = `blur(${R * 0.035}px)`;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(ctx.canvas, -R, -R);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'lighter';
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.3);
    core.addColorStop(0, 'rgba(255,250,235,1)');
    core.addColorStop(0.4, 'rgba(255,232,175,0.6)');
    core.addColorStop(1, 'rgba(255,185,95,0)');
    ctx.fillStyle = core;
    ctx.fillRect(-R, -R, 2 * R, 2 * R);
  });
}

// Мягкий круг света, который даёт в глазу любой яркий источник.
function haloTexture() {
  return picture((ctx, R) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,${205 - 30 * (i / 10)},${140 - 50 * (i / 10)},${(1 - i / 10) ** 2.2})`);
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, 2 * R, 2 * R);
  });
}

// Два языка пламени, бьющие вверх из окон компенсатора.
function jetTexture() {
  return picture((ctx, R) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = `blur(${R * 0.05}px)`;
    for (const [x, tall] of [[-0.16, 0.95], [0.14, 0.75], [0, 0.6]]) {
      const g = ctx.createLinearGradient(0, R * 0.9, 0, R * (0.9 - 1.7 * tall));
      g.addColorStop(0, 'rgba(255,240,205,0.85)');
      g.addColorStop(0.35, 'rgba(255,190,100,0.4)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo((x - 0.1) * R, R * 0.9);
      ctx.quadraticCurveTo((x - 0.3) * R, 0, x * 1.6 * R, R * (0.9 - 1.7 * tall));
      ctx.quadraticCurveTo((x + 0.3) * R, 0, (x + 0.1) * R, R * 0.9);
      ctx.fill();
    }
  });
}

function smokeTexture() {
  let seed = 11;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  return picture((ctx, R) => {
    for (let i = 0; i < 60; i++) {
      const a = random() * 6.283, d = R * 0.55 * Math.sqrt(random()), r = R * (0.12 + 0.3 * random());
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.13)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-R, -R, 2 * R, 2 * R);
    }
  }, 128);
}
