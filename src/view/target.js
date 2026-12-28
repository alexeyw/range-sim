import * as THREE from 'three';
import { useBakedLight } from './baked.js';
import { drawFace } from './face.js';
import { PlateRack } from './rack.js';

// Мишень в тире. У бумаги, картона и пластин одни и те же действия: place — поставить на дистанцию,
// soften — размыть рисунок, clear — новая, hit — след выстрела, update — движение.
export function buildTarget(target, bulletDiameter, assets) {
  const light = new TargetLight(assets);
  return target.kind === 'plates' ? new PlateRack(target, light) : new HungTarget(target, bulletDiameter, light);
}

const PLACES = [5, 7, 10, 15, 25]; // для этих дистанций заранее посчитан свет на щите
const REACH = 0.9; // половина этого щита, м (assets/build_hall.py)

// Свет на мишени: картинка из пяти щитов, по одному на дистанцию.
class TargetLight {
  constructor({ sheetLight, light }) {
    this.map = sheetLight;
    this.map.channel = 1;
    this.map.repeat.set(1 / PLACES.length, 1);
    this.level = light.sheet * Math.PI;
    this.usual = light.average * Math.PI;
  }

  material(options) {
    return useBakedLight(new THREE.MeshStandardMaterial({ ...options, lightMap: this.map, lightMapIntensity: this.level }), this.usual);
  }

  // Говорит точкам предмета, где они на щите: x, y — от точки прицеливания.
  spread(mesh) {
    mesh.updateWorldMatrix(true, false);
    const { geometry } = mesh;
    const { position } = geometry.attributes;
    const uv = new Float32Array(position.count * 2), p = new THREE.Vector3();
    const at = (v) => THREE.MathUtils.clamp(0.5 + v / (2 * REACH), 0.02, 0.98);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      uv[i * 2] = at(p.x);
      uv[i * 2 + 1] = at(p.y);
    }
    geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  }

  at(distance) {
    const nearest = PLACES.reduce((best, d, i) => (Math.abs(d - distance) < Math.abs(PLACES[best] - distance) ? i : best), 0);
    this.map.offset.x = nearest / PLACES.length;
  }
}

// Лист или картон на каретке: висит на рейке на двух зажимах. Пробоины рисуются на нём самом.
const WIRE = 0.72; // тросы каретки над точкой прицеливания, м

class HungTarget {
  constructor(target, bulletDiameter, light) {
    this.target = target;
    this.bullet = bulletDiameter;
    this.light = light;
    const { width, height, lift } = target.paper;
    this.scale = 2048 / Math.max(width, height);
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(width * this.scale);
    this.canvas.height = Math.round(height * this.scale);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.translate(this.canvas.width / 2, this.canvas.height / 2 + lift * this.scale);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 16;

    this.group = new THREE.Group();
    const add = (geometry, material, x, y, z, turn = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.z = turn;
      this.group.add(mesh);
      light.spread(mesh);
    };
    const print = this.#print();
    if (target.kind === 'zones') add(this.#board(), [print, light.material({ color: 0x7d5c3a, roughness: 0.95 })], 0, 0, 0);
    else add(this.#sheet(), print, 0, lift, 0);

    const wood = light.material({ color: 0x9a7448, roughness: 0.8 });
    const black = light.material({ color: 0x101012, roughness: 0.45 });
    const steel = light.material({ color: 0x8a8c8e, roughness: 0.4 });
    const yellow = light.material({ color: 0xc99a1c, roughness: 0.6 });
    const top = lift + height / 2;
    // Верхний край, за который держат зажимы: у восьмиугольника он короткий.
    const edge = target.kind === 'zones' ? target.zones.at(-1).shape[0][0] * 2 : width;
    add(new THREE.CylinderGeometry(0.005, 0.005, Math.max(edge, 0.3) + 0.07, 10), wood, 0, top + 0.004, -0.007, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.0065, 0.0065, WIRE - top, 10), wood, 0, (WIRE + top) / 2, -0.012);
    for (const x of [-edge * 0.3, edge * 0.3]) {
      add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.032, 3), black, x, top - 0.004, 0, Math.PI / 2);
      for (const side of [-1, 1]) add(new THREE.TorusGeometry(0.008, 0.0009, 6, 14), steel, x, top + 0.017, side * 0.006);
    }
    // Каретка на тросах.
    add(new THREE.BoxGeometry(0.27, 0.016, 0.02), steel, 0, WIRE + 0.004, -0.012);
    for (const x of [-0.11, 0.11]) add(new THREE.BoxGeometry(0.035, 0.03, 0.045), yellow, x, WIRE + 0.004, -0.012);
    this.clear();
  }

  // Лист не идеально плоский: низ чуть отходит, края подкручены на пару миллиметров.
  #sheet() {
    const { width, height } = this.target.paper;
    const sheet = new THREE.PlaneGeometry(width, height, 24, 24);
    const p = sheet.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / width, v = 0.5 - p.getY(i) / height;
      p.setZ(i, 0.006 * u * u * 4 * v + 0.0035 * Math.sin(v * 5 + u * 2) * v);
    }
    sheet.computeVertexNormals();
    return sheet;
  }

  // Картон вырезан по контуру, у него видна толщина.
  #board() {
    const { paper, zones, border } = this.target;
    const outline = zones.at(-1).shape.map(([x, y]) => new THREE.Vector2(x + Math.sign(x) * border, y + Math.sign(y - paper.lift) * border));
    const depth = 0.004;
    const board = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth, bevelEnabled: false }).translate(0, 0, -depth);
    const { uv, position } = board.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + position.getX(i) / paper.width, 0.5 + (position.getY(i) - paper.lift) / paper.height);
    return board;
  }

  // Размытие зрения считается по снимку, а в нём нет того, что закрыто прицелом: от цифры видна
  // одна верхушка, и она мерцала бы над целиком. Поэтому рисунок листа размывается заранее.
  #print() {
    this.softness = { value: 0 };
    const print = this.light.material({ map: this.texture, roughness: 0.92 });
    const light = print.onBeforeCompile;
    print.onBeforeCompile = (shader) => {
      light(shader);
      shader.uniforms.softness = this.softness;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float softness;')
        .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, softness);');
    };
    print.customProgramCacheKey = () => 'baked-print';
    return print;
  }

  // radius — насколько мишень сейчас размыта для глаза, точек экрана.
  soften(radius) {
    this.softness.value = Math.max(0, Math.log2(Math.max(radius, 0.01) * 0.8));
  }

  place(height, distance) {
    this.group.position.set(0, height, -distance);
    this.light.at(distance);
  }

  update() {}

  clear() {
    drawFace(this.ctx, this.target, this.scale);
    this.texture.needsUpdate = true;
  }

  hit({ x, y, onPaper }) {
    if (!onPaper) return;
    const { ctx, scale } = this;
    const [torn, dark] = this.target.kind === 'zones' ? ['#c49b70', '#0b0806'] : ['#cfc8b6', '#070707'];
    const r = (this.bullet / 2) * scale;
    // У каждой пробоины свой рваный край: 6–9 лепестков, загнутых внутрь.
    const petals = 6 + Math.floor(Math.random() * 4);
    const turn = Math.random() * 6.283;
    const edge = (a, base, tear) => {
      const w = Math.cos((a - turn) * petals);
      return r * (base + tear * Math.max(0, w) ** 6 + 0.03 * Math.sin(a * 23 + turn * 9));
    };
    const outline = (base, tear) => {
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * 2 * Math.PI, k = edge(a, base, tear);
        ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
      }
      ctx.fill();
    };
    ctx.save();
    ctx.translate(x * scale, -y * scale);
    // Пуля вытирается о бумагу: серый ободок со свинцом и нагаром.
    const wipe = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.35);
    wipe.addColorStop(0, 'rgba(38,36,34,0.9)');
    wipe.addColorStop(0.55, 'rgba(60,57,53,0.7)');
    wipe.addColorStop(1, 'rgba(90,86,80,0)');
    ctx.fillStyle = wipe;
    ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
    ctx.fillStyle = torn; // разлом светлее лицевой стороны
    outline(0.84, 0.42);
    ctx.fillStyle = dark;
    outline(0.74, 0.36);
    ctx.restore();
    this.texture.needsUpdate = true;
  }
}
