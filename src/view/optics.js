import * as THREE from 'three';

// Стекло коллиматора с красной точкой.
//
// Линза собирает свет диода в параллельный пучок вдоль оси прибора. Поэтому глаз видит точку там,
// где луч зрения параллелен этой оси, на какой бы части стекла он ни прошёл, а сама точка резка,
// когда глаз смотрит вдаль. Луч ушёл за край окна — точки не видно.
const MOA = Math.PI / 180 / 60;

export function makeLens({ window: { width, height }, moa }) {
  const material = new THREE.ShaderMaterial({
    uniforms: { radius: { value: (moa / 2) * MOA }, size: { value: new THREE.Vector2(width, height) }, glow: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 ray;
      varying vec2 at;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        // Луч зрения в осях прибора: поворот обратен матрице без сдвига.
        ray = transpose(mat3(modelMatrix)) * (world.xyz - cameraPosition);
        at = position.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float radius, glow;
      uniform vec2 size;
      varying vec3 ray;
      varying vec2 at;
      void main() {
        vec2 off = ray.xy / -ray.z;
        float r = length(off), soft = max(fwidth(r), 1e-5);
        float dot = 1.0 - smoothstep(radius - 0.5 * soft, radius + 0.7 * soft, r);
        // Яркая точка чуть расплывается в самом глазу.
        float halo = 0.10 * exp(-pow(r / (radius * 2.4), 2.0)) + 0.002 * exp(-r / (radius * 9.0));
        // Покрытие отражает красное назад к глазу, поэтому мир сквозь стекло чуть зеленее и темнее.
        vec2 edge = abs(at) / (0.5 * size);
        float tint = 0.13 + 0.10 * pow(max(edge.x, edge.y), 6.0);
        vec3 color = vec3(0.010, 0.022, 0.026) * tint + vec3(5.0, 0.10, 0.04) * (dot + halo) * glow;
        gl_FragColor = vec4(color, max(tint, 0.9 * dot * glow)); // диод ярче бумаги: за точкой её не видно
      }`,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false, // резкость считается по тому, что за стеклом
    toneMapped: false,
  });
  // Форма окна: низ прямой, верхние углы скруглены.
  const w = width / 2, h = height / 2, r = 0.0055;
  const shape = new THREE.Shape().moveTo(-w, -h).lineTo(w, -h).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).closePath();
  const lens = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), material);
  lens.renderOrder = 2;
  lens.userData = { width, height, corner: r, moa: moa * MOA };
  // Заклейка спереди: тёмная матовая лента чуть шире окна.
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.002, height + 0.002), new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.95 }));
  tape.position.z = -0.0086;
  lens.add(tape);
  // Точку на заклейке дорисовывает глаз (eye.js): лента размыта, а точка поверх неё резкая.
  lens.cover = (on) => {
    tape.visible = on;
    material.uniforms.glow.value = on ? 0 : 1;
  };
  return lens;
}

// Фонарь под стволом: узкое яркое пятно и слабый широкий конус вокруг.
const LUX = 0.007; // столько освещённости в единицах сцены даёт один люкс [допущение]
export function makeBeam(candela) {
  const group = new THREE.Group();
  const cone = (power, angle, penumbra) => {
    const light = new THREE.SpotLight(0xeaf1ff, 0, 0, angle, penumbra, 2);
    light.userData.power = power * LUX;
    light.target.position.set(0, 0, -10);
    group.add(light, light.target);
    return light;
  };
  const cones = [cone(candela, 0.115, 1), cone(candela * 0.028, 0.62, 0.75)];
  return { group, set(on) { for (const c of cones) c.intensity = on ? c.userData.power : 0; } };
}
