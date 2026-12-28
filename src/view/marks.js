import * as THREE from 'three';
import { useBakedLight } from './baked.js';

// Следы пуль на всём, что не мишень: стены, потолок, пол, короба, щиты, пулеулавливатель.
// След лежит на поверхности тонкой накладкой, обрезан по её краю и освещён тем же запечённым светом.

// Во что превращается каждая поверхность зала. Тросы и лампы пуля пролетает.
const KIND = {
  plaster: 'stone', concrete: 'stone', floor: 'stone', zinc: 'sheet', acoustic: 'sheet', metal: 'sheet',
  glass: 'sheet', plain: 'steel', trap: 'trap', rubber: 'trap',
};
// Половина стороны накладки, м.
const SIZE = { stone: 0.036, sheet: 0.014, steel: 0.021, trap: 0.036 };
const KINDS = Object.keys(SIZE);
const LOOKS = 4; // вариантов каждого следа
const CELL = 128;
const ROOM = 6000; // вершин на все следы: когда место кончится, исчезнут самые старые

const mix = (a, b, k) => a + (b - a) * k;
const step = (from, to, v) => {
  const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

function dice(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// Пятнистый шум от −1 до 1: из него рваные края и крошка.
function cloud(random) {
  const N = 32, grid = Float32Array.from({ length: N * N }, () => random() * 2 - 1);
  const dx = random() * N, dy = random() * N;
  const smooth = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = step(0, 1, x - i), fy = step(0, 1, y - j);
    const at = (p, q) => grid[(((q % N) + N) % N) * N + (((p % N) + N) % N)];
    return mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), fy);
  };
  return (x, y, size, octaves = 4) => {
    let sum = 0;
    for (let o = 0, k = 1; o < octaves; o++, k *= 0.55) sum += k * smooth(x * size * 2 ** o + dx, y * size * 2 ** o + dy);
    return sum;
  };
}

// Один след: в точке (x, y) от −1 до 1 даёт цвет, непрозрачность и высоту в метрах.
const DRAW = {
  // Камень выкрошен воронкой: светлый скол, в середине тёмный свинец, вокруг пыль.
  stone(rough) {
    return (x, y, r, grain) => {
      const torn = r + 0.20 * rough(x, y, 2.2), rim = 0.55;
      const inside = 1 - step(rim - 0.03, rim + 0.01, torn);
      const pit = 1 - step(0.08, 0.24, r + 0.07 * rough(y, x, 5));
      const flake = rough(x + 9, y, 4.5, 3); // сколы лежат уступами
      const tone = (0.62 + 0.12 * grain + 0.10 * flake) * (1 - 0.8 * pit);
      const dust = 0.42 * (1 - step(rim, 0.98, torn));
      return {
        color: inside ? [tone, tone * 0.98, tone * 0.93] : [0.33, 0.32, 0.31],
        alpha: Math.max(inside, dust * (0.6 + 0.8 * grain)),
        height: inside * (-0.0065 * (1 - Math.min(1, torn / rim) ** 2) + 0.0011 * flake + 0.0004 * grain) - 0.005 * pit,
      };
    };
  },
  // Листовой металл пробит насквозь: чёрная дыра, отогнутый блестящий край, вмятина вокруг.
  sheet(rough) {
    return (x, y, r, grain) => {
      const torn = r + 0.05 * rough(x, y, 3), hole = 0.33;
      const dark = 1 - step(hole - 0.03, hole + 0.02, torn);
      const lip = (1 - dark) * (1 - step(hole + 0.04, hole + 0.15, torn + 0.05 * rough(y, x, 6)));
      const tone = mix(0.16, 0.74 + 0.2 * grain, lip) * (1 - dark) + 0.006 * dark;
      return { color: [tone, tone, tone * 0.98], alpha: Math.max(dark, lip * 0.95, 0.5 * (1 - step(hole, 0.95, r))), height: -0.0022 * (1 - step(0, 0.95, r)) };
    };
  },
  // Крашеная сталь: краска отбита, на её месте размазан свинец.
  steel(rough) {
    return (x, y, r, grain) => {
      const torn = r + 0.20 * rough(x, y, 3.2), rim = 0.58;
      const bare = 1 - step(rim - 0.04, rim, torn), dent = 1 - step(0.10, 0.32, r);
      const tone = mix(0.40 + 0.16 * grain + 0.06 * rough(y, x, 5), 0.17, dent) + 0.2 * step(rim - 0.16, rim - 0.05, torn);
      return { color: [tone, tone, tone * 1.03], alpha: Math.max(bare, 0.3 * (1 - step(rim, 1, r))), height: -0.0016 * dent };
    };
  },
  // Пулеулавливатель: на чёрном остаётся серая клякса свинца с брызгами.
  trap(rough) {
    return (x, y, r, grain) => {
      const torn = r + 0.30 * rough(x, y, 4.5, 3), pit = 1 - step(0.12, 0.22, r + 0.04 * rough(y, x, 4));
      const blot = 1 - step(0.34, 0.52, torn);
      const tone = mix(0.58 + 0.16 * grain + 0.08 * rough(y, x, 6), 0.02, pit);
      return { color: [tone, tone, tone * 1.02], alpha: Math.max(pit, blot * (0.75 + 0.25 * grain)) * (1 - step(0.85, 1, r)), height: -0.004 * pit };
    };
  },
};

// Рисует все варианты на один лист: строка — вид следа, столбец — вариант.
function paint() {
  const w = CELL * LOOKS, h = CELL * KINDS.length;
  const color = new Uint8Array(w * h * 4), normal = new Uint8Array(w * h * 4);
  const srgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
  const height = new Float32Array(CELL * CELL);
  KINDS.forEach((kind, row) => {
    for (let look = 0; look < LOOKS; look++) {
      const random = dice(101 + row * 31 + look * 7);
      const draw = DRAW[kind](cloud(random));
      const fine = Float32Array.from({ length: CELL * CELL }, random);
      const at = (x, y) => ((row * CELL + y) * w + look * CELL + x) * 4;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
        const u = ((x + 0.5) / CELL) * 2 - 1, v = ((y + 0.5) / CELL) * 2 - 1;
        // Зерно двух размеров: песчинки и крошка.
        const cx = x >> 2, cy = y >> 2;
        const grain = 0.45 * fine[y * CELL + x] + 0.55 * fine[cy * CELL + cx];
        const p = draw(u, v, Math.hypot(u, v), grain);
        const o = at(x, y), border = Math.min(x, y, CELL - 1 - x, CELL - 1 - y);
        p.color.forEach((c, i) => { color[o + i] = srgb(c); });
        color[o + 3] = 255 * Math.min(1, p.alpha) * Math.min(1, border / 6);
        height[y * CELL + x] = p.height;
      }
      const texel = (2 * SIZE[kind]) / CELL;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
        const get = (i, j) => height[Math.min(CELL - 1, Math.max(0, j)) * CELL + Math.min(CELL - 1, Math.max(0, i))];
        const nx = (get(x - 1, y) - get(x + 1, y)) / (2 * texel), ny = (get(x, y - 1) - get(x, y + 1)) / (2 * texel);
        const l = Math.hypot(nx, ny, 1), o = at(x, y);
        normal.set([127.5 + (127.5 * nx) / l, 127.5 + (127.5 * ny) / l, 127.5 + 127.5 / l, 255], o);
      }
    }
  });
  const texture = (data, space) => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    Object.assign(t, { colorSpace: space, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
    return t;
  };
  return { map: texture(color, THREE.SRGBColorSpace), normalMap: texture(normal, THREE.NoColorSpace) };
}

// Вершина при обрезке: x, y, z, место на листе света (2), место на накладке (2).
// Оставляет часть многоугольника, где sign · v[axis] ≤ 1.
function cut(polygon, axis, sign) {
  const out = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const da = 1 - sign * a[axis], db = 1 - sign * b[axis];
    if (da >= 0) out.push(a);
    if (da * db < 0) out.push(a.map((v, k) => mix(v, b[k], da / (da - db))));
  });
  return out;
}

export class Marks {
  constructor(scene, { hall, hallLight, light }) {
    this.surfaces = [];
    hall.updateMatrixWorld(true);
    hall.traverse((mesh) => { if (KIND[mesh.userData.surface]) this.surfaces.push(mesh); });
    this.ray = new THREE.Raycaster();

    const geometry = (this.geometry = new THREE.BufferGeometry());
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2]]) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(ROOM * size), size).setUsage(THREE.DynamicDrawUsage));
    }
    geometry.setDrawRange(0, 0);
    const material = useBakedLight(new THREE.MeshStandardMaterial({
      ...paint(), roughness: 0.85, metalness: 0, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      lightMap: hallLight, lightMapIntensity: light.hall * Math.PI,
    }), light.average * Math.PI);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1; // раньше стекла и гильз
    scene.add(mesh);
    this.next = 0;
  }

  // Ведёт пулю по точкам пути до первой преграды и оставляет там след.
  // Возвращает вид преграды, место попадания и расстояние до него от начала пути.
  hit(path) {
    let passed = 0;
    for (let i = 1; i < path.length; i++) {
      const along = path[i].clone().sub(path[i - 1]), length = along.length();
      this.ray.set(path[i - 1], along.divideScalar(length));
      this.ray.far = length;
      const [first] = this.ray.intersectObjects(this.surfaces, false);
      if (first) {
        const kind = KIND[first.object.userData.surface];
        this.#stamp(first, kind, along);
        return { kind, distance: passed + first.distance, point: first.point, normal: first.face.normal };
      }
      passed += length;
    }
    return null;
  }

  #stamp({ object, point, face }, kind, flight) {
    const n = face.normal;
    // Скользящий удар вытягивает след вдоль полёта, прямой ложится как попало.
    const square = Math.max(0.3, Math.abs(flight.dot(n)));
    const s = flight.clone().addScaledVector(n, -flight.dot(n));
    if (s.length() < 0.3) s.randomDirection().cross(n);
    s.normalize();
    const t = new THREE.Vector3().crossVectors(n, s);
    const half = SIZE[kind] * (0.85 + 0.35 * Math.random());
    const reach = half / square;

    const { index } = object.geometry, { position, uv1 } = object.geometry.attributes;
    const p = new THREE.Vector3();
    const look = Math.floor(Math.random() * LOOKS), row = KINDS.indexOf(kind);
    const lift = 0.0008 + 0.00008 * Math.abs(point.z);
    for (let i = 0; i < index.count; i += 3) {
      // Берём только треугольники той же плоскости, до которых достаёт накладка.
      let polygon = [];
      for (let k = 0; k < 3; k++) {
        const v = index.getX(i + k);
        p.fromBufferAttribute(position, v).sub(point);
        if (Math.abs(p.dot(n)) > 0.004) break;
        polygon.push([p.x, p.y, p.z, uv1.getX(v), uv1.getY(v), p.dot(s) / reach, p.dot(t) / half]);
      }
      if (polygon.length < 3) continue;
      for (const [axis, sign] of [[5, 1], [5, -1], [6, 1], [6, -1]]) polygon = polygon.length ? cut(polygon, axis, sign) : polygon;
      for (let k = 2; k < polygon.length; k++) this.#triangle([polygon[0], polygon[k - 1], polygon[k]], point, n, lift, look, row);
    }
    for (const a of Object.values(this.geometry.attributes)) a.needsUpdate = true;
  }

  #triangle(corners, point, n, lift, look, row) {
    if (this.next + 3 > ROOM) this.next = 0;
    const { position, normal, uv, uv1 } = this.geometry.attributes;
    for (const [x, y, z, lx, ly, u, v] of corners) {
      const i = this.next++;
      position.setXYZ(i, point.x + x + n.x * lift, point.y + y + n.y * lift, point.z + z + n.z * lift);
      normal.setXYZ(i, n.x, n.y, n.z);
      uv.setXY(i, (look + (u + 1) / 2) / LOOKS, (row + (v + 1) / 2) / KINDS.length);
      uv1.setXY(i, lx, ly);
    }
    this.geometry.setDrawRange(0, Math.max(this.geometry.drawRange.count, this.next));
  }
}
