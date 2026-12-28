// Разрешение убавляется только там, где это помогает.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../src/view/pace.js';

// Видеокарта: fixed мс на кадр плюс full мс на все точки при ratio = 1. Экран показывает кадр раз в tick мс.
function play({ fixed = 2, full, tick = 1000 / 60, ratio = 1, time = 15, extra = () => 0 }) {
  const pace = new Pace();
  const path = [ratio];
  let ms = 0;
  for (let clock = 0; clock < time * 1000; clock += ms) {
    ms = Math.ceil((fixed + full * ratio ** 2 + extra(clock / 1000)) / tick) * tick;
    const next = pace.next(ms, ratio);
    if (next !== undefined) path.push(ratio = next);
  }
  return { path, ms, ratio };
}

test('быстрой видеокарте картинку не трогаем', () => {
  assert.deepEqual(play({ full: 10 }).path, [1]);
  assert.deepEqual(play({ full: 3.5, ratio: 2 }).path, [2]);
});

test('слабая видеокарта выходит на 60 кадров за несколько секунд', () => {
  for (const full of [18, 25, 35, 50]) {
    const { ms, ratio } = play({ full, time: 5 });
    assert.ok(ms < 17, `${full} мс: стало ${ms}`);
    assert.ok(ratio >= 0.5);
  }
  assert.ok(play({ full: 8, ratio: 2, time: 5 }).ms < 17, 'экран с двойной плотностью');
});

test('совсем слабая остаётся на самой грубой картинке: так всё-таки быстрее', () => {
  const { ms, ratio } = play({ full: 150 });
  assert.equal(ratio, 0.5);
  assert.ok(ms <= 50, `стало ${ms} мс, на полной чёткости было бы 167`);
});

test('рисует процессор, секунда на кадр — всё равно убавляем', () => {
  assert.equal(play({ full: 1200, time: 60 }).ratio, 0.5);
});

test('браузер держит 30 кадров сам — чёткость возвращается', () => {
  const { path } = play({ full: 5, tick: 1000 / 30 });
  assert.equal(path.at(-1), 1);
});

test('короткая заминка и возврат на вкладку картинку не портят', () => {
  assert.deepEqual(play({ full: 10, extra: (s) => (s > 2 && s < 3.4 ? 30 : 0) }).path, [1]);
  assert.deepEqual(play({ full: 10, extra: (s) => (s > 2 && s < 60 ? 60000 : 0), time: 90 }).path, [1]);
});
