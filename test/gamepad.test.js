import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pad, squeezeAt, stickSpeed } from '../src/view/gamepad.js';

const make = (index = 0) => ({ index, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
const press = (pad, i, value = 1) => { pad.buttons[i] = { pressed: value > 0, value }; };

test('стик: в покое тишина, у центра медленно, на краю быстро, вверх — это вверх', () => {
  assert.deepEqual(stickSpeed(0.08, -0.08), { x: 0, y: 0 });
  const speed = (v) => stickSpeed(v, 0).x;
  assert.ok(speed(0.2) > 0 && speed(0.2) < 0.005, `поправка ${speed(0.2)} рад/с`);
  assert.ok(speed(1) > 0.7);
  for (let v = 0.13; v < 1; v += 0.01) assert.ok(speed(v + 0.01) > speed(v));
  assert.ok(speed(0.121) < 0.0005, 'у края мёртвой зоны нет скачка');
  assert.ok(stickSpeed(0, -1).y > 0);
});

test('курок: срыв до упора, но не раньше трёх четвертей хода', () => {
  assert.equal(squeezeAt(0), 0);
  assert.equal(squeezeAt(0.02), 0, 'дрожание датчика — не нажатие');
  assert.ok(squeezeAt(0.75) < 1 && squeezeAt(0.9) >= 1);
  assert.ok(squeezeAt(1) <= 1.08);
});

test('кнопка срабатывает один раз на нажатие', () => {
  const pad = make();
  const reader = new Pad(() => [null, pad]);
  assert.equal(reader.read().active, false);
  press(pad, 2);
  assert.deepEqual([...reader.read().pressed], ['x']);
  assert.deepEqual([...reader.read().pressed], []);
  press(pad, 2, 0);
  reader.read();
  press(pad, 2);
  assert.deepEqual([...reader.read().pressed], ['x']);
});

test('без контроллера и со старым браузером игра не спотыкается', () => {
  assert.equal(new Pad(() => []).read(), null);
  assert.equal(new Pad(() => [null, null]).read(), null);
  assert.equal(new Pad(() => [{ ...make(), connected: false }]).read(), null);
  const reader = new Pad(() => [make()]);
  reader.read();
  reader.rumble('shot'); // мотора нет
});

test('слушаем тот контроллер, на котором нажали', () => {
  const first = make(0), second = make(1);
  const reader = new Pad(() => [first, second]);
  reader.read();
  assert.equal(reader.device, first);
  press(second, 7);
  assert.ok(reader.read().squeeze > 1);
  press(second, 7, 0);
  reader.read();
  assert.equal(reader.device, second, 'и остаёмся на нём');
});
