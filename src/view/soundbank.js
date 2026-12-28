// Звуки, которых нет на записи из тира: промах в стену, жесть или сталь и эхо зала для них.
// Чистые функции: на входе частота дискретизации, на выходе массивы отсчётов.

const TAU = 2 * Math.PI;

function dice(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 2 ** 32;
  };
}

// Полосовой фильтр второго порядка: пропускает октаву вокруг f.
function bandpass(x, f, sr, q = 1.41) {
  const w = (TAU * f) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, c = -2 * Math.cos(w);
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (al * (x[i] - x2) - c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

function lowpass(x, f, sr) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let y = 0;
  return x.map((v) => (y += (v - y) * k));
}

const noise = (n, random) => Float32Array.from({ length: n }, () => random() * 2 - 1);

function peak(x) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  return m ? x.map((v) => v / m) : x;
}

// ——— Эхо зала ———
// Размеры — как в модели тира (assets/hall.py). Уши в (0; 1,55; 0), дульный срез перед ними.
const HALL = { left: -1.15, right: 5.6, floor: 0, ceiling: 2.9, trap: -27.6, back: 3.2 };
const EAR = [0, 1.55, 0], MUZZLE = [0, 1.53, -0.78];
const KEEPS = { left: 0.72, right: 0.75, floor: 0.88, ceiling: 0.78, trap: 0.3, back: 0.8 };
// Спад на 60 дБ, секунды: измерено по записи пяти выстрелов в настоящем тире.
const DECAY = [[125, 1.45], [250, 1.4], [500, 1.4], [1000, 1.42], [2000, 1.42], [4000, 1.4], [8000, 1.1]];

export function hallEcho(sr) {
  const n = Math.floor(sr * 1.5);
  const out = [new Float32Array(n), new Float32Array(n)];
  // Ранние отражения: зеркальные копии источника за каждой стеной.
  const images = (at, low, high, keepLow, keepHigh) => {
    const list = [];
    for (let k = -3; k <= 3; k++) {
      const flips = Math.abs(k), w = high - low;
      const p = (k % 2 ? low + high - at : at) + k * w;
      const lows = k < 0 ? Math.ceil(flips / 2) : Math.floor(flips / 2);
      list.push([p, keepLow ** lows * keepHigh ** (flips - lows), flips]);
    }
    return list;
  };
  const xs = images(MUZZLE[0], HALL.left, HALL.right, KEEPS.left, KEEPS.right);
  const ys = images(MUZZLE[1], HALL.floor, HALL.ceiling, KEEPS.floor, KEEPS.ceiling);
  const zs = images(MUZZLE[2], HALL.trap, HALL.back, KEEPS.trap, KEEPS.back);
  const near = Math.hypot(...MUZZLE.map((v, i) => v - EAR[i]));
  const random = dice(5);
  for (const [x, kx, fx] of xs) for (const [y, ky, fy] of ys) for (const [z, kz, fz] of zs) {
    const flips = fx + fy + fz;
    if (!flips || flips > 4) continue;
    const dx = x - EAR[0], d = Math.hypot(dx, y - EAR[1], z - EAR[2]);
    const at = ((d - near) / 343) * sr;
    if (at > n - 200) continue;
    const gain = (kx * ky * kz * near) / d;
    const side = dx / d;
    // Стены шершавые: чем дальше путь, тем шире размазан отзвук.
    const wide = 2 + flips * 10 + at * 0.004;
    for (let c = 0; c < 2; c++) {
      const g = gain * (1 + (c ? 1 : -1) * side * 0.45);
      const start = at + (c ? -1 : 1) * side * 0.0003 * sr;
      for (let j = 0; j < 14; j++) {
        const i = Math.floor(start + random() * wide);
        if (i >= 0 && i < n) out[c][i] += (g / 3.7) * (random() < 0.5 && flips > 1 ? -1 : 1);
      }
    }
  }
  // Хвост: шум по полосам, каждая затихает со своей скоростью.
  for (let c = 0; c < 2; c++) {
    const white = noise(n, dice(31 + c));
    for (const [f, rt] of DECAY) {
      const band = bandpass(white, f, sr);
      const level = 0.010 * Math.min(1.2, Math.sqrt(1000 / f));
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        out[c][i] += band[i] * level * Math.min(1, t / 0.05) * 10 ** ((-3 * t) / rt);
      }
    }
  }
  return out;
}

// ——— Куда пришла пуля ———
// modes: [частота, громкость, время затухания]; tick — короткий шорох касания.
function knock(sr, { modes, tick, tickTime, tickTone, length, seed, spread = 0.02 }) {
  const random = dice(seed * 7919 + 3);
  const n = Math.floor(sr * length);
  const x = new Float32Array(n);
  for (const [f, g, d] of modes) {
    const w = TAU * f * (1 + (random() - 0.5) * 2 * spread), phase = random() * TAU, k = g * (0.8 + 0.4 * random());
    for (let i = 0; i < n; i++) x[i] += k * Math.sin((w * i) / sr + phase) * Math.exp(-i / sr / d) * Math.min(1, i / (0.0002 * sr));
  }
  const grit = lowpass(noise(n, random), tickTone, sr);
  for (let i = 0; i < n; i++) x[i] += tick * 2 * grit[i] * Math.exp(-i / sr / tickTime);
  // Конец без щелчка.
  for (let i = 0; i < 200; i++) x[n - 1 - i] *= i / 200;
  return peak(x);
}

// Камень, листовой металл, стальная мишень.
export function impacts(sr) {
  return {
    stone: knock(sr, { modes: [[260, 0.5, 0.012], [900, 0.4, 0.006]], tick: 1.4, tickTime: 0.006, tickTone: 4200, length: 0.12, seed: 71 }),
    sheet: knock(sr, { modes: [[185, 0.9, 0.060], [410, 0.7, 0.045], [730, 0.5, 0.030], [1380, 0.35, 0.018]], tick: 1.1, tickTime: 0.004, tickTone: 5000, length: 0.3, seed: 72, spread: 0.06 }),
    steel: knock(sr, { modes: [[870, 0.6, 0.030], [1730, 0.7, 0.024], [2650, 0.5, 0.018], [4150, 0.3, 0.010]], tick: 1.2, tickTime: 0.003, tickTone: 6000, length: 0.2, seed: 73, spread: 0.05 }),
    // Пластина 20 см толщиной 1 см: частоты — её собственные колебания, петля их быстро глушит.
    plate: knock(sr, { modes: [[1305, 0.55, 0.045], [2190, 0.6, 0.032], [3030, 0.45, 0.022], [4900, 0.3, 0.012]], tick: 1.3, tickTime: 0.003, tickTone: 6000, length: 0.3, seed: 74, spread: 0.04 }),
    fall: knock(sr, { modes: [[330, 0.7, 0.045], [610, 0.6, 0.038], [1305, 0.4, 0.028], [2190, 0.2, 0.015]], tick: 0.7, tickTime: 0.006, tickTone: 2600, length: 0.3, seed: 75, spread: 0.06 }),
  };
}
