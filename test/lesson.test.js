// Обучение: шаг кончается, когда сделано то, о чём просили.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Lesson } from '../src/view/lesson.js';

const run = (lesson, seconds, input = {}) => {
  for (let t = 0; t < seconds; t += 0.02) lesson.update(0.02, { swing: 0, off: null, effort: 0, ...input });
};
const upTo = (step) => {
  const lesson = new Lesson();
  lesson.start();
  if (step === 'aim') return lesson;
  run(lesson, 4, { swing: 0.01 });
  if (step === 'sights') return lesson;
  run(lesson, 8, { off: 0.02 });
  if (step === 'press') return lesson;
  lesson.hear('shot');
  if (step === 'result') return lesson;
  lesson.hear('reset');
  run(lesson, 7);
  if (step === 'breath') return lesson;
  lesson.hear('shot', true);
  return lesson;
};

test('весь урок по порядку, потом карточка уходит сама', () => {
  for (const step of ['aim', 'sights', 'press', 'result', 'breath', 'done']) assert.equal(upTo(step).step, step);
  const lesson = upTo('done');
  run(lesson, 15);
  assert.equal(lesson.step, null);
});

test('ничего не делаешь — шаг стоит', () => {
  for (const step of ['aim', 'sights', 'press', 'result', 'breath']) {
    const lesson = upTo(step);
    run(lesson, 60);
    assert.equal(lesson.step, step);
  }
});

test('прицел должен удержаться на чёрном, а не проскочить', () => {
  const lesson = upTo('sights');
  for (let i = 0; i < 40; i++) {
    run(lesson, 0.5, { off: 0.05 });
    run(lesson, 0.1, { off: 0.3 });
  }
  assert.equal(lesson.step, 'sights');
  run(lesson, 1.1, { off: 0.05 });
  assert.equal(lesson.step, 'press');
});

test('карточку успеваешь прочитать, даже если всё сделано сразу', () => {
  const lesson = upTo('sights');
  run(lesson, 5, { off: 0 });
  assert.equal(lesson.step, 'sights');
});

test('отпустил спуск до выстрела — урок скажет, нажал снова — замолчит', () => {
  const lesson = upTo('press');
  run(lesson, 0.3, { effort: 0.2 });
  run(lesson, 0.3);
  assert.equal(lesson.early, false, 'только тронул');
  run(lesson, 0.3, { effort: 0.8 });
  run(lesson, 0.3);
  assert.equal(lesson.early, true);
  run(lesson, 0.1, { effort: 0.5 });
  assert.equal(lesson.early, false);
});

test('выстрел раньше времени урок не ломает, а без задержки дыхания он ждёт три выстрела', () => {
  const lesson = upTo('sights');
  lesson.hear('shot', false);
  assert.equal(lesson.step, 'sights');
  const breath = upTo('breath');
  breath.hear('shot', false);
  breath.hear('shot', false);
  assert.equal(breath.step, 'breath');
  breath.hear('shot', false);
  assert.equal(breath.step, 'done');
});
