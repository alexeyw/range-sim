// Вырезает звуки игры из видео с настоящей тренировки: node assets/cut_sounds.mjs <видео>
// Нужен ffmpeg (путь можно задать в FFMPEG). Моменты ниже относятся к одной конкретной записи.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const video = process.argv[2];
if (!video) throw new Error('Укажи видео: node assets/cut_sounds.mjs <видео>');
const out = fileURLToPath(new URL('../sounds/', import.meta.url));
const sr = 48000;

// Начало самого удара. Перед ним сжатие звука в телефоне оставило нарастающий шорох, его срезаем.
// Первый выстрел серии (57,8 с) не берём: телефон сильнее всего исказил именно его.
const SHOTS = [60.1458, 62.2157, 64.3209, 66.359];
// Когда после выстрела падает гильза: с этого места хвост берётся от другого выстрела.
const CLICK_AFTER = [1.0, 1.04, 0.87, 1.04];
// Чистые участки хвостов: [от, до, номер выстрела].
const TAIL = [[0.86, 1.02, 1], [1.0, 1.34, 2], [1.32, 1.86, 1]];

// Гильзы: [начало, длина]. Первые удары громкие, следующие слабее.
const CASINGS = {
  hard: [[59.2489, 0.2], [59.5805, 0.14], [61.1576, 0.24], [63.27, 0.24], [65.2067, 0.24], [67.4104, 0.24]],
  soft: [[61.6692, 0.16], [64.1016, 0.14], [65.687, 0.2], [65.942, 0.2], [67.7957, 0.16], [67.9791, 0.1]],
};
// Железо: [начало, длина].
const PARTS = {
  'magazine-out': [[70.15, 0.28]],
  'magazine-in': [[48.085, 0.5]],
  'slide-back': [[71.118, 0.17], [71.548, 0.17]],
  'slide-forward': [[70.852, 0.24], [71.298, 0.22], [71.738, 0.42]],
  click: [[72.366, 0.3]],
};
const HUM = [52, 57.4];

const raw = execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-i', video, '-vn', '-ac', '2', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const channel = (c) => Float32Array.from({ length: samples.length / 2 }, (_, i) => samples[2 * i + c]);

// Срез низов второго порядка.
function highpass(x, f) {
  const w = (2 * Math.PI * f) / sr, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (((1 + c) / 2) * (x[i] - 2 * x1 + x2) + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}
const cut = (x, from, length) => x.slice(Math.round(from * sr), Math.round((from + length) * sr));
const loudest = (...xs) => xs.reduce((m, x) => x.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

function fade(x, start, end) {
  const a = Math.round(start * sr), b = Math.round(end * sr);
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= (i / b) ** 2;
  return x;
}

function save(name, channels, rate = sr) {
  const n = channels[0].length, k = channels.length, data = Buffer.alloc(44 + n * k * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * k * 2, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(k, 22);
  data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * k * 2, 28); data.writeUInt16LE(k * 2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * k * 2, 40);
  channels.forEach((x, c) => x.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + (i * k + c) * 2)));
  writeFileSync(`${out}${name}.wav`, data);
}

mkdirSync(out, { recursive: true });
const sides = [channel(0), channel(1)];

// ——— Выстрелы ———
// Телефон держал первые четверть секунды на одной громкости, а дальше эхо затихает на 43 дБ в секунду,
// как и положено залу. Начало поднимаем, но не на все 43: от настоящего выстрела и ухо глохнет,
// а из колонок полный спад звучал бы коротко и сухо. PUNCH — сам удар, который телефон срезал.
const FALL = 26, HELD = 0.215, PUNCH = 9, PUNCH_TIME = 0.02;
const LENGTH = 1.86;
const deep = sides.map((x) => highpass(x, 50));
const takes = SHOTS.map((at) => deep.map((x) => cut(x, at, LENGTH)));
const level = (take, from, to) => rms(take[0].subarray(from * sr, to * sr));
const patched = takes.map((take, s) => {
  // Каждый кусок: [от, до, выстрел]; соседние перекрываются и плавно сменяют друг друга.
  const pieces = [[0, CLICK_AFTER[s], s], ...TAIL.filter(([, to]) => to > CLICK_AFTER[s] + 0.03)];
  pieces[1][0] = Math.min(pieces[1][0], CLICK_AFTER[s] - 0.02);
  const match = level(take, 0.6, 0.85);
  return take.map((_, c) => {
    const y = new Float32Array(take[c].length);
    pieces.forEach(([from, to, source], k) => {
      const next = pieces[k + 1], previous = pieces[k - 1];
      const start = k ? Math.max(from, previous[1] - 0.02) : 0;
      const gain = match / level(takes[source], 0.6, 0.85);
      for (let i = Math.round(start * sr); i < Math.min(y.length, to * sr); i++) {
        const t = i / sr;
        const rise = k ? Math.min(1, (t - start) / 0.02) : 1;
        const drop = next ? Math.min(1, (to - t) / 0.02) : 1;
        y[i] += takes[source][c][i] * gain * Math.sqrt(Math.max(0, rise * drop));
      }
    });
    return y;
  });
});
patched.forEach((take, s) => {
  const balance = Math.sqrt(rms(take[0]) / rms(take[1])); // телефон лежал боком: выравниваем стороны
  const y = take.map((x, c) => fade(x.map((v, i) => {
    const t = i / sr;
    const back = FALL * Math.max(0, HELD - t) + PUNCH * Math.exp(-t / PUNCH_TIME);
    return v * 10 ** (back / 20) * (c ? balance : 1 / balance);
  }), 0.0002, 0.45));
  // Вершины скругляем, как это делают ухо и микрофон: иначе всё после удара кажется тихим.
  const top = loudest(...y);
  const soft = y.map((x) => x.map((v) => Math.tanh((2 * v) / top) / Math.tanh(2)));
  save(`shot-${s + 1}`, soft.map((x) => x.map((v) => v * 0.98)));
});

// ——— Гильзы и железо ———
// Берём одну сторону: у телефона два микрофона, и в сумме щелчок бы раздвоился.
const thin = highpass(highpass(sides[0], 700), 700), firm = highpass(sides[0], 140);
const single = (x, [from, length], start) => {
  const y = fade(cut(x, from - 0.0015, length), start, Math.min(0.3, length * 0.7));
  const top = loudest(y);
  return y.map((v) => (v / top) * 0.98);
};
for (const [kind, list] of Object.entries(CASINGS)) list.forEach((c, i) => save(`casing-${kind}-${i + 1}`, [single(thin, c, 0.001)]));
for (const [name, list] of Object.entries(PARTS)) list.forEach((p, i) => save(`${name}-${i + 1}`, [single(firm, p, 0.004)]));

// ——— Гул зала ———
// Тихий отрезок без выстрелов и голосов, концы сведены в кольцо. Выше 6 кГц в нём ничего нет,
// поэтому хватает четверти отсчётов.
{
  const seam = 0.9, step = 4;
  const low = execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-ss', String(HUM[0]), '-t', String(HUM[1] - HUM[0]), '-i', video, '-vn', '-ac', '2', '-ar', String(sr / step), '-f', 'f32le', '-']);
  const pair = new Float32Array(low.buffer.slice(low.byteOffset, low.byteOffset + low.length));
  const rate = sr / step, m = pair.length / 2, n = m - Math.round(seam * rate);
  const loop = [0, 1].map((c) => Float32Array.from({ length: n }, (_, i) => {
    const k = Math.min(1, i / (seam * rate));
    return pair[2 * i + c] * Math.sqrt(k) + (k < 1 ? pair[2 * (i + n) + c] * Math.sqrt(1 - k) : 0);
  }));
  const top = loudest(...loop);
  save('hum', loop.map((x) => x.map((v) => (v / top) * 0.9)), rate);
}
console.log('Готово:', out);
