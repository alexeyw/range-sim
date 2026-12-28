// Таблица серий: стрелок держит центр и ничего не исправляет мышью.
// Показывает, как темп нажатия и умение меняют кучность.
// Каждая строка таблицы считается в своём потоке.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { fmj124 } from '../src/config/ammo.js';
import { fullsize } from '../src/config/fullsize.js';
import { levels, shooter } from '../src/config/shooter.js';
import { issf25 } from '../src/config/targets.js';
import { Range } from '../src/sim/range.js';

const PULLS = [0.12, 0.35, 0.9, 1.8];
const SERIES = 120;

function row({ level, pullTime, distance }) {
  const shots = [];
  const groups = [];
  for (let s = 0; s < SERIES; s++) {
    const r = new Range({ pistol: fullsize, ammo: fmj124, target: issf25, shooter, level: levels[level], distance, pullTime, seed: 1000 + s });
    for (let i = 0; i < 5; i++) {
      r.body.aim.x = 0;
      r.body.aim.y = 0;
      r.body.breathPhase = 0.8;
      r.body.heldFor = 0;
      r.wantHold = true;
      r.advance(1.2);
      r.press();
      while (r.shots.length <= i) r.advance(0.01);
      r.release();
      r.wantHold = false;
      r.advance(1);
    }
    shots.push(...r.shots);
    groups.push(r.summary.spread);
  }
  const mean = (f) => shots.reduce((a, s) => a + f(s), 0) / shots.length;
  const mx = mean((s) => s.x), my = mean((s) => s.y);
  const sigma = Math.sqrt(mean((s) => ((s.x - mx) ** 2 + (s.y - my) ** 2) / 2));
  const mm = (v) => (v * 1000).toFixed(0).padStart(4);
  return [
    level.padEnd(11), `${pullTime} с`.padStart(7), mean((s) => s.value).toFixed(2).padStart(7),
    ` ${mm(mx)} ${mm(my)}`.padEnd(13), mm(sigma), '  ', mm(groups.reduce((a, b) => a + b, 0) / groups.length),
  ].join(' ');
}

if (isMainThread) {
  const distance = Number(process.argv[2] ?? 10);
  console.log(`Дистанция ${distance} м, ${SERIES * 5} выстрелов на строку, дыхание задержано`);
  console.log('стрелок      нажатие   очки   центр, мм     σ, мм   средний поперечник 5 выстрелов');
  const jobs = Object.keys(levels).flatMap((level) => PULLS.map((pullTime) => ({ level, pullTime, distance })));
  const lines = new Array(jobs.length);
  let next = 0;
  // Шесть потоков: на 10 ядрах остаётся место для остальных программ.
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < jobs.length) {
      const i = next++;
      lines[i] = await new Promise((ok, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: jobs[i] });
        w.on('message', ok).on('error', fail);
      });
    }
  }));
  console.log(lines.join('\n'));
} else {
  parentPort.postMessage(row(workerData));
}
