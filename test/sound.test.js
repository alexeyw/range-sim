import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fullsize } from '../src/config/fullsize.js';
import { HIT, RECORDINGS } from '../src/view/sound.js';
import { hallEcho, impacts } from '../src/view/soundbank.js';

const folder = new URL('../sounds/', import.meta.url);
const files = Object.values(RECORDINGS).flat();

// Файлы пишет assets/cut_sounds.mjs: 16 бит, заголовок 44 байта.
function read(name) {
  const b = readFileSync(new URL(`${name}.wav`, folder));
  const count = b.readUInt16LE(22), rate = b.readUInt32LE(24), n = (b.length - 44) / 2 / count;
  const channels = Array.from({ length: count }, (_, c) => Float32Array.from({ length: n }, (_, i) => b.readInt16LE(44 + (i * count + c) * 2) / 32768));
  return { channels, rate, seconds: n / rate };
}
const level = (x, rate, from, to) => {
  const part = x.subarray(Math.round(from * rate), Math.round(to * rate));
  return 10 * Math.log10(part.reduce((s, v) => s + v * v, 0) / part.length + 1e-12);
};

test('каждая запись, которую ждёт игра, лежит в папке, и лишних нет', () => {
  assert.deepEqual(readdirSync(folder).filter((f) => f.endsWith('.wav')).sort(), files.map((f) => `${f}.wav`).sort());
});

test('записи громкие, но не зашкаливают', () => {
  for (const name of files) {
    const top = Math.max(...read(name).channels.map((x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
    assert.ok(top > 0.6 && top < 0.999, `${name}: ${top}`);
  }
});

test('выстрел начинается сразу, дальше только затихает: без щелчков гильз в хвосте', () => {
  for (const name of RECORDINGS.shot) {
    const { channels: [x], rate } = read(name);
    const start = x.findIndex((v) => Math.abs(v) > 0.3) / rate;
    assert.ok(start < 0.003, `${name}: удар только через ${(start * 1000).toFixed(1)} мс`);
    let quietest = Infinity;
    for (let t = 0.03; t < 1.7; t += 0.03) {
      const now = level(x, rate, t, t + 0.03);
      assert.ok(now < quietest + 4, `${name}: в хвосте подъём на ${(now - quietest).toFixed(0)} дБ, ${t.toFixed(2)} с`);
      quietest = Math.min(quietest, now);
    }
    assert.ok(quietest < -60, `${name}: хвост обрывается на ${quietest.toFixed(0)} дБ`);
  }
});

test('железо и гильзы: удар в начале, конец сведён в тишину', () => {
  for (const name of files.filter((f) => !/^(shot|hum)/.test(f))) {
    const { channels: [x], rate, seconds } = read(name);
    const top = x.reduce((m, v, i) => (Math.abs(v) > Math.abs(x[m]) ? i : m), 0) / rate;
    assert.ok(top < 0.12, `${name}: удар только через ${(top * 1000).toFixed(0)} мс`);
    assert.ok(level(x, rate, seconds - 0.005, seconds) < -45, `${name}: обрыв в конце`);
  }
});

test('посчитанные попадания без ошибок', () => {
  for (const x of [...Object.values(impacts(48000)), ...hallEcho(48000)]) assert.ok(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.6));
});

test('смена магазина: удар на записи приходится на движение рук', () => {
  const hit = (name) => {
    const { channels: [x], rate } = read(name);
    return x.reduce((m, v, i) => (Math.abs(v) > Math.abs(x[m]) ? i : m), 0) / rate;
  };
  const near = (a, b, text) => assert.ok(Math.abs(a - b) < 0.02, `${text}: на записи ${a.toFixed(3)} с, в движении ${b.toFixed(3)} с`);
  near(hit(RECORDINGS.magazineOut[0]), HIT.out, 'магазин вышел');
  near(hit(RECORDINGS.magazineIn[0]), HIT.in, 'магазин встал');
  // С задержки затвор проходит 0,9 хода, поэтому и времени тратит чуть меньше.
  const shut = fullsize.recoil.slideForwardTime * (1 - Math.sqrt(0.1));
  for (const name of RECORDINGS.slideForward) near(hit(name), shut, name);
});
