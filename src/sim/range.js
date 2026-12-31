import { impact, muzzleSpeed, zeroAngle } from './ballistics.js';
import { Body } from './body.js';
import { Plates } from './plates.js';
import { apply, gunPose } from './pose.js';
import { makeRandom } from './random.js';
import { onPaper, score, summary } from './scoring.js';
import { Trigger } from './trigger.js';

const DT = 0.001;
const TRACE_STEP = 0.008;
const TRACE_LENGTH = 2;
const LOWERED = -0.15; // рад: ниже этого пистолет опущен, руки отдыхают
const FAR = 30; // м: дальше любой стены тира
const EASE = 0.02; // на столько курок контроллера должен отойти, чтобы это считалось движением пальца
const RIDE = 5; // м/с: с такой скоростью отъезжает мишень на каретке [допущение]
const LIMITS = { x: 0.6, up: 0.35, down: -0.4 };

// Тир целиком, без картинки и звука: вход — мышь или контроллер, выход — поза пистолета и события.
export class Range {
  #single = false;

  constructor({ pistol, ammo, target, shooter, level, distance = 10, pullTime = 0.9, seed = 1 }) {
    Object.assign(this, { ammo, shooter, pullTime });
    this.random = makeRandom(seed);
    this.body = new Body(shooter, this.random);
    if (level) this.body.level = level;
    this.pressed = false;
    this.finger = null; // положение курка контроллера; null — палец ведёт игра
    this.turn = 0; // где курок последний раз сменил направление
    this.stale = false; // курок контроллера не отпускали с прошлой мишени
    this.change = null; // идёт смена магазина: { time, locked, rounds — сколько осталось в старом }
    this.wantHold = false;
    this.burst = 0; // сколько выстрелов сделано за это нажатие
    this.traceClock = 0;
    this.leftover = 0;
    this.listeners = [];
    this.equip(pistol);
    this.newTarget({ target, distance });
  }

  // Берёт другой пистолет (из assemble.js): магазин полный, затвор закрыт.
  equip(pistol) {
    this.pistol = pistol;
    this.trigger = new Trigger(pistol.trigger, this.shooter.finger.releaseTime, pistol.doubleAction);
    this.boreAngle = zeroAngle(pistol, this.ammo, this.shooter.eyeToRearSight);
    this.body.load = pistol.load ?? 1;
    this.#hold();
    this.magazine = pistol.capacity;
    this.slide = { time: null, travel: 0, locked: false };
    this.change = this.exitIn = this.finger = null;
    this.turn = 0;
    this.pressed = false;
  }

  on(listener) {
    this.listeners.push(listener);
  }

  emit(type, data = {}) {
    for (const l of this.listeners) l(type, data);
  }

  get lowered() {
    return this.body.aim.y < LOWERED;
  }

  // Мишень едет на новую дистанцию.
  get riding() {
    return this.distance !== this.goal;
  }

  // Палец вдоль рамки: не стреляют из опущенного, без магазина и в едущую мишень.
  get away() {
    return this.lowered || Boolean(this.change) || this.riding;
  }

  get auto() {
    return Boolean(this.pistol.auto) && !this.#single;
  }

  // Автоматическому пистолету велено стрелять одиночными.
  set single(on) {
    if (on === this.#single) return;
    this.#single = on;
    this.#hold();
  }

  #hold() {
    this.body.brace = this.auto ? this.pistol.brace : 1;
  }

  // Идёт очередь: крючок дожат, и затвор, закрывшись, сам спустит следующий выстрел.
  get bursting() {
    const { cocked, effort } = this.trigger;
    return this.auto && !cocked && effort >= 1 && !this.slide.locked && !this.away;
  }

  turnAim(dx, dy) {
    const aim = this.body.aim;
    aim.x = Math.max(-LIMITS.x, Math.min(LIMITS.x, aim.x + dx));
    aim.y = Math.max(LIMITS.down, Math.min(LIMITS.up, aim.y + dy));
  }

  press() {
    if (this.change) return;
    this.finger = null;
    if (this.lowered) {
      this.reload(); // палец вне спуска, пока пистолет опущен
      return;
    }
    if (this.riding) return;
    if (!this.pressed) this.body.newPull();
    this.pressed = true;
  }

  release() {
    this.pressed = false;
  }

  // Курок контроллера: 0 — отпущен, 1 — срыв, чуть больше — дожат до упора.
  squeeze(position) {
    if (position <= 0) this.stale = false;
    if (this.finger === null && position <= 0) return; // контроллер лежит, стреляют мышью
    if (this.away || this.stale) position = 0;
    this.finger = position;
    if (this.pressed) this.turn = Math.max(this.turn, position);
    else this.turn = Math.min(this.turn, position);
    if (Math.abs(position - this.turn) < EASE && position > 0) return;
    if (!this.pressed && position > this.turn) {
      // Новое нажатие уводит ствол по-своему, а перехват на полпути — всё то же нажатие.
      if (this.trigger.travel <= this.pistol.trigger.resetAt) this.body.newPull();
      this.pressed = true;
    } else if (position < this.turn || position <= 0) this.pressed = false;
    this.turn = position;
  }

  // Магазин меняют не мгновенно: моменты записаны в pistol.reload.
  reload() {
    if (this.change || this.magazine === this.pistol.capacity || this.slide.time !== null || this.exitIn !== null) return;
    this.release();
    this.change = { time: 0, locked: this.slide.locked, rounds: Math.max(0, this.magazine - 1) };
    this.emit('reload', { locked: this.change.locked });
  }

  #changeMagazine() {
    const c = this.change;
    if (!c) return;
    const { pistol } = this;
    const { out, in: seated, slide, ready, readyClosed } = pistol.reload;
    const before = c.time;
    c.time += DT;
    const now = (moment) => before < moment && c.time >= moment;
    if (now(out)) {
      this.magazine = c.locked ? 0 : 1; // без магазина остаётся только патрон в стволе
      this.emit('magazineOut');
    }
    if (now(seated)) {
      this.magazine = pistol.capacity;
      this.emit('magazineIn');
    }
    if (c.locked && now(slide)) {
      // С задержки затвор идёт вперёд не с самого заднего положения.
      const { slideBackTime, slideForwardTime, slideTravel } = pistol.recoil;
      const k = Math.sqrt(1 - this.slide.travel / slideTravel);
      this.slide = { time: slideBackTime + k * slideForwardTime, travel: this.slide.travel, locked: false };
      this.trigger.cocked = true;
      this.emit('slideForward');
    }
    if (c.time >= (c.locked ? ready : readyClosed)) this.change = null;
  }

  // Новая мишень. Ближе, чем можно этой мишени, её не поставить: до железа не меньше семи метров.
  // ride — не появляется на месте сразу, а доезжает от прежней дистанции на глазах у стрелка.
  newTarget({ target = this.target, distance = this.wanted, ride = false } = {}) {
    this.target = target;
    this.wanted = distance;
    this.goal = Math.max(distance, target.nearest ?? 0); // где мишень встанет
    if (!ride) this.distance = this.goal;
    else {
      this.release();
      this.stale = this.finger > 0;
    }
    this.plates = target.kind === 'plates' ? new Plates(target) : null;
    this.run = null; // подход к пластинам: { from, to }, время по часам тела
    this.runs = []; // время законченных подходов, с
    this.shots = [];
    this.burst = 0;
    this.trace = [];
    // Серию с самовзводным пистолетом начинают со спущенного курка.
    if (this.pistol.doubleAction && !this.slide.locked && !ride) this.trigger.hammer = false;
    this.emit('target');
  }

  get summary() {
    return summary(this.shots);
  }

  advance(seconds) {
    this.leftover += seconds;
    while (this.leftover >= DT) {
      this.leftover -= DT;
      this.#step();
    }
  }

  #step() {
    this.#changeMagazine();
    if (this.riding) this.distance += Math.max(-RIDE * DT, Math.min(RIDE * DT, this.goal - this.distance));
    for (const event of this.plates?.step(DT) ?? []) {
      if (event === 'raised') this.run = null;
      this.emit(event);
    }
    const live = !this.slide.locked && this.slide.time === null && !this.change;
    const event = this.trigger.step(DT, this.pressed, this.pullTime, live, this.finger);
    if (event === 'break') {
      this.burst = 0;
      this.#ignite();
    }
    if (event && !(event === 'reset' && this.slide.locked)) this.emit(event);

    this.body.step(DT, { fingerForce: this.trigger.force, wantHold: this.wantHold, resting: this.lowered });
    this.#moveSlide();

    this.traceClock += DT;
    if (this.traceClock >= TRACE_STEP) {
      this.traceClock = 0;
      this.#record();
    }
    if (this.exitIn !== null) {
      this.exitIn -= DT;
      if (this.exitIn <= 0) {
        this.exitIn = null;
        this.#fire();
      }
    }
  }

  // Ударник пошёл: пуля выйдет из ствола через несколько миллисекунд.
  #ignite() {
    this.exitIn = this.pistol.lockTime + (1.1 * this.pistol.body.barrelLength * 2) / muzzleSpeed(this.ammo, this.pistol);
  }

  gun(options) {
    return gunPose(this.body.pose(options), this.pistol, this.shooter.eyeToRearSight);
  }

  // Куда смотрит ствол прямо сейчас, без случайного рассеивания.
  aimPoint(options) {
    return impact(this.gun(options), this.pistol, this.ammo, this.distance, { boreAngle: this.boreAngle });
  }

  #record() {
    if (this.riding) return;
    const { arm } = this.body;
    if (Math.abs(arm.x) > 0.1 || Math.abs(arm.y) > 0.1) return;
    const p = this.aimPoint();
    if (!p) return;
    this.trace.push({ t: this.body.time, x: p.x, y: p.y, effort: this.trigger.effort });
    while (this.trace.length && this.body.time - this.trace[0].t > TRACE_LENGTH) this.trace.shift();
  }

  #fire() {
    const { random, pistol, ammo, body } = this;
    const tilt = [pistol.spread * random.normal(), pistol.spread * random.normal()];
    const speed = muzzleSpeed(ammo, pistol) + ammo.velocitySpread * random.normal();
    const pose = this.gun();
    const launch = { boreAngle: this.boreAngle, tilt, speed };
    const hit = impact(pose, pistol, ammo, this.distance, launch);
    this.burst += 1;

    if (hit) {
      const steady = this.aimPoint();
      const unpushed = this.aimPoint({ withoutPush: true });
      // У коллиматора мушки нет: руки и кисти вместе ведут одну точку.
      const armsOnly = pistol.sights.kind === 'dot' ? unpushed : this.aimPoint({ withoutWrist: true });
      const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
      const shot = {
        n: this.shots.length + 1,
        burst: this.burst, // какой он в очереди; у одиночного всегда 1
        x: hit.x,
        y: hit.y,
        flight: hit.time,
        pullTime: this.pullTime,
        sight: this.#sightError(pose),
        seen: this.#seen(pose),
        dot: pistol.sights.kind === 'dot',
        parts: {
          arms: minus(armsOnly, this.#aimedAt(armsOnly)),
          trigger: minus(steady, unpushed),
          wrists: minus(unpushed, armsOnly),
          spread: minus(hit, steady),
        },
        trace: this.trace.map((p) => ({ ...p, t: p.t - body.time })),
      };
      Object.assign(shot, this.plates ? this.#hitPlate(hit) : this.#hitPaper(hit));
      this.shots.push(shot);
      // Путь пули сквозь мишень и дальше: куда она придёт в зале, решает картинка.
      const far = impact(pose, pistol, ammo, FAR, launch);
      const path = [pose.point([0, -pistol.sights.heightOverBore, pistol.body.muzzleZ]), [hit.x, hit.y, -this.distance], [far.x, far.y, -FAR]];
      this.emit('shot', { shot, pose, path });
    }
    this.magazine -= 1;
    this.slide.time = 0;
    body.recoil(pistol.recoil);
  }

  #hitPaper(hit) {
    const { target, ammo } = this;
    if (!onPaper(hit.x, hit.y, target)) return { onPaper: false, value: 0, best: score(0, 0, target, 0).best, label: 'miss' };
    return { onPaper: true, ...score(hit.x, hit.y, target, ammo.diameter) };
  }

  // Пластина считается, только если упала. Время подхода — от первого выстрела до последней пластины.
  #hitPlate(hit) {
    const { plates, ammo, body } = this;
    this.run ??= { from: body.time, to: null };
    const plate = plates.at(hit.x, hit.y, ammo.diameter);
    if (plate < 0) return { onPaper: false, value: 0, best: 1, label: 'miss' };
    const fell = plates.hit(plate, hit.y, ammo.mass * hit.speed);
    if (!plates.left && this.run.to === null) {
      this.run.to = body.time;
      this.runs.push(this.run.to - this.run.from);
    }
    return { onPaper: true, plate, fell, value: fell ? 1 : 0, best: 1, label: fell ? 'down' : 'standing' };
  }

  // Куда целились: в середину мишени или в ближайшую пластину.
  #aimedAt({ x, y }) {
    if (!this.plates) return { x: 0, y: 0 };
    const far = (p) => Math.hypot(p.x - x, p.y - y);
    const standing = this.plates.items.filter((p) => !p.falling);
    return (standing.length ? standing : this.plates.items).reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  // Что видно в прицеле, м: у мушки — сдвиг вершины от центра прорези, у коллиматора — точки от
  // середины окна.
  #sightError(pose) {
    const { sights, mounts } = this.pistol;
    if (sights.kind !== 'dot') {
      const { wrist } = this.body.pose();
      return { x: wrist.x * sights.radius, y: wrist.y * sights.radius };
    }
    const [x, y, z] = pose.point([0, sights.height, mounts.dot]);
    const [dx, dy, dz] = apply(pose.turn, [0, 0, -1]);
    return { x: (dx / dz) * z - x, y: (dy / dz) * z - y };
  }

  // Каким этот сдвиг видел глаз, м в плоскости целика. Глаз — начало координат, мушка дальше целика.
  #seen(pose) {
    const { radius } = this.pistol.sights;
    const slope = (z) => {
      const [x, y, far] = pose.point([0, 0, z]);
      return { x: x / -far, y: y / -far };
    };
    const rear = slope(0), front = slope(-radius), away = this.shooter.eyeToRearSight;
    return { x: (front.x - rear.x) * away, y: (front.y - rear.y) * away };
  }

  #moveSlide() {
    const s = this.slide;
    if (s.time === null) return;
    const { slideBackTime: back, slideForwardTime: forward, slideTravel, closeDip } = this.pistol.recoil;
    const before = s.time;
    s.time += DT;
    if (s.time < back) {
      s.travel = slideTravel * Math.sin((Math.PI / 2) * (s.time / back));
      return;
    }
    if (before < back) {
      this.trigger.hammer = true; // затвор взвёл курок
      this.emit('eject', { pose: this.gun() });
    }
    if (this.magazine <= 0) {
      s.travel = slideTravel * 0.9;
      s.locked = true;
      s.time = null;
      this.emit('locked');
      return;
    }
    const k = (s.time - back) / forward;
    s.travel = slideTravel * Math.max(0, 1 - k * k);
    if (k >= 1) {
      s.travel = 0;
      s.time = null;
      this.body.wrist.vy -= closeDip;
      this.emit('closed');
      if (this.bursting) this.#ignite();
    }
  }
}
