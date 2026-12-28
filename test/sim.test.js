import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmj124 } from '../src/config/ammo.js';
import { fullsize } from '../src/config/fullsize.js';
import { levels, shooter } from '../src/config/shooter.js';
import { issf25 } from '../src/config/targets.js';
import { fly, impact, zeroAngle } from '../src/sim/ballistics.js';
import { explain, direction } from '../src/sim/analysis.js';
import { apply, gunPose, rotation } from '../src/sim/pose.js';
import { bandNoise, makeRandom } from '../src/sim/random.js';
import { Range } from '../src/sim/range.js';
import { score, summary } from '../src/sim/scoring.js';

const near = (a, b, eps, text = '') => assert.ok(Math.abs(a - b) <= eps, `${text} ${a} ≠ ${b} ± ${eps}`);
const eye = shooter.eyeToRearSight;
const boreAngle = zeroAngle(fullsize, fmj124, eye);
const still = { arm: { x: 0, y: 0 }, wrist: { x: 0, y: 0 } };
const hitAt = (pose, distance) => impact(gunPose(pose, fullsize, eye), fullsize, fmj124, distance, { boreAngle });
const make = (extra = {}) =>
  new Range({ pistol: fullsize, ammo: fmj124, target: issf25, shooter, level: levels.regular, ...extra });
const calm = structuredClone(shooter);
for (const n of [calm.arms.drift, calm.arms.sway, calm.wrists.wander, calm.wrists.tremor]) n.x = n.y = 0;
calm.breath.amplitude = 0;

test('поворот: рысканье вправо и тангаж вверх', () => {
  const [x, , z] = apply(rotation(0.1, 0), [0, 0, -1]);
  assert.ok(x > 0 && z < 0);
  assert.ok(apply(rotation(0, 0.1), [0, 0, -1])[1] > 0);
});

test('на дальности сведения пуля приходит в точку прицеливания', () => {
  near(hitAt(still, 25).y, 0, 1e-4);
  near(hitAt(still, 25).x, 0, 1e-9);
  near(hitAt(still, 10).y, 0, 0.006, 'на 10 м почти без поправки');
});

test('без воздуха падение совпадает с формулой gt²/2', () => {
  const vacuum = { ...fmj124, dragCoefficient: 0 };
  const hit = fly([0, 0, 0], [0, 0, -1], 360, vacuum, 25);
  near(hit.time, 25 / 360, 1e-9);
  near(hit.y, (-9.81 * (25 / 360) ** 2) / 2, 1e-9);
});

test('мушка сбита на 1 мм: около 15 см на 25 м и 6 см на 10 м', () => {
  const angle = 0.001 / fullsize.sights.radius;
  const off = { arm: { x: 0, y: 0 }, wrist: { x: angle, y: 0 } };
  // Ствол поворачивается вокруг запястья, а оно вынесено вперёд от глаза.
  const pivot = eye - fullsize.body.wrist[2];
  for (const distance of [25, 10]) near(hitAt(off, distance).x, Math.tan(angle) * (distance - pivot), 1e-4);
});

test('ровный прицел остаётся ровным при любом повороте рук', () => {
  // Глаз, целик и мушка лежат на одной прямой.
  const pose = gunPose({ arm: { x: 0.12, y: -0.07 }, wrist: { x: 0, y: 0 } }, fullsize, eye);
  const rear = pose.point([0, 0, 0]);
  const front = pose.point([0, 0, -fullsize.sights.radius]);
  near(front[0] / front[2], rear[0] / rear[2], 1e-12);
  near(front[1] / front[2], rear[1] / rear[2], 1e-12);
});

test('очки: край пробоины на линии засчитывает большее число', () => {
  const s = (mm) => score(mm / 1000, 0, issf25, 0.009);
  assert.deepEqual(s(0), { value: 10, best: 10, label: '10×' });
  assert.equal(s(17).label, '10×');
  assert.equal(s(17.1).label, '10');
  assert.equal(s(29.5).value, 10);
  assert.equal(s(29.6).value, 9);
  assert.equal(s(54.5).value, 9);
  assert.equal(s(104.6).value, 6);
  assert.equal(s(254.5).value, 1);
  assert.equal(s(254.6).value, 0);
});

test('сводка: поперечник и средняя точка', () => {
  const shots = [{ x: 0, y: 0, value: 10, onPaper: true }, { x: 0.03, y: 0.04, value: 9, onPaper: true }, { x: 1, y: 0, value: 0, onPaper: false }];
  const s = summary(shots);
  near(s.spread, 0.05, 1e-12);
  near(s.center.x, 0.015, 1e-12);
  assert.equal(s.total, 19);
  assert.equal(s.hits, 2);
});

test('дрожание: среднеквадратичное значение 1', () => {
  const f = bandNoise(makeRandom(3), [1, 4]);
  let sum = 0;
  const n = 200000;
  for (let i = 0; i < n; i++) sum += f(i * 0.001) ** 2;
  near(Math.sqrt(sum / n), 1, 0.05);
});

test('спуск: срыв через выбранное время и на паспортном усилии', () => {
  const r = make({ shooter: calm, pullTime: 0.9 });
  const seen = [];
  let peak = 0;
  r.on((type) => seen.push([type, r.body.time]));
  r.press();
  for (let i = 0; i < 890; i++) {
    r.advance(0.001);
    peak = Math.max(peak, r.trigger.force);
  }
  assert.ok(!seen.some(([type]) => type === 'break'), 'раньше времени');
  r.advance(0.03);
  assert.ok(seen.some(([type]) => type === 'wall'));
  near(seen.find(([type]) => type === 'break')[1], 0.9, 0.003);
  near(peak, 26, 0.5);
  near(seen.find(([type]) => type === 'shot')[1] - 0.9, 0.0047, 0.0015);
});

test('палец отпустили до срыва: выстрела нет', () => {
  const r = make();
  r.press();
  r.advance(0.8);
  r.release();
  r.advance(2);
  assert.equal(r.shots.length, 0);
  assert.equal(r.trigger.effort, 0);
});

test('без возврата спуска второго выстрела нет, после возврата путь короче', () => {
  const r = make({ pullTime: 0.6 });
  r.press();
  r.advance(3);
  assert.equal(r.shots.length, 1, 'удержание не стреляет очередью');
  let reset = false;
  r.on((type) => (reset ||= type === 'reset'));
  r.release();
  while (!reset) r.advance(0.001);
  const from = r.body.time;
  r.press();
  while (r.shots.length < 2) r.advance(0.001);
  assert.ok(r.body.time - from < 0.45, 'от точки возврата быстрее, чем с нуля');
});

test('магазин: 17 выстрелов, затвор на задержке, перезарядка внизу', () => {
  const r = make({ pullTime: 0.12, shooter: calm });
  for (let i = 0; i < 20; i++) {
    r.press();
    r.advance(0.4);
    r.release();
    r.advance(0.5);
  }
  assert.equal(r.shots.length, 17);
  assert.ok(r.slide.locked);
  r.press();
  r.release();
  assert.equal(r.magazine, 0, 'наверху не перезаряжается');
  r.turnAim(0, -0.3);
  const seen = [];
  r.on((type) => seen.push([type, r.change?.time]));
  r.press();
  assert.ok(!r.pressed, 'внизу палец вне спуска');
  assert.ok(r.slide.locked && r.magazine === 0, 'магазин меняется не мгновенно');
  r.advance(1);
  r.turnAim(0, 0.3);
  r.press();
  r.advance(1);
  assert.ok(!r.pressed && r.shots.length === 17, 'пока руки заняты, выстрела нет');
  assert.ok(r.magazine === 17 && r.slide.locked, 'магазин уже новый, затвор ещё сзади');
  r.advance(1);
  assert.equal(r.change, null);
  assert.ok(!r.slide.locked && r.slide.travel === 0 && r.trigger.cocked);
  const { out, in: seated, slide } = fullsize.reload;
  const at = Object.fromEntries(seen);
  near(at.magazineOut, out, 0.002);
  near(at.magazineIn, seated, 0.002);
  near(at.slideForward, slide, 0.002);
  near(at.closed, slide + 0.035, 0.012, 'затвор закрылся');
  assert.ok(!seen.some(([type]) => type === 'eject'), 'снятый с задержки затвор ничего не выбрасывает');
  r.press();
  r.advance(0.4);
  assert.equal(r.shots.length, 18, 'после смены магазина снова стреляет');
});

test('смена неполного магазина: затвор не трогают, полный не меняют', () => {
  const r = make({ pullTime: 0.12, shooter: calm });
  const seen = [];
  r.on((type) => seen.push(type));
  r.reload();
  assert.equal(r.change, null, 'полный магазин не меняют');
  r.press();
  r.advance(0.4);
  r.release();
  r.advance(0.5);
  r.reload();
  r.advance(1);
  assert.equal(r.magazine, 1, 'патрон остался в стволе');
  r.advance(1.5);
  assert.equal(r.change, null);
  assert.equal(r.magazine, 17);
  assert.ok(!seen.includes('slideForward'));
});

test('курок контроллера: выстрел даёт положение, а не время', () => {
  const r = make({ shooter: calm });
  const wall = fullsize.trigger.wallShare;
  const hold = (position, seconds) => {
    for (let t = 0; t < seconds; t += 0.016) { r.squeeze(position); r.advance(0.016); }
  };
  hold(0, 0.1);
  assert.equal(r.finger, null, 'нетронутый курок не мешает мыши');
  hold(wall + 0.3, 2);
  assert.equal(r.shots.length, 0, 'можно сколько угодно стоять на стенке');
  assert.equal(r.trigger.stage(r.pressed), 'wall');
  near(r.trigger.effort, wall + 0.3, 0.001);
  hold(1.05, 0.2);
  assert.equal(r.shots.length, 1);
  hold(0.5, 0.5);
  hold(1.05, 0.5);
  assert.equal(r.shots.length, 1, 'не отпустил до возврата — выстрела нет');
  hold(0.3, 0.2);
  assert.ok(r.trigger.cocked, 'возврат');
  assert.equal(r.trigger.stage(r.pressed), 'ready');
  hold(1.05, 0.2);
  assert.equal(r.shots.length, 2, 'от точки возврата стреляет снова');
  hold(0, 0.3);
  assert.equal(r.trigger.effort < 0.001, true);
  r.press();
  r.advance(1.2);
  assert.equal(r.shots.length, 3, 'мышь после контроллера работает по-старому');
});

test('рывок курка уводит ствол сильнее, чем плавное нажатие', () => {
  const push = (seconds) => {
    const r = make({ shooter: calm });
    for (let t = 0; !r.shots.length; t += 0.004) { r.squeeze(Math.min(1.05, t / seconds)); r.advance(0.004); }
    const { x, y } = r.shots[0].parts.trigger;
    return Math.hypot(x, y);
  };
  assert.ok(push(0.1) > 2 * push(1.5), `${push(0.1)} и ${push(1.5)}`);
});

test('опущенный пистолет: курок контроллера вне спуска', () => {
  const r = make();
  r.turnAim(0, -0.3);
  for (let i = 0; i < 30; i++) { r.squeeze(1); r.advance(0.016); }
  assert.equal(r.shots.length, 0);
  assert.ok(!r.pressed && r.trigger.effort === 0);
});

test('отдача: подброс 5–10°, через полсекунды пистолет почти на месте', () => {
  const r = make({ shooter: calm, pullTime: 0.6 });
  r.press();
  while (!r.shots.length) r.advance(0.001);
  let top = 0;
  for (let i = 0; i < 500; i++) {
    r.advance(0.001);
    const p = r.body.pose();
    top = Math.max(top, p.arm.y + p.wrist.y);
  }
  const deg = (top * 180) / Math.PI;
  assert.ok(deg > 5 && deg < 10, `подброс ${deg.toFixed(1)}°`);
  near(r.body.pose().wrist.y, 0, 0.003);
});

test('быстрое движение мыши сбивает мушку в сторону, обратную движению', () => {
  const r = make({ shooter: calm });
  r.turnAim(0.05, 0);
  let least = 0;
  for (let i = 0; i < 100; i++) {
    r.advance(0.001);
    least = Math.min(least, r.body.pose().wrist.x);
  }
  assert.ok(least < -0.0009, `мушка отстала: ${least}`);
  r.advance(1);
  near(r.body.pose().wrist.x, 0, 1e-4, 'и вернулась');
});

test('слагаемые ошибки в сумме дают попадание', () => {
  const r = make({ pullTime: 0.2, seed: 9 });
  r.press();
  r.advance(0.5);
  const s = r.shots[0];
  const sum = (axis) => Object.values(s.parts).reduce((a, p) => a + p[axis], 0);
  near(sum('x'), s.x, 1e-9);
  near(sum('y'), s.y, 1e-9);
});

test('разбор называет самое большое слагаемое, а десятку не ругает', () => {
  const zero = { x: 0, y: 0 };
  const parts = { arms: { x: 0.01, y: 0 }, trigger: { x: -0.04, y: -0.05 }, wrists: zero, spread: zero };
  const { cause, size, to } = explain({ value: 8, best: 10, parts });
  assert.deepEqual([cause, Math.round(size * 1000), to], ['trigger', 64, 'left down']);
  assert.equal(explain({ value: 10, best: 10, parts }).cause, null);
});

test('куда ушла пуля', () => {
  assert.equal(direction(-1, -1), 'left down');
  assert.equal(direction(1, 0.1), 'right');
  assert.equal(direction(0, 1), 'up');
});

test('одно зерно — одна и та же серия', () => {
  const run = () => {
    const r = make({ seed: 42, pullTime: 0.35 });
    for (let i = 0; i < 5; i++) {
      r.press();
      r.advance(0.6);
      r.release();
      r.advance(0.7);
    }
    return r.shots.map((s) => [s.x, s.y]);
  };
  assert.deepEqual(run(), run());
});

test('дрожание: скорость точки прицеливания как у живых стрелков', () => {
  // Средняя скорость за последнюю секунду на 10 м, дыхание задержано, мышь неподвижна.
  const speed = (level) => {
    let path = 0;
    let time = 0;
    for (let seed = 0; seed < 25; seed++) {
      const r = make({ level, seed });
      r.wantHold = true;
      r.advance(1);
      let last = r.aimPoint();
      for (let i = 0; i < 100; i++) {
        r.advance(0.01);
        const p = r.aimPoint();
        path += Math.hypot(p.x - last.x, p.y - last.y);
        time += 0.01;
        last = p;
      }
    }
    return (path / time) * 1000;
  };
  const [novice, regular, expert] = [levels.novice, levels.regular, levels.expert].map(speed);
  assert.ok(regular > 65 && regular < 110, `любитель ${regular.toFixed(0)} мм/с`);
  assert.ok(novice < 220 && novice > regular, `новичок ${novice.toFixed(0)} мм/с`);
  assert.ok(expert < 80, `спортсмен ${expert.toFixed(0)} мм/с`);
});

test('мушка в прорези почти стоит, пока спуск не тронут', () => {
  // Просвет по бокам мушки, приведённый к мушке: около 0,4 мм.
  let worst = 0;
  for (let seed = 0; seed < 25; seed++) {
    const r = make({ seed });
    r.advance(3);
    worst = Math.max(worst, Math.abs(r.body.pose().wrist.x) * fullsize.sights.radius * 1000);
  }
  assert.ok(worst < 0.25, `мушка сбита на ${worst.toFixed(2)} мм`);
});

test('состояния пальца идут по порядку', () => {
  const r = make({ pullTime: 0.6 });
  const seen = [];
  const note = () => {
    const stage = r.trigger.stage(r.pressed);
    if (seen.at(-1) !== stage) seen.push(stage);
  };
  note();
  r.press();
  for (let i = 0; i < 900; i++) { r.advance(0.001); note(); }
  r.release();
  for (let i = 0; i < 500; i++) { r.advance(0.001); note(); }
  assert.deepEqual(seen, ['free', 'slack', 'wall', 'broken', 'back', 'ready', 'free']);
});

test('пуля летит за мишень: путь проходит через пробоину и продолжается', () => {
  const r = make({ shooter: calm, seed: 4, distance: 10 });
  let seen;
  r.on((type, data) => { if (type === 'shot') seen = data; });
  r.press();
  r.advance(2);
  const [muzzle, hit, far] = seen.path;
  near(hit[0], seen.shot.x, 1e-12);
  near(hit[1], seen.shot.y, 1e-12);
  assert.ok(muzzle[2] > -1 && hit[2] === -10 && far[2] < -28, 'путь кончается за дальней стеной');
  // Продолжение почти прямое: до 30 м пуля проседает на считаные сантиметры.
  near(far[0], muzzle[0] + ((hit[0] - muzzle[0]) * (far[2] - muzzle[2])) / (hit[2] - muzzle[2]), 0.001);
  const straight = muzzle[1] + ((hit[1] - muzzle[1]) * (far[2] - muzzle[2])) / (hit[2] - muzzle[2]);
  assert.ok(far[1] < straight && far[1] > straight - 0.06);
});
