import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { handheld } from './handheld.js';

const SURFACES = ['plaster', 'concrete', 'floor', 'zinc', 'trap', 'acoustic', 'rubber', 'polymer', 'slide'];
const SKIN = ['hand', 'arm'];
// Телефону картинки вдвое меньше по стороне: видеопамяти на них уходит 140 МБ вместо 560.
const PICTURES = handheld ? './models/small' : './models';

const draco = new DRACOLoader().setDecoderPath('./lib/three/addons/libs/draco/gltf/');
const models = (manager) => new GLTFLoader(manager).setDRACOLoader(draco);

// Загружает тир и обвес; onProgress получает долю готового от 0 до 1. Пистолеты — в loadPistol.
export async function loadAssets(onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_, done, all) => onProgress(done / all);
  const shapes = models(manager);
  const pictures = new THREE.TextureLoader(manager);
  // Развёртка в GLB считает строки картинки сверху, поэтому переворачивать её не нужно.
  const picture = async (path, { srgb = false, repeat = true, flip = false } = {}) => {
    const t = await pictures.loadAsync(`${PICTURES}/${path}.avif`);
    t.flipY = flip;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = handheld ? 4 : 8;
    return t;
  };
  const surface = async (folder, name) => {
    const [map, normalMap, roughnessMap] = await Promise.all([
      picture(`${folder}/${name}_color`, { srgb: true }), picture(`${folder}/${name}_normal`), picture(`${folder}/${name}_rough`)]);
    return [name, { map, normalMap, roughnessMap }];
  };
  const [gear, hall, around, light, hallLight, sheetLight, surfaces, skin] = await Promise.all([
    shapes.loadAsync('./models/gear.glb'),
    shapes.loadAsync('./models/hall.glb'),
    new HDRLoader(manager).loadAsync('./models/around.hdr'),
    fetch('./models/light.json').then((r) => r.json()),
    picture('hall_light', { repeat: false }),
    picture('sheet_light', { repeat: false, flip: true }),
    Promise.all(SURFACES.map((n) => surface('surfaces', n))),
    Promise.all(SKIN.map((n) => surface('skin', n))),
  ]);
  around.mapping = THREE.EquirectangularReflectionMapping;
  light.average = averageLight(around.image);
  return {
    gear: gear.scene, hall: hall.scene, around, light, hallLight, sheetLight,
    surfaces: Object.fromEntries(surfaces), skin: Object.fromEntries(skin),
  };
}

// Модель пистолета и рук, которые его держат. Руки у всех пистолетов с ударником одни, поэтому каждому своя копия.
const loaded = new Map();
export async function loadPistol({ id, model = id, hands }) {
  const load = (name) => {
    if (!loaded.has(name)) loaded.set(name, models().loadAsync(`./models/${name}.glb`).catch((error) => { loaded.delete(name); throw error; }));
    return loaded.get(name);
  };
  const [gun, grip] = await Promise.all([load(model), load(hands)]);
  return { gun: gun.scene, hands: grip.scene.clone() };
}

// Средняя яркость кругового снимка; строки у полюсов занимают меньше неба.
function averageLight({ data, width, height }) {
  let sum = 0, weight = 0;
  for (let y = 0; y < height; y += 2) {
    const w = Math.sin(((y + 0.5) / height) * Math.PI);
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) sum += w * Math.min(4, THREE.DataUtils.fromHalfFloat(data[i + c]));
      weight += 3 * w;
    }
  }
  return sum / weight;
}
