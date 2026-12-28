import { apply, gunPose, rotation } from './pose.js';

const GRAVITY = 9.81;
const AIR_DENSITY = 1.2;

// Полёт до плоскости мишени: тяжесть и сопротивление воздуха.
// Возвращает точку в плоскости z = −distance и время полёта.
export function fly(origin, direction, speed, ammo, distance) {
  const area = (Math.PI * ammo.diameter ** 2) / 4;
  const drag = (AIR_DENSITY * ammo.dragCoefficient * area) / (2 * ammo.mass);
  const dt = 2e-4;
  let [x, y, z] = origin;
  let [vx, vy, vz] = direction.map((c) => c * speed);
  let t = 0;
  if (vz >= 0) return null;
  while (t < 1) {
    const k = drag * Math.hypot(vx, vy, vz);
    const ax = -k * vx, ay = -k * vy - GRAVITY, az = -k * vz;
    const nz = z + vz * dt + (az * dt * dt) / 2;
    const step = nz <= -distance ? (z + distance) / (z - nz) : 1;
    const h = dt * step;
    x += vx * h + (ax * h * h) / 2;
    y += vy * h + (ay * h * h) / 2;
    z += vz * h + (az * h * h) / 2;
    t += h;
    if (step < 1 || z <= -distance) return { x, y, time: t, speed: Math.hypot(vx, vy, vz) };
    vx += ax * h;
    vy += ay * h;
    vz += az * h;
  }
  return null;
}

// Средняя скорость пули из этого ствола.
export const muzzleSpeed = (ammo, pistol) => ammo.muzzleVelocity + ammo.perBarrel * (pistol.body.barrelLength - ammo.testBarrel);

// Куда попадёт пуля при данной позе. tilt — случайное отклонение от ствола и патрона.
export function impact(pose, pistol, ammo, distance, { boreAngle, speed, tilt = [0, 0] }) {
  const muzzle = pose.point([0, -pistol.sights.heightOverBore, pistol.body.muzzleZ]);
  const local = apply(rotation(tilt[0], boreAngle + tilt[1]), [0, 0, -1]);
  return fly(muzzle, apply(pose.turn, local), speed ?? muzzleSpeed(ammo, pistol), ammo, distance);
}

// Угол ствола к линии прицеливания, при котором на дальности сведения пуля
// приходит в точку прицеливания.
export function zeroAngle(pistol, ammo, eyeToRear) {
  const still = { arm: { x: 0, y: 0 }, wrist: { x: 0, y: 0 } };
  const pose = gunPose(still, pistol, eyeToRear);
  let lo = -0.01, hi = 0.02;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const hit = impact(pose, pistol, ammo, pistol.sights.zeroDistance, { boreAngle: mid });
    if (hit.y < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
