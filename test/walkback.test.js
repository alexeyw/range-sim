// Упражнение с отходом: пять серий по пять, мишень сама отъезжает, в итоге видно, где кончается зона A.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmj124 } from '../src/config/ammo.js';
import { pistols } from '../src/config/pistols.js';
import { levels, shooter } from '../src/config/shooter.js';
import { targets } from '../src/config/targets.js';
import { assemble } from '../src/sim/assemble.js';
import { Range } from '../src/sim/range.js';
import { conclude, DISTANCES, inside, SERIES, WalkBack } from '../src/sim/walkback.js';

const bare = { sight: 'stock', muzzle: 'none', light: 'none', trigger: 'stock' };
function make({ pistol = 'fullsize', level = 'regular', seed = 5, look = () => 'front' } = {}) {
  const range = new Range({ pistol: assemble(pistols[pistol], bare), ammo: fmj124, target: targets.issf25, shooter, level: levels[level], distance: 10, seed });
  return { range, walk: new WalkBack(range, targets.ipsc, look) };
}
// Стрелок держит середину и жмёт, когда можно; пустой магазин меняет.
function shoot(range, walk, until = () => false) {
  for (let t = 0; t < 400; t += 0.02) {
    Object.assign(range.body.aim, { x: 0, y: 0 });
    if (range.slide.locked) range.reload();
    if (range.trigger.cocked && range.trigger.effort < 0.05 && !range.away) range.press();
    if (!range.trigger.cocked) range.release();
    range.advance(0.02);
    const run = walk.update(0.02);
    if (run || until()) return run;
  }
  throw new Error('упражнение не кончилось');
}

test('пять дистанций по пять выстрелов, и на каждой свой картон', () => {
  for (const pistol of ['fullsize', 'hammerfired']) {
    const { range, walk } = make({ pistol });
    walk.start();
    const run = shoot(range, walk);
    assert.deepEqual(run.stages.map((s) => s.distance), DISTANCES);
    for (const stage of run.stages) {
      assert.equal(stage.shots.length, SERIES);
      assert.equal(stage.summary.count, SERIES);
      assert.deepEqual(stage.shots.map((s) => s.n), [1, 2, 3, 4, 5], 'лишних выстрелов по дороге нет');
      assert.equal(stage.target.id, 'ipsc');
    }
    assert.equal(run.way, 'front');
    assert.equal(walk.on, false);
  }
});

test('в ярдах мишень встаёт на ярды, а не на метры', () => {
  const { range, walk } = make();
  walk.start(0.9144);
  const run = shoot(range, walk);
  assert.deepEqual(run.distances.map((d) => +(d / 0.9144).toFixed(6)), DISTANCES);
  assert.deepEqual(run.stages.map((s) => s.distance), run.distances);
});

test('мишень едет, а не прыгает, и в едущую не выстрелить', () => {
  const { range, walk } = make();
  walk.start();
  assert.equal(range.distance, 5);
  shoot(range, walk, () => range.riding);
  assert.equal(range.goal, 7);
  assert.ok(range.distance < 5.2, `${range.distance}`);
  range.press();
  assert.equal(range.pressed, false);
  range.advance(0.2);
  assert.ok(range.distance > 5.5 && range.distance < 7, `${range.distance}`);
  range.advance(0.5);
  assert.equal(range.distance, 7);
  assert.equal(range.riding, false);
  assert.equal(range.shots.length, 0);
});

test('курок контроллера, зажатый с прошлой серии, сам не стреляет', () => {
  const { range } = make();
  const hold = (position, seconds) => { for (let t = 0; t < seconds; t += 0.016) { range.squeeze(position); range.advance(0.016); } };
  hold(1.05, 0.5);
  assert.equal(range.shots.length, 1);
  range.newTarget({ distance: 15, ride: true });
  hold(1.05, 3);
  assert.equal(range.riding, false);
  assert.equal(range.shots.length, 0, 'сначала отпусти');
  hold(0, 0.4);
  hold(1.05, 0.5);
  assert.equal(range.shots.length, 1);
});

test('лишний выстрел в серию не идёт', () => {
  const { range, walk } = make();
  walk.start();
  shoot(range, walk, () => range.shots.length === SERIES);
  const { shots } = walk;
  range.release();
  range.advance(0.5);
  range.press();
  while (range.shots.length === SERIES) range.advance(0.01);
  assert.equal(shots.length, SERIES);
  assert.equal(walk.stages.length, 0, 'мишень ещё стоит');
});

test('закончить раньше: в итоге только полные серии', () => {
  const { range, walk } = make();
  walk.start();
  assert.equal(walk.stop(), null);
  walk.start();
  shoot(range, walk, () => walk.stages.length === 2 && walk.shots.length === 3);
  const run = walk.stop();
  assert.deepEqual(run.stages.map((s) => s.distance), [5, 7]);
  assert.equal(walk.update(10), null, 'дальше не идёт');
});

test('взгляд меняли по ходу — проход смешанный', () => {
  let look = 'front';
  const { range, walk } = make({ look: () => look });
  walk.start();
  shoot(range, walk, () => walk.stages.length === 1);
  look = 'target';
  assert.equal(shoot(range, walk).way, 'mixed');
});

test('вывод: докуда всё в зоне A, где ушли первые и почему', () => {
  const good = { value: 5, best: 5 };
  const off = (cause) => ({ value: 3, best: 5, parts: { arms: { x: 0, y: 0 }, trigger: { x: 0, y: 0 }, wrists: { x: 0, y: 0 }, spread: { x: 0, y: 0 }, [cause]: { x: 0.1, y: 0 } } });
  const stage = (distance, ...bad) => ({ distance, shots: [...bad.map(off), ...Array(SERIES - bad.length).fill(good)] });
  assert.deepEqual(conclude({ stages: [stage(5), stage(7)] }), { reach: 7, first: null, missed: 0, cause: null, times: 0 });
  assert.deepEqual(conclude({ stages: [stage(5), stage(7), stage(10, 'wrists'), stage(15), stage(25, 'arms', 'wrists')] }), { reach: 7, first: 10, missed: 3, cause: 'wrists', times: 2 });
  assert.equal(conclude({ stages: [stage(5, 'trigger')] }).reach, null);
});

test('упражнение различает дистанции: вблизи почти всё в зоне A, вдали нет', () => {
  const share = DISTANCES.map(() => 0);
  const RUNS = 12;
  for (let seed = 1; seed <= RUNS; seed++) {
    const { range, walk } = make({ seed });
    walk.start();
    shoot(range, walk).stages.forEach((stage, i) => { share[i] += inside(stage) / (SERIES * RUNS); });
  }
  if (process.env.SHOW) console.log(share.map((s, i) => `${DISTANCES[i]} м: ${(100 * s).toFixed(0)} %`).join(', '));
  assert.ok(share[0] > 0.95, `на 5 м ${share[0]}`);
  assert.ok(share.at(-1) < share[0] - 0.2, `на 25 м ${share.at(-1)}`);
});
