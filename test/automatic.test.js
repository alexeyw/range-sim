// Автоматический пистолет: очередь, её конец и итог.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmj124 } from '../src/config/ammo.js';
import { pistols } from '../src/config/pistols.js';
import { levels, shooter } from '../src/config/shooter.js';
import { targets } from '../src/config/targets.js';
import { assemble } from '../src/sim/assemble.js';
import { Range } from '../src/sim/range.js';
import { lastBurst } from '../src/sim/scoring.js';

const make = (extra = {}, chosen = {}, pistol = pistols.automatic) =>
  new Range({ pistol: assemble(pistol, chosen), ammo: fmj124, target: targets.ipsc, shooter, level: levels.regular, distance: 5, pullTime: 0.6, ...extra });
// Записывает события с временем, с.
function listen(r) {
  const log = [];
  r.on((type) => log.push([type, r.body.time]));
  return (type) => log.filter(([t]) => t === type).map(([, at]) => at);
}
const until = (r, done, most = 5) => {
  for (let i = 0; i < most * 1000 && !done(); i++) r.advance(0.001);
  assert.ok(done(), 'не дождались');
};

test('держишь спуск — весь магазин уходит одной очередью, 20 выстрелов в секунду', () => {
  const r = make(), at = listen(r);
  r.press();
  until(r, () => r.slide.locked);
  r.advance(1);
  const shots = at('shot');
  assert.equal(shots.length, 17);
  assert.equal(at('break').length, 1);
  assert.equal(at('eject').length, 17);
  const rate = 16 / (shots.at(-1) - shots[0]);
  assert.ok(rate > 19 && rate < 21, `${rate.toFixed(1)} в секунду`);
  assert.deepEqual(r.shots.map((s) => s.burst), Array.from({ length: 17 }, (_, i) => i + 1));
  assert.ok(!r.bursting, 'магазин пуст');
  r.release();
  r.advance(0.5);
  r.reload();
  r.advance(4);
  r.press();
  until(r, () => r.shots.length > 17);
  assert.equal(r.shots.at(-1).burst, 1, 'новая очередь считается заново');
});

test('отпустил — очередь кончилась, самое большее ещё один выстрел', () => {
  for (const enough of [1, 2, 5]) {
    const r = make(), at = listen(r);
    r.press();
    until(r, () => r.shots.length === enough);
    r.release();
    r.advance(1);
    assert.ok(r.shots.length <= enough + 1, `${enough} → ${r.shots.length}`);
    assert.equal(at('reset').length, 1);
    assert.equal(r.magazine, 17 - r.shots.length);
  }
});

test('курок контроллера: стреляет, пока дожат, и молчит, когда отпущен до срыва', () => {
  const r = make();
  const hold = (position, seconds) => { for (let t = 0; t < seconds; t += 0.01) { r.squeeze(position); r.advance(0.01); } };
  hold(0.9, 0.3);
  assert.equal(r.shots.length, 0);
  hold(1.08, 0.3);
  const n = r.shots.length;
  assert.ok(n >= 4 && n <= 7, `${n}`);
  hold(0.9, 0.05);
  const rest = r.shots.length;
  hold(0.9, 0.3);
  assert.equal(r.shots.length, rest);
  hold(1.08, 0.3);
  assert.equal(r.shots.length, rest, 'без возврата спуска новой очереди нет');
});

test('пистолет опустили посреди очереди — он замолчал', () => {
  const r = make();
  r.press();
  until(r, () => r.shots.length === 3);
  r.turnAim(0, -0.4);
  r.advance(0.5);
  assert.ok(r.shots.length <= 4);
});

test('остальные пистолеты за одно нажатие стреляют один раз', () => {
  for (const pistol of Object.values(pistols).filter((p) => !p.auto)) {
    const r = make({}, {}, pistol);
    r.press();
    r.advance(4);
    assert.equal(r.shots.length, 1, pistol.id);
    assert.equal(r.shots[0].burst, 1);
    assert.equal(r.body.brace, 1);
  }
  assert.deepEqual(Object.values(pistols).filter((p) => p.auto).map((p) => p.id), ['automatic']);
});

test('велено одиночными — ведёт себя как полноразмерный', () => {
  const [one, plain] = [make(), make({}, {}, pistols.fullsize)];
  one.single = true;
  for (const r of [one, plain]) { r.press(); r.advance(3); }
  assert.equal(one.shots.length, 1);
  assert.equal(one.shots[0].x, plain.shots[0].x);
  assert.equal(one.shots[0].y, plain.shots[0].y);
  one.release();
  one.advance(1);
  one.single = false;
  one.press();
  until(one, () => one.shots.length > 4);
});

test('ствол задирает: на пяти метрах в картоне остаются первые выстрелы, а если тянуть вниз — больше', () => {
  const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
  const series = (pull) => Array.from({ length: 21 }, (_, seed) => {
    const r = make({ seed: seed + 1 });
    r.advance(1);
    r.press();
    let since = 0;
    until(r, () => {
      if (r.shots.length && (since += 0.001) > 0.15) r.turnAim(0, -pull * 0.001); // рука отвечает не сразу
      return r.slide.locked;
    });
    return r;
  });
  const free = series(0), held = series(0.25);
  const gone = middle(free.map((r) => lastBurst(r.shots).gone));
  assert.ok(gone >= 3 && gone <= 5, `первым ушёл ${gone}-й`);
  const hits = (list) => middle(list.map((r) => lastBurst(r.shots).hits));
  assert.ok(hits(held) >= hits(free) + 5, `${hits(free)} и ${hits(held)}`);
  const high = (from, to) => free.flatMap((r) => r.shots.slice(from, to)).reduce((sum, s, _, all) => sum + s.y / all.length, 0);
  assert.ok(high(0, 1) < high(1, 4) && high(1, 4) < high(4, 10) && high(4, 10) < high(10, 17));
});

test('магазин не сменить между выстрелом и его воспламенением', () => {
  const r = make();
  r.press();
  until(r, () => r.exitIn !== null && r.shots.length === 2);
  r.reload();
  assert.equal(r.change, null);
});

test('итог очереди', () => {
  const shots = (...list) => list.map(([burst, onPaper]) => ({ burst, onPaper }));
  assert.equal(lastBurst([]), null);
  assert.equal(lastBurst(shots([1, false])), null);
  assert.deepEqual(lastBurst(shots([1, false], [1, true], [2, true])), { n: 2, hits: 2, gone: null });
  assert.deepEqual(lastBurst(shots([1, true], [2, false], [3, true], [4, false])), { n: 4, hits: 2, gone: 2 });
  const r = make();
  r.press();
  until(r, () => r.shots.length === 3);
  r.newTarget();
  r.advance(0.2);
  assert.equal(r.shots[0].burst, 1, 'на новой мишени счёт с начала');
});
