import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pad, pushed } from '../src/view/gamepad.js';
import { nearest, Steps } from '../src/view/menu.js';

const box = (left, top, width, height = 40) => ({ left, top, right: left + width, bottom: top + height });
const none = new Set();

test('толчок: крестовина важнее стика, лёгкое касание не считается', () => {
  assert.equal(pushed(none, [0, 0]), null);
  assert.equal(pushed(none, [0.4, 0.2]), null);
  assert.equal(pushed(none, [0, 0.9]), 'down');
  assert.equal(pushed(none, [0, -0.9]), 'up');
  assert.equal(pushed(none, [0.9, 0.1]), 'right');
  assert.equal(pushed(none, [-0.9, 0.1]), 'left');
  assert.equal(pushed(new Set(['left', 'a']), [0.9, 0]), 'left');
});

test('стик у порога и на диагонали не мечется', () => {
  assert.equal(pushed(none, [0, 0.45], 'down'), 'down', 'ещё держат');
  assert.equal(pushed(none, [0, 0.3], 'down'), null, 'отпустили');
  assert.equal(pushed(none, [0.72, 0.68], 'down'), 'down');
  assert.equal(pushed(none, [0.68, 0.72], 'right'), 'right');
  assert.equal(pushed(none, [0.95, 0.3], 'down'), 'right', 'повели нарочно');
});

test('шаг по толчку сразу, при удержании — подряд, после отпускания заново', () => {
  const steps = new Steps(), frame = 1 / 60;
  assert.equal(steps.next('down', frame), 'down');
  let early = 0, later = 0;
  for (let t = frame; t < 0.38; t += frame) early += steps.next('down', frame) ? 1 : 0;
  for (let t = 0; t < 1; t += frame) later += steps.next('down', frame) ? 1 : 0;
  assert.equal(early, 0, 'короткое нажатие — один шаг');
  assert.ok(later >= 8 && later <= 12, `за секунду ${later}`);
  assert.equal(steps.next(null, frame), null);
  assert.equal(steps.next('down', frame), 'down');
  assert.equal(steps.next('up', frame), 'up', 'сменили сторону без паузы');
});

test('стик, отклонённый до открытия меню, рамку не сдвигает', () => {
  const steps = new Steps();
  steps.hold('right');
  assert.equal(steps.next('right', 0.016), null);
  assert.equal(steps.next(null, 0.016), null);
  assert.equal(steps.next('right', 0.016), 'right');
});

test('рамка идёт к тому, что напротив', () => {
  // Два ряда: широкое и узкое поле, под ними три узких.
  const form = [box(0, 0, 212), box(224, 0, 100), box(0, 60, 100), box(112, 60, 100), box(224, 60, 100)];
  const go = (i, push) => nearest(form[i], form, push);
  assert.equal(go(0, 'right'), 1);
  assert.equal(go(1, 'left'), 0);
  assert.equal(go(0, 'down'), 2);
  assert.equal(go(1, 'down'), 4);
  assert.equal(go(3, 'up'), 0);
  assert.equal(go(4, 'left'), 3);
  assert.equal(go(0, 'up'), -1, 'выше ничего нет');
  assert.equal(go(4, 'right'), -1);
});

test('в соседний столбец попадают, даже если прямо напротив пусто', () => {
  const button = box(0, 500, 120), field = box(400, 0, 200);
  assert.equal(nearest(button, [button, field], 'right'), 1);
  assert.equal(nearest(field, [button, field], 'left'), 0);
  // Как в результатах: кнопка, список выстрелов повыше, за ним настройки вровень с кнопкой.
  const all = [box(230, 450, 150), box(390, 230, 290, 30), box(705, 450, 110)];
  assert.equal(nearest(all[0], all, 'right'), 1, 'через столбец не перескакивает');
  assert.equal(nearest(all[1], all, 'right'), 2);
});

test('вниз с края списка в чужой столбец не уводит', () => {
  const list = { ...box(390, 270, 290, 30), column: 'side' };
  assert.equal(nearest(list, [{ ...box(180, 600, 150), column: 'face' }], 'down'), -1);
  assert.equal(nearest(list, [{ ...box(180, 600, 150), column: 'side' }], 'down'), 0, 'в своём — можно');
  assert.equal(nearest(list, [{ ...box(300, 600, 150), column: 'form' }], 'down'), 0, 'в узком окне столбцы друг под другом');
});

test('контроллер отдаёт толчок и прокрутку, а отключённый их забывает', () => {
  const pad = { index: 0, connected: true, axes: [0, 1, 0, 0.5], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  let list = [pad];
  const reader = new Pad(() => list);
  const input = reader.read();
  assert.equal(input.push, 'down');
  assert.equal(input.scroll, 0.5);
  pad.axes = [0, 0, 0, 0.05];
  assert.equal(reader.read().push, null);
  assert.equal(reader.read().scroll, 0, 'стик в покое не крутит');
  pad.axes = [1, 0, 0, 0];
  reader.read();
  list = [];
  assert.equal(reader.read(), null);
  assert.equal(reader.push, null);
});
