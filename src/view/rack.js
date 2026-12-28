import * as THREE from 'three';

// Ряд падающих пластин на раме. Как пластины падают, считает src/sim/plates.js.
const FLOOR = -1.55; // пол под точкой прицеливания, м
const PAINT = '#d8a922'; // жёлтые, как остальная сталь в этом зале

export class PlateRack {
  constructor(target, light) {
    this.target = target;
    this.light = light;
    this.group = new THREE.Group();
    const { plates, radius, thickness } = target;
    const hinge = plates[0].y - radius;
    const half = plates.at(-1).x + 0.16;
    const frame = light.material({ color: 0x2b2d30, roughness: 0.6, metalness: 0.2 });
    const dirty = light.material({ color: 0x55504a, roughness: 0.75 });
    const add = (parent, geometry, material, [x, y, z], turn = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(...turn);
      parent.add(mesh);
      light.spread(mesh);
      return mesh;
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

    // Швеллер лицом к стрелку, за ним полка, на которую пластины ложатся.
    add(this.group, box(2 * half, 0.075, 0.008), dirty, [0, hinge - 0.045, 0.012]);
    add(this.group, box(2 * half, 0.006, 0.05), frame, [0, hinge - 0.008, -0.012]);
    add(this.group, box(2 * half, 0.03, 0.03), frame, [0, hinge - 0.03, -0.17]);
    for (const x of [-half + 0.12, half - 0.12]) {
      add(this.group, box(0.05, 0.03, 0.2), frame, [x, hinge - 0.045, -0.09]);
      const height = hinge - 0.07 - FLOOR;
      for (const lean of [-0.16, 0.16]) {
        add(this.group, box(0.045, height / Math.cos(lean), 0.045), frame, [x, FLOOR + height / 2, -0.06 + (Math.tan(lean) * height) / 2], [-lean, 0, 0]);
      }
      add(this.group, box(0.05, 0.012, 0.6), frame, [x, FLOOR + 0.006, -0.06]);
    }

    // Пластины: каждая на своей петле, краска и следы пуль — на своём холсте.
    const rim = light.material({ color: 0x8f8d88, roughness: 0.6, metalness: 0.2 });
    this.plates = plates.map(({ x }) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      const joint = new THREE.Group();
      joint.position.set(x, hinge, 0);
      this.group.add(joint);
      const paint = light.material({ map: texture, roughness: 0.5 });
      // Торец, лицо и спина — отдельные части цилиндра.
      add(joint, new THREE.CylinderGeometry(radius, radius, thickness, 48).rotateX(Math.PI / 2), [rim, paint, rim], [0, radius, 0]);
      add(joint, box(0.05, 0.03, thickness * 0.8), rim, [0, 0.004, 0]);
      return { joint, texture, ctx: canvas.getContext('2d') };
    });
    this.clear();
  }

  soften() {}

  place(height, distance) {
    this.group.position.set(0, height, -distance);
    this.light.at(distance);
  }

  update({ plates }) {
    plates?.items.forEach(({ tilt }, i) => { this.plates[i].joint.rotation.x = -tilt; });
  }

  clear() {
    for (const { ctx, texture } of this.plates) {
      ctx.fillStyle = PAINT;
      ctx.fillRect(0, 0, 512, 512);
      // Краску обновляют кистью поверх старых следов: она неровная.
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '120,90,20' : '255,226,120'},0.05)`;
        ctx.beginPath();
        ctx.ellipse(Math.random() * 512, Math.random() * 512, 30 + Math.random() * 90, 12 + Math.random() * 30, Math.random() * 3, 0, 7);
        ctx.fill();
      }
      texture.needsUpdate = true;
    }
  }

  // Пуля разбивается о сталь: краска отбита, вокруг лучи размазанного свинца.
  hit({ plate, x, y, onPaper }) {
    if (!onPaper) return;
    const { ctx, texture } = this.plates[plate];
    const { radius, plates } = this.target;
    const scale = 256 / radius, at = plates[plate];
    const r = 0.009 * scale;
    ctx.save();
    ctx.translate(256 + (x - at.x) * scale, 256 - (y - at.y) * scale);
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 6.283, reach = r * (1.1 + 1.6 * Math.random() ** 2);
      ctx.strokeStyle = `rgba(78,79,82,${0.2 + 0.4 * Math.random()})`;
      ctx.lineWidth = r * (0.08 + 0.18 * Math.random());
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
      ctx.stroke();
    }
    ctx.fillStyle = '#6d6f73';
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.283, k = r * (0.92 + 0.22 * Math.random());
      ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    }
    ctx.fill();
    ctx.fillStyle = '#3d3f43';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.4, 0, 7);
    ctx.fill();
    ctx.restore();
    texture.needsUpdate = true;
  }
}
