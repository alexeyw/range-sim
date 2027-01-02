// Два глаза: доли образов и сторона, с которой стоит верный.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shooter } from '../src/config/shooter.js';
import { ALIKE, shares, trueSide } from '../src/view/twoeyes.js';

const { through, second } = shooter.eyes;
const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} вместо ${b}`);

test('слабый второй образ просто просвечивает, везде одинаково', () => {
  for (const ghost of [0, 0.05, second, through]) for (const part of Object.values(shares(ghost, through))) close(part, ghost, `сила ${ghost}`);
});

test('свой пистолет не бледнеет, каким бы сильным ни был второй', () => {
  for (let ghost = 0; ghost <= 1.001; ghost += 0.05) assert.ok(1 - shares(Math.min(1, ghost), through).mine >= 1 - through - 1e-9, `сила ${ghost}`);
});

test('чем сильнее второй образ, тем он плотнее, но первый не обгоняет', () => {
  let before = shares(0, through);
  for (let n = 1; n <= 20; n++) {
    const now = shares(n / 20, through);
    assert.ok(now.his > before.his && now.same > before.same, `сила ${n / 20}`);
    assert.ok(now.his <= 1 - now.mine + 1e-9 && now.same <= 0.5 + 1e-9, `сила ${n / 20}`);
    before = now;
  }
});

test('на всей силе образы равны', () => {
  const { mine, same, his } = shares(1, through);
  close(his, 1 - mine, 'пистолеты');
  close(same, 0.5, 'даль');
});

// Закрой левый глаз, глядя вдаль поверх поднятого пальца: пропадёт правый из двух пальцев.
test('верный образ ближнего — со стороны другого глаза, дальнего — со своей', () => {
  assert.equal(trueSide('right', false), 'left');
  assert.equal(trueSide('left', false), 'right');
  assert.equal(trueSide('right', true), 'right');
  assert.equal(trueSide('left', true), 'left');
});

test('при обычной силе подсказка говорит про бледный образ', () => assert.ok(second < ALIKE));
