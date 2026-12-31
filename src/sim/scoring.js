// Очки. Правило одно на все мишени: пробоина, коснувшаяся линии, получает большее число.
//
// Ответ: value — очки, best — сколько здесь можно получить, label — как это написать.

const RULES = {
  rings(x, y, target, radius) {
    const edge = Math.max(0, Math.hypot(x, y) - radius);
    const inner = Boolean(target.innerTenDiameter) && edge <= target.innerTenDiameter / 2;
    const past = edge - target.tenDiameter / 2;
    const value = Math.max(0, past <= 1e-9 ? 10 : 10 - Math.ceil(past / (target.ringStep / 2) - 1e-9));
    return { value, best: 10, label: inner ? '10×' : String(value) };
  },
  zones(x, y, target, radius) {
    const zone = target.zones.find(({ shape }) => distanceTo(shape, x, y) <= radius);
    return { value: zone?.value ?? 0, best: target.zones[0].value, label: zone?.name ?? '0' };
  },
};

export function score(x, y, target, bulletDiameter) {
  return RULES[target.kind](x, y, target, bulletDiameter / 2);
}

// Расстояние от точки до многоугольника; внутри — ноль.
export function distanceTo(shape, x, y) {
  let inside = false, nearest = Infinity;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const dx = bx - ax, dy = by - ay;
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    nearest = Math.min(nearest, Math.hypot(x - ax - k * dx, y - ay - k * dy));
  });
  return inside ? 0 : nearest;
}

// Попала ли пуля в сам лист: у картонной мишени углы срезаны.
export function onPaper(x, y, { kind, paper, zones, border }) {
  if (kind === 'zones') return distanceTo(zones.at(-1).shape, x, y) <= border;
  return Math.abs(x) <= paper.width / 2 && Math.abs(y - paper.lift) <= paper.height / 2;
}

// Последняя очередь: сколько в ней выстрелов, сколько попало в мишень и какой первым ушёл мимо.
// null — последний выстрел был одиночным.
export function lastBurst(shots) {
  const n = shots.at(-1)?.burst ?? 0;
  if (n < 2) return null;
  const burst = shots.slice(-n);
  return { n, hits: burst.filter((s) => s.onPaper).length, gone: burst.find((s) => !s.onPaper)?.burst ?? null };
}

// Сводка серии: сумма, средняя точка, поперечник (наибольшее расстояние между центрами).
export function summary(shots) {
  const hits = shots.filter((s) => s.onPaper);
  const total = shots.reduce((sum, s) => sum + s.value, 0);
  const possible = shots.reduce((sum, s) => sum + s.best, 0);
  const all = { total, possible, count: shots.length, hits: hits.length };
  if (!hits.length) return { ...all, center: null, spread: 0 };
  const center = {
    x: hits.reduce((sum, s) => sum + s.x, 0) / hits.length,
    y: hits.reduce((sum, s) => sum + s.y, 0) / hits.length,
  };
  let spread = 0;
  for (const a of hits) for (const b of hits) spread = Math.max(spread, Math.hypot(a.x - b.x, a.y - b.y));
  return { ...all, center, spread };
}
