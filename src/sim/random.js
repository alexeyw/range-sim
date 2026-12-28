// Воспроизводимые случайные числа: одно зерно — одна и та же серия.
export function makeRandom(seed) {
  let s = seed >>> 0;
  const uniform = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () =>
    Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, normal };
}

// Дрожание в заданной полосе частот: сумма синусоид, среднеквадратичное значение 1.
// Чем выше частота, тем меньше размах (1/f): тело качается широко и медленно, а не дёргается.
export function bandNoise(random, [lo, hi], count = 9) {
  const waves = Array.from({ length: count }, (_, i) => {
    const w = 2 * Math.PI * (lo + ((hi - lo) * (i + random.uniform())) / count);
    return { w, p: 2 * Math.PI * random.uniform(), a: 1 / w };
  });
  const scale = Math.sqrt(2 / waves.reduce((sum, { a }) => sum + a * a, 0));
  return (t) => {
    let sum = 0;
    for (const { w, p, a } of waves) sum += a * Math.sin(w * t + p);
    return sum * scale;
  };
}
