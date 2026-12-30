import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmj124 } from '../src/config/ammo.js';
import { pistols } from '../src/config/pistols.js';
import { levels, shooter } from '../src/config/shooter.js';
import { issf25 } from '../src/config/targets.js';
import { assemble } from '../src/sim/assemble.js';
import { Range } from '../src/sim/range.js';
import { drawPicture, sightPicture } from '../src/view/picture.js';

const eye = shooter.eyeToRearSight;
const all = Object.values(pistols).flatMap((p) => p.slots.sight.map((sight) => assemble(p, { sight })));
// Выстрел, перед которым ствол уведён в кисти на такой угол, рад.
function shoot(pistol, turn) {
  const r = new Range({ pistol, ammo: fmj124, target: issf25, shooter, level: levels.regular, seed: 5 });
  r.press();
  while (!r.shots.length) {
    Object.assign(r.body.wrist, turn, { vx: 0, vy: 0 });
    r.advance(0.005);
  }
  return r.shots[0];
}

test('ровная мушка стоит в середине прорези, с обеих сторон остаётся просвет', () => {
  for (const { id, sights } of all) {
    if (sights.kind === 'dot') continue;
    const { notch, front } = sightPicture({ seen: { x: 0, y: 0 } }, sights, eye);
    assert.equal(front.x, 0);
    assert.ok(notch.w - front.w > 0.3, `${id} ${sights.kind}: просвет ${notch.w - front.w} мм`);
  }
});

test('на картинке мушка уходит туда же, куда ушла при выстреле', () => {
  for (const pistol of all) {
    for (const [x, y] of [[0.006, 0.006], [-0.006, -0.006]]) {
      const shot = shoot(pistol, { x, y });
      const p = sightPicture(shot, pistol.sights, eye);
      const at = p.front ?? p.dot;
      const name = `${pistol.id} ${pistol.sights.kind}`;
      assert.equal(Math.sign(at.x), Math.sign(x), name);
      if (p.dot) continue;
      assert.equal(Math.sign(at.y), Math.sign(y), name);
      // Мушка дальше целика, и вместе с ней сдвинулся сам целик: глаз видит сдвиг меньшим, чем он есть.
      const share = at.x / (shot.sight.x * 1000);
      assert.ok(share > 0.55 && share < 0.8, `${name}: видна доля ${share}`);
    }
  }
});

test('точка, ушедшая за край окна, не рисуется', () => {
  const { sights } = all.find((p) => p.sights.kind === 'dot');
  const at = (x) => sightPicture({ dot: true, sight: { x, y: 0 } }, sights, eye).dot;
  assert.deepEqual(at(0.004), { x: 4, y: 0 });
  assert.equal(at(0.012), null);
});

test('картинка рисуется для каждого пистолета и прицела', () => {
  for (const { id, sights } of all) {
    const shot = { dot: sights.kind === 'dot', seen: { x: 0.0002, y: -0.0001 }, sight: { x: 0.0003, y: -0.0002 } };
    for (const close of [true, false]) {
      const svg = drawPicture(shot, sights, eye, { close, title: 'x' });
      assert.match(svg, /^<svg .*<\/svg>$/s);
      assert.doesNotMatch(svg, /NaN|undefined/, `${id} ${sights.kind}`);
    }
  }
});
