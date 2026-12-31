import { bandNoise } from './random.js';

// Руки стрелка: две пружины (руки и запястья), дрожание, дыхание, усталость.
// Мышь задаёт только желаемое направление рук — aim. Всё остальное происходит само.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Body {
  constructor(params, random) {
    this.p = params;
    this.random = random;
    const noise = (n) => ({ x: bandNoise(random, n.band), y: bandNoise(random, n.band), amp: n });
    this.noises = {
      drift: noise(params.arms.drift),
      sway: noise(params.arms.sway),
      wander: noise(params.wrists.wander),
      tremor: noise(params.wrists.tremor),
    };
    this.level = { sway: 1, finger: 1 };
    this.load = 1; // во сколько раз пистолет труднее раскачать, чем полноразмерный без обвеса
    this.brace = 1; // во сколько раз кисти жёстче обычного: так держат пистолет, когда ждут очередь
    this.shake = 1; // личная поправка к дрожанию из настроек
    this.time = 0;
    this.aim = { x: 0, y: 0 };
    this.arm = { x: 0, y: 0, vx: 0, vy: 0 };
    this.wrist = { x: 0, y: 0, vx: 0, vy: 0 }; // инерция и отдача
    this.push = { x: 0, y: 0, vx: 0, vy: 0 }; // отдельно: увод от пальца
    this.back = { z: 0, v: 0 };
    this.roll = { a: 0, v: 0 };
    this.grip = 0; // сила пальца, уже уравновешенная хватом
    this.pushDirection = params.finger.direction;
    this.breathPhase = 0;
    this.breathRate = 1;
    this.breathDepth = 1;
    this.holding = false;
    this.heldFor = 0;
    this.gasp = false;
    this.fatigue = 0;
  }

  // Каждое нажатие уводит ствол чуть по-своему.
  newPull() {
    const [x, y] = this.p.finger.direction;
    const turn = this.random.normal() * this.p.finger.directionSpread;
    const size = clamp(1 + 0.2 * this.random.normal(), 0.5, 1.6);
    this.pushDirection = [
      size * (x * Math.cos(turn) - y * Math.sin(turn)),
      size * (x * Math.sin(turn) + y * Math.cos(turn)),
    ];
  }

  // Во сколько раз дрожание сильнее обычного.
  unsteadiness() {
    const { comfortable, limit } = this.p.breath;
    const { start, gain } = this.p.fatigue;
    const tired = 1 + gain * Math.max(0, this.fatigue - start);
    const late = clamp((this.heldFor - comfortable) / (limit - comfortable), 0, 1);
    const calm = this.holding && !this.gasp ? 0.75 : 1;
    return this.shake * this.level.sway * tired * (calm + 0.8 * late);
  }

  step(dt, { fingerForce, wantHold, resting }) {
    this.time += dt;
    this.#breathe(dt, wantHold);
    const { tireTime, restTime } = this.p.fatigue;
    this.fatigue = clamp(this.fatigue + (resting ? -dt / restTime : dt / tireTime), 0, 1);

    const { arms, wrists, finger } = this.p;
    const accel = {};
    for (const axis of ['x', 'y']) {
      const v = 'v' + axis;
      const a = arms.omega ** 2 * (this.aim[axis] - this.arm[axis]) - 2 * arms.damping * arms.omega * this.arm[v];
      this.arm[v] += a * dt;
      this.arm[axis] += this.arm[v] * dt;
      accel[axis] = a;
    }

    this.grip += ((fingerForce - this.grip) * dt) / finger.gripLag;
    const unbalanced = (fingerForce - this.grip) * finger.push * this.level.finger;
    const omega = wrists.omega * Math.sqrt(this.brace / this.load);
    const w2 = omega ** 2;
    const c = 2 * wrists.damping * omega;
    ['x', 'y'].forEach((axis, i) => {
      const v = 'v' + axis;
      this.wrist[v] += (-w2 * this.wrist[axis] - c * this.wrist[v] - wrists.inertia * accel[axis]) * dt;
      this.wrist[axis] += this.wrist[v] * dt;
      this.push[v] += (w2 * (unbalanced * this.pushDirection[i] - this.push[axis]) - c * this.push[v]) * dt;
      this.push[axis] += this.push[v] * dt;
    });

    this.back.v += (-900 * this.back.z - 40 * this.back.v) * dt;
    this.back.z += this.back.v * dt;
    this.roll.v += (-700 * this.roll.a - 30 * this.roll.v) * dt;
    this.roll.a += this.roll.v * dt;
  }

  #breathe(dt, wantHold) {
    const { limit } = this.p.breath;
    if (!wantHold) this.gasp = false;
    if (this.heldFor >= limit) this.gasp = true;
    this.holding = wantHold && !this.gasp;
    if (this.holding) this.heldFor += dt;
    else {
      // После долгой задержки дыхание глубже и чаще, пока не отдышался.
      this.breathDepth = Math.max(this.breathDepth, 1 + this.heldFor / 12);
      this.heldFor = Math.max(0, this.heldFor - 2.5 * dt);
      this.breathDepth += ((1 - this.breathDepth) * dt) / 4;
    }
    this.breathRate += (((this.holding ? 0 : 1) - this.breathRate) * dt) / 0.2;
    this.breathPhase += (dt * this.breathRate * (0.6 + 0.4 * this.breathDepth)) / this.p.breath.period;
  }

  // Вдох — подъём, выдох — спуск, потом короткая пауза внизу.
  breathLift() {
    const phase = this.breathPhase % 1;
    const wave = phase < 0.75 ? (1 - Math.cos((2 * Math.PI * phase) / 0.75)) / 2 : 0;
    return this.p.breath.amplitude * this.breathDepth * wave;
  }

  recoil(params) {
    const vary = () => 1 + params.spread * this.random.normal();
    this.wrist.vy += params.muzzleRise * vary();
    this.wrist.vx += params.muzzleSide * vary() + 0.35 * this.random.normal();
    this.arm.vy += params.armRise * vary();
    this.back.v += params.back * vary();
    this.roll.v += 0.9 * this.random.normal() + 0.6;
    const shift = this.p.recoilShift;
    this.aim.x += shift.x * this.random.normal();
    this.aim.y += shift.y * this.random.normal() + shift.up;
  }

  // Поза в этот момент; withoutWrist и withoutPush нужны для разбора ошибки.
  pose({ withoutWrist = false, withoutPush = false } = {}) {
    const t = this.time;
    const { drift, sway, wander, tremor } = this.noises;
    const k = this.unsteadiness();
    const shiver = k / this.load; // быструю дрожь гасит вес
    const arm = {
      x: this.arm.x + k * (drift.amp.x * drift.x(t) + sway.amp.x * sway.x(t)),
      y: this.arm.y + k * (drift.amp.y * drift.y(t) + sway.amp.y * sway.y(t)) + this.breathLift(),
    };
    if (withoutWrist) return { arm, wrist: { x: 0, y: 0 }, roll: 0, back: this.back.z };
    const pushed = withoutPush ? 0 : 1;
    const wrist = {
      x: this.wrist.x + pushed * this.push.x + k * wander.amp.x * wander.x(t) + shiver * tremor.amp.x * tremor.x(t),
      y: this.wrist.y + pushed * this.push.y + k * wander.amp.y * wander.y(t) + shiver * tremor.amp.y * tremor.y(t),
    };
    return { arm, wrist, roll: this.roll.a, back: this.back.z };
  }
}
