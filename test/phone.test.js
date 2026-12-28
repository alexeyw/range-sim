// Управление с телефона: пальцы и наклон.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attitude, between, Tilt } from '../src/view/tilt.js';
import { dragTurn, Pull } from '../src/view/touch.js';

const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} вместо ${b}`);
const deg = Math.PI / 180;

test('палец на прицеле: вверх — это вверх, медленно точнее, чем быстро', () => {
  const slow = dragTurn(1, 0, 1 / 60), fast = dragTurn(30, 0, 1 / 60);
  assert.ok(slow.x > 0 && dragTurn(0, -1, 1 / 60).y > 0);
  assert.ok(fast.x / 30 > 2 * slow.x);
  assert.ok(dragTurn(500, 0, 1 / 60).x < 500 * 0.001, 'рывок не разгоняет руки без меры');
  assert.deepEqual(dragTurn(0, 0, 1 / 60), { x: 0, y: 0 });
});

test('палец на спуске: касание не жмёт, ход плавный, дальше упора не идёт', () => {
  const pull = new Pull();
  pull.move(300);
  assert.equal(pull.position, 0, 'пальца ещё нет');
  pull.down(300);
  pull.move(303);
  assert.equal(pull.position, 0);
  pull.move(346);
  assert.equal(pull.position, 0.5);
  pull.move(388);
  assert.equal(pull.position, 1);
  pull.move(600);
  near(pull.position, 1.08, 1e-9, 'упор');
  pull.move(580);
  assert.ok(pull.position < 0.9, 'обратный ход начинается сразу, хотя палец ушёл далеко');
  pull.up();
  assert.equal(pull.position, 0);
});

test('палец выше начала: отсчёт едет за ним', () => {
  const pull = new Pull();
  pull.down(300);
  pull.move(250);
  assert.equal(pull.position, 0);
  pull.move(254 + 84);
  assert.equal(pull.position, 1);
});

test('наклон: поворот телефона вправо и вверх даёт то же на экране, как его ни держи', () => {
  for (const [beta, gamma, turned] of [[90, 0, 0], [60, 0, 0], [35, 0, 0]]) {
    const from = attitude({ alpha: 40, beta, gamma }, turned);
    const up = between(from, attitude({ alpha: 40, beta: beta + 5, gamma }, turned));
    near(up.y, 5 * deg, 1e-6, `вверх из ${beta}°`);
    near(up.x, 0, 1e-6, 'вбок не ушло');
    const right = between(from, attitude({ alpha: 35, beta, gamma }, turned)); // alpha растёт против часовой стрелки
    assert.ok(right.x > 0.5 * 5 * deg * Math.sin(beta * deg), `вправо из ${beta}°: ${right.x / deg}`);
    near(right.x, 5 * deg * Math.sin(beta * deg), 0.002, `вправо из ${beta}°`);
  }
});

test('наклон на боку: телефон повёрнут набок, верх картинки остаётся верхом', () => {
  // Экран вертикально, верх телефона смотрит влево: картинку система повернула на 90°.
  const from = attitude({ alpha: 0, beta: 0, gamma: -90 }, 90);
  near(from.up[2], 1, 1e-9, 'верх картинки смотрит в небо');
  const right = between(from, attitude({ alpha: -5, beta: 0, gamma: -90 }, 90));
  near(right.x, 5 * deg, 1e-6, 'вправо');
  const up = between(from, attitude({ alpha: 0, beta: 0, gamma: -85 }, 90));
  near(Math.abs(up.y), 5 * deg, 1e-6, 'вверх или вниз');
  near(up.x, 0, 1e-6, 'вбок не ушло');
});

const steer = (tilt, aim, dt = 1 / 60) => {
  const by = tilt.follow(aim, dt);
  aim.x += by.x;
  aim.y += by.y;
};

test('наводка идёт за телефоном сразу, а сбитая отдачей возвращается', () => {
  const tilt = new Tilt(), aim = { x: 0.02, y: 0.01 };
  tilt.now = attitude({ alpha: 0, beta: 70, gamma: 0 });
  tilt.hold(aim);
  tilt.now = attitude({ alpha: 0, beta: 72, gamma: 0 });
  steer(tilt, aim);
  near(aim.y, 0.01 + 0.5 * 2 * deg, 1e-6, 'за один кадр');
  const { y } = aim;
  aim.y += 0.01; // отдача
  steer(tilt, aim);
  assert.ok(aim.y > y + 0.009, 'не рывком');
  for (let i = 0; i < 120; i++) steer(tilt, aim);
  near(aim.y, y, 1e-4, 'через две секунды на месте');
  tilt.shift({ x: 0.005, y: 0 });
  aim.x += 0.005;
  for (let i = 0; i < 120; i++) steer(tilt, aim);
  near(aim.x, 0.025, 1e-4, 'поправка пальцем остаётся');
});

test('«Выровнять» плавно приводит прицел на середину', () => {
  const tilt = new Tilt(), aim = { x: 0.1, y: -0.05 };
  tilt.now = attitude({ alpha: 10, beta: 50, gamma: 3 });
  tilt.hold({ x: 0, y: 0 });
  steer(tilt, aim);
  assert.ok(aim.x > 0.09);
  for (let i = 0; i < 180; i++) steer(tilt, aim);
  near(aim.x, 0, 1e-3, 'x');
  near(aim.y, 0, 1e-3, 'y');
});

test('экран перевернулся — прицел не прыгает', () => {
  const tilt = new Tilt(), aim = { x: 0, y: 0 };
  tilt.now = attitude({ alpha: 0, beta: 60, gamma: 0 }, 0);
  tilt.hold(aim);
  tilt.now = attitude({ alpha: 0, beta: 10, gamma: -70 }, 90);
  steer(tilt, aim);
  near(aim.x, 0, 1e-9, 'x');
  near(aim.y, 0, 1e-9, 'y');
});
