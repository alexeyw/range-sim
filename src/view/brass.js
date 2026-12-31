import * as THREE from 'three';

// Гильза 9×19: дно с капсюлем, проточка, лёгкий конус, открытое дульце. Ось — вдоль y.
export function casingGeometry(segments = 28) {
  const outline = [
    [0, -0.0089], [0.0021, -0.0089], [0.0022, -0.00955], [0.0046, -0.00955], [0.00498, -0.0092], [0.00498, -0.0084],
    [0.00435, -0.0079], [0.00435, -0.0071], [0.00493, -0.0063], [0.00483, 0.0094], [0.0047, 0.0096], [0.0045, 0.0094], [0.0044, -0.005], [0, -0.0056],
  ];
  // Острые края: у каждого отрезка профиля свои вершины.
  const points = outline.flatMap(([x, y], i) => (i && i < outline.length - 1 ? [[x, y], [x, y]] : [[x, y]]));
  const geometry = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments).toNonIndexed();
  geometry.computeVertexNormals();
  const p = geometry.attributes.position, n = geometry.attributes.normal;
  // Сглаживаем только вокруг оси: наклон вдоль профиля оставляем от грани.
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r < 1e-6) continue;
    const out = Math.hypot(n.getX(i), n.getZ(i)) * Math.sign(n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) || 1);
    n.setXYZ(i, (p.getX(i) / r) * out, n.getY(i), (p.getZ(i) / r) * out);
  }
  // Внутри гильза закопчена, капсюль серебристый: цвет умножается на латунь материала.
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const at = [0, 1, 2].map((k) => [Math.hypot(p.getX(i + k), p.getZ(i + k)), p.getY(i + k)]);
    const inside = at.every(([r, y]) => r < 0.00455 && y > -0.0057);
    const primer = at.every(([r, y]) => r < 0.00215 && y < -0.0088);
    for (let k = 0; k < 3; k++) color.set(inside ? [0.035, 0.03, 0.05] : primer ? [0.9, 1.4, 4.6] : [1, 1, 1], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

// Гильзы, которые настреляли до нас: на полу вокруг места и немного на столе.
export function scatterBrass(scene, material) {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots = [];
  for (let i = 0; i < 150; i++) {
    const far = random() ** 1.7;
    spots.push([-1 + random() * 3.6, 0.0052, -1.65 - far * 2.6]);
  }
  for (let i = 0; i < 70; i++) spots.push([-1 + random() * 3.4, 0.0052, 0.0 + random() * 1.8]);
  for (const [x, z] of [[0.31, -0.71], [0.44, -0.55], [0.12, -0.78], [0.38, -0.80], [0.50, -0.47]]) spots.push([x, 0.9885, z]);
  const pile = new THREE.InstancedMesh(casingGeometry(14), material, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  spots.forEach(([x, y, z], i) => {
    e.set(Math.PI / 2, 0, random() * Math.PI * 2, 'YXZ');
    q.setFromEuler(new THREE.Euler(0, random() * Math.PI * 2, 0)).multiply(new THREE.Quaternion().setFromEuler(e));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    pile.setMatrixAt(i, m);
  });
  pile.receiveShadow = false;
  scene.add(pile);
}

const SMEAR = 26, GLANCE = 0.012; // сколько копий и за какое время, с
const FLYING = 16; // столько смазанных гильз сразу: в очереди их в воздухе больше десятка

// Стреляные гильзы: вылетают вправо, отскакивают от стекла, стола и пола.
export class Casings {
  constructor(scene, onBounce) {
    this.scene = scene;
    this.onBounce = onBounce;
    this.items = [];
    this.geometry = casingGeometry();
    this.material = new THREE.MeshStandardMaterial({ color: 0xc9953f, roughness: 0.34, metalness: 1, vertexColors: true });
    // Быструю гильзу глаз видит смазанной: рисуем её полупрозрачной по всему пути за последний миг.
    const faint = this.material.clone();
    Object.assign(faint, { transparent: true, opacity: 0.095, depthWrite: false });
    this.smear = new THREE.InstancedMesh(this.geometry, faint, SMEAR * FLYING);
    this.smear.frustumCulled = false;
    this.smear.count = 0;
    scene.add(this.smear);
    this.ghost = new THREE.Object3D();
  }

  eject(position) {
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.position.copy(position);
    mesh.rotation.set(Math.PI / 2, 0, 0);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const r = () => Math.random() - 0.5;
    const v = new THREE.Vector3(1.9 + r() * 0.8, 1.5 + r() * 0.7, 0.75 + r() * 0.7);
    this.items.push({ mesh, bounces: 0, v, spin: { x: r() * 50, y: 40 + r() * 40, z: 10 + r() * 30 } });
    if (this.items.length > 40) this.scene.remove(this.items.shift().mesh);
  }

  clear() {
    for (const { mesh } of this.items) this.scene.remove(mesh);
    this.items = [];
    this.smear.count = 0;
  }

  update(dt) {
    for (const c of this.items) {
      if (c.asleep) continue;
      c.v.y -= 9.81 * dt;
      const p = c.mesh.position;
      p.addScaledVector(c.v, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      c.mesh.rotation.z += c.spin.z * dt;
      let hit = null;
      if (p.x > 0.62 && p.x < 0.72 && c.v.x > 0 && p.z < 0.35 && p.z > -0.92 && p.y < 2.1) {
        p.x = 0.62;
        c.v.x *= -0.4;
        hit = 'glass';
      }
      const overTable = p.x < 0.575 && p.z < -0.39 && p.z > -0.86;
      const table = overTable && p.y > 0.9;
      const ground = table ? 0.9885 : 0.0055;
      if (p.y < ground && c.v.y < 0) {
        p.y = ground;
        // Коврик на столе глушит удар, бетонный пол отбрасывает.
        c.v.multiplyScalar(table ? 0.45 : 0.6);
        c.v.y *= table ? -0.5 : -0.75;
        c.spin.x *= 0.6; c.spin.y *= 0.6; c.spin.z *= 0.6;
        hit = table ? 'rubber' : 'floor';
        if (Math.abs(c.v.y) < 0.25) {
          c.asleep = true;
          c.mesh.rotation.set(Math.PI / 2, 0, c.mesh.rotation.z);
        }
      }
      if (hit && c.bounces++ < 4) this.onBounce(hit, c.bounces);
    }
    this.#blurFast();
  }

  #blurFast() {
    const { smear, ghost } = this;
    let n = 0;
    for (const c of this.items) {
      const fast = !c.asleep && c.v.length() > 1.3 && n + SMEAR <= SMEAR * FLYING;
      c.mesh.visible = !fast;
      if (!fast) continue;
      for (let i = 0; i < SMEAR; i++) {
        const back = (GLANCE * i) / (SMEAR - 1);
        ghost.position.copy(c.mesh.position).addScaledVector(c.v, -back);
        const { x, y, z } = c.mesh.rotation;
        ghost.rotation.set(x - c.spin.x * back, y - c.spin.y * back, z - c.spin.z * back);
        ghost.updateMatrix();
        smear.setMatrixAt(n++, ghost.matrix);
      }
    }
    smear.count = n;
    smear.instanceMatrix.needsUpdate = true;
  }
}
