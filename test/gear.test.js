import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmj124 } from '../src/config/ammo.js';
import { gear } from '../src/config/gear.js';
import { pistols } from '../src/config/pistols.js';
import { levels, shooter } from '../src/config/shooter.js';
import { targets } from '../src/config/targets.js';
import { assemble, fitting } from '../src/sim/assemble.js';
import { impact, zeroAngle } from '../src/sim/ballistics.js';
import { Plates } from '../src/sim/plates.js';
import { gunPose } from '../src/sim/pose.js';
import { Range } from '../src/sim/range.js';
import { distanceTo, onPaper, score, summary } from '../src/sim/scoring.js';

const near = (a, b, eps, text = '') => assert.ok(Math.abs(a - b) <= eps, `${text} ${a} ≠ ${b} ± ${eps}`);
const { fullsize, shortslide, longslide, hammerfired } = pistols;
const { issf25, training, ipsc, plates } = targets;
const calm = structuredClone(shooter);
for (const n of [calm.arms.drift, calm.arms.sway, calm.wrists.wander, calm.wrists.tremor]) n.x = n.y = 0;
calm.breath.amplitude = 0;
const make = (pistol, chosen, extra = {}) =>
  new Range({ pistol: assemble(pistol, chosen), ammo: fmj124, target: issf25, shooter: calm, level: levels.regular, ...extra });
const fire = (r) => {
  const n = r.shots.length;
  r.press();
  for (let i = 0; r.shots.length === n && i < 4000; i++) r.advance(0.001);
  r.release();
  r.advance(0.7);
  return r.shots.at(-1);
};

test('полноразмерный без обвеса остаётся ровно таким, каким его проверил стрелок', () => {
  const g = assemble(fullsize);
  for (const [key, value] of Object.entries(fullsize.recoil)) near(g.recoil[key], value, 1e-12, key);
  assert.equal(g.load, 1);
  assert.equal(g.rise, 1);
  assert.equal(g.trigger, fullsize.trigger);
});

test('масса узлов сходится с паспортом', () => {
  for (const p of Object.values(pistols)) near(assemble(p).body.massLoaded, p.body.massLoaded, 0.002, p.id);
});

test('подброс: короткий прыгает сильнее, длинный и с обвесом — слабее', () => {
  const rise = (p, chosen) => assemble(p, chosen).rise;
  assert.ok(rise(shortslide) > 1 && rise(longslide) < 1);
  assert.ok(rise(fullsize, { light: 'light' }) < 0.95);
  const comp = rise(fullsize, { muzzle: 'compensator' });
  assert.ok(comp > 0.55 && comp < 0.8, `компенсатор ${comp}`);
  // И в самом деле ниже подскакивает.
  const top = (chosen) => {
    const r = make(fullsize, chosen);
    r.press();
    while (!r.shots.length) r.advance(0.001);
    let most = 0;
    for (let i = 0; i < 400; i++) { r.advance(0.001); const p = r.body.pose(); most = Math.max(most, p.arm.y + p.wrist.y); }
    return most;
  };
  near(top({ muzzle: 'compensator' }) / top({}), comp, 0.12);
});

test('чего на пистолете не бывает, того не поставить', () => {
  assert.deepEqual(fitting(hammerfired, { sight: 'dot', light: 'light', trigger: 'sport' }), { sight: 'stock', muzzle: 'none', light: 'none', trigger: 'sport' });
  for (const p of Object.values(pistols)) for (const [slot, options] of Object.entries(p.slots)) for (const o of options) assert.ok(gear[slot][o], `${p.id} ${slot} ${o}`);
});

test('каждый прицел сведён: на своей дальности пуля приходит в точку прицеливания', () => {
  const still = { arm: { x: 0, y: 0 }, wrist: { x: 0, y: 0 } };
  for (const p of Object.values(pistols)) {
    for (const sight of p.slots.sight) {
      const g = assemble(p, { sight });
      const boreAngle = zeroAngle(g, fmj124, shooter.eyeToRearSight);
      const hit = (d) => impact(gunPose(still, g, shooter.eyeToRearSight), g, fmj124, d, { boreAngle });
      near(hit(g.sights.zeroDistance).y, 0, 1e-4, `${p.id} ${sight}`);
      near(hit(7).y, 0, 0.016, `${p.id} ${sight} на 7 м`);
    }
  }
});

test('коллиматор: точка показывает, куда уйдёт пуля, где бы она ни стояла в окне', () => {
  const g = assemble(fullsize, { sight: 'dot' });
  const boreAngle = zeroAngle(g, fmj124, shooter.eyeToRearSight);
  const pose = gunPose({ arm: { x: 0.01, y: -0.004 }, wrist: { x: -0.008, y: 0.006 } }, g, shooter.eyeToRearSight);
  const hit = impact(pose, g, fmj124, 15, { boreAngle });
  // Направление точки из глаза — это направление ствола по прицелу.
  near(hit.x, 15 * Math.tan(0.002), 0.008);
  near(hit.y, 15 * Math.tan(0.002), 0.008);
  const r = make(fullsize, { sight: 'dot' });
  r.body.arm.x = r.body.aim.x = 0.004;
  const shot = fire(r);
  assert.equal(shot.parts.wrists.x, 0, 'мушки нет, разбирать нечего');
  assert.ok(Math.abs(shot.sight.x) < 0.011);
});

test('заклейка на коллиматоре меняет только то, что видно', () => {
  const [open, taped] = ['dot', 'covered'].map((sight) => assemble(fullsize, { sight }));
  assert.equal(taped.sights.covered, true);
  assert.ok(!open.sights.covered);
  const { covered, ...sights } = taped.sights;
  assert.deepEqual({ ...taped, sights, fitted: open.fitted }, open);
});

test('самовзвод: первый выстрел тяжёлый и длинный, дальше курок взводит затвор', () => {
  const r = make(hammerfired, {}, { pullTime: 0.9 });
  const force = [], rest = [];
  r.on((type) => { if (type === 'break') force.push(peak); });
  let peak = 0;
  for (let n = 0; n < 2; n++) {
    rest.push(r.trigger.travel || r.trigger.travelAt(0));
    peak = 0;
    r.press();
    while (r.shots.length === n) { peak = Math.max(peak, r.trigger.force); r.advance(0.001); }
    r.release();
    r.advance(0.7);
  }
  near(force[0], 53, 1.5);
  near(force[1], 21, 1);
  assert.equal(rest[0], 0);
  near(rest[1], 0.0062, 1e-9, 'со взведённым курком крючок стоит дальше');
  r.newTarget();
  assert.ok(!r.trigger.hammer, 'новую серию начинают со спущенного курка');
  assert.ok(make(fullsize).trigger.hammer);
});

test('самовзвод уводит ствол сильнее', () => {
  const push = (hammer) => {
    const r = make(hammerfired, {}, { pullTime: 0.35 });
    r.trigger.hammer = hammer;
    const { x, y } = fire(r).parts.trigger;
    return Math.hypot(x, y);
  };
  assert.ok(push(false) > 1.6 * push(true), `${push(false)} и ${push(true)}`);
});

test('зоны IPSC: линия засчитывает большее число, угол листа — мимо', () => {
  const at = (x, y) => score(x / 100, (20 - y) / 100, ipsc, 0.009).label;
  assert.equal(at(0, 19), 'A');
  assert.equal(at(7.9, 23), 'A', 'край пробоины коснулся линии');
  assert.equal(at(8.1, 23), 'C');
  assert.equal(at(0, 1), 'C');
  assert.equal(at(0, 40), 'C');
  assert.equal(at(18, 30), 'D');
  assert.equal(at(0, 50), 'D');
  assert.ok(onPaper(0.22, -0.1, ipsc) && !onPaper(0.21, 0.19, ipsc));
  near(distanceTo([[0, 0], [1, 0], [1, 1], [0, 1]], 2, 0.5), 1, 1e-12);
  assert.equal(distanceTo([[0, 0], [1, 0], [1, 1], [0, 1]], 0.5, 0.5), 0);
});

test('тренировочный круг: лист A2, десять ровных колец, центр ниже середины листа', () => {
  const s = (mm) => score(mm / 1000, 0, training, 0.009).label;
  assert.equal(s(0), '10');
  assert.equal(s(22.7), '10');
  assert.equal(s(22.9), '9');
  assert.equal(s(186.9), '1');
  assert.equal(s(187.2), '0');
  assert.ok(onPaper(0, 0.33, training) && !onPaper(0, -0.26, training));
});

test('сводка считает и набранное, и возможное', () => {
  const s = summary([{ x: 0, y: 0, value: 5, best: 5, onPaper: true }, { x: 0, y: 0, value: 3, best: 5, onPaper: true }]);
  assert.deepEqual([s.total, s.possible], [8, 10]);
});

test('пластина: в середину падает, у петли только качается, упавшие все — ряд встаёт', () => {
  const row = new Plates(plates);
  const momentum = fmj124.mass * 350;
  near(row.mass, 2.47, 0.02);
  const { x, y } = row.items[0];
  assert.equal(row.at(x + 0.104, y, 0.009), 0);
  assert.equal(row.at(x + 0.12, y, 0.009), -1);
  assert.ok(!row.hit(0, y - 0.085, momentum), 'у самой петли');
  for (let i = 0; i < 2000; i++) row.step(0.001);
  assert.equal(row.items[0].tilt, 0, 'качнулась и встала');
  assert.ok(row.hit(0, y, momentum));
  let fall = 0;
  while (!row.items[0].down) { row.step(0.001); fall += 0.001; }
  assert.ok(fall > 0.1 && fall < 0.5, `падала ${fall.toFixed(2)} с`);
  assert.equal(row.at(x, y, 0.009), -1, 'в лежащую не попасть');
  for (let i = 1; i < 6; i++) row.hit(i, y, momentum);
  const events = [];
  for (let i = 0; i < 4000; i++) events.push(...row.step(0.001));
  assert.equal(events.at(-1), 'raised');
  assert.equal(row.left, 6);
});

test('подход к пластинам: время от первого выстрела до последней упавшей', () => {
  const r = make(fullsize, {}, { target: plates, distance: 5, pullTime: 0.9 });
  assert.equal(r.distance, 7, 'ближе семи метров железо не ставят');
  for (const plate of plates.plates) {
    // Наводим точно: рука уже там.
    Object.assign(r.body.aim, { x: Math.atan(plate.x / 7), y: Math.atan(plate.y / 7) });
    r.advance(1);
    const shot = fire(r);
    assert.ok(shot.fell, `пластина ${shot.plate}: ${shot.x.toFixed(3)} ${shot.y.toFixed(3)}`);
  }
  assert.equal(r.runs.length, 1);
  near(r.runs[0], 5 * 2.6, 0.3); // секунда на перевод, 0,9 на спуск, 0,7 на возврат
  assert.equal(r.summary.total, 6);
  r.advance(4);
  assert.equal(r.plates.left, 6);
  assert.equal(r.run, null);
  r.newTarget({ target: issf25 });
  assert.equal(r.distance, 5, 'к бумаге возвращается выбранная дистанция');
});
