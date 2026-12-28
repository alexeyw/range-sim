import * as THREE from 'three';
import { hallLevel, useBakedLight } from './baked.js';
import { scatterBrass } from './brass.js';
import { handheld } from './handheld.js';

// Крытый тир по фотографиям. Форма, фактуры и свет готовятся в assets/build_hall.py.
const FINISH = {
  plaster: { roughness: 1, metalness: 0 },
  concrete: { roughness: 1, metalness: 0 },
  floor: { roughness: 1, metalness: 0 },
  zinc: { roughness: 1, metalness: 0.35, relief: 0.5 }, // при полном рельефе в луче фонаря цинк рябит
  trap: { roughness: 1, metalness: 0 },
  acoustic: { roughness: 1, metalness: 0 },
  rubber: { roughness: 1, metalness: 0 },
  plain: { roughness: 0.55, metalness: 0 },
  metal: { roughness: 0.42, metalness: 0.3 },
  wire: { roughness: 0.6, metalness: 0 },
};

const KEY_LIGHT = 1.4; // лампа над стрелком, в тех же единицах, что и снимок отражений

export function buildRoom(scene, assets) {
  const { hall, hallLight, light, surfaces } = assets;
  hallLight.channel = 1;
  const intensity = light.hall * Math.PI; // картинка света хранит яркость белой поверхности
  const materials = {
    lamp: new THREE.MeshBasicMaterial(),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb0aa, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd0a050, roughness: 0.32, metalness: 1, vertexColors: true }),
  };
  for (const [name, { relief = 1, ...finish }] of Object.entries(FINISH)) {
    materials[name] = useBakedLight(new THREE.MeshStandardMaterial({
      ...surfaces[name], ...finish, vertexColors: true, lightMap: hallLight, lightMapIntensity: intensity,
    }), light.average * Math.PI);
    // Плитка перевёрнута по вертикали вместе с развёрткой.
    if (surfaces[name]) materials[name].normalScale.set(relief, -relief);
  }
  hall.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.userData.surface = mesh.material.name.split('.')[0];
    mesh.material = materials[mesh.userData.surface];
    mesh.matrixAutoUpdate = false;
  });
  scene.add(hall);
  scatterBrass(scene, materials.brass);

  // Отражения и рассеянный свет для пистолета, рук и гильз: вид вокруг с места стрелка.
  scene.environment = assets.around;

  // Лампа над стрелком: её тени от рук и целика считаются на ходу.
  const key = new THREE.DirectionalLight(0xfff0dc, KEY_LIGHT);
  key.position.set(0.5, 3.0, 0.15);
  key.target.position.set(0, 1.45, -0.6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(handheld ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -0.32, right: 0.32, top: 0.32, bottom: -0.32, near: 0.5, far: 3 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.0006;
  key.shadow.radius = 3;
  scene.add(key, key.target);

  // Яркость света в зале, 1 — весь.
  return (level) => {
    hallLevel.value = scene.environmentIntensity = level;
    key.intensity = KEY_LIGHT * level;
    materials.lamp.color.setRGB(1, 0.955, 0.885).multiplyScalar(6 * level);
  };
}
