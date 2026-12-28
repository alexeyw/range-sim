// Почему пуля ушла туда, куда ушла. Все величины в метрах на мишени. Словами это скажет src/view/hud.js.
export const CAUSES = ['arms', 'trigger', 'wrists', 'spread'];

// Куда сдвинуто: 'left', 'down', 'left down'. Малый сдвиг вбок от главного не считается.
export function direction(x, y) {
  const dead = 0.35 * Math.hypot(x, y);
  const side = x > dead ? 'right' : x < -dead ? 'left' : '';
  const height = y > dead ? 'up' : y < -dead ? 'down' : '';
  return [side, height].filter(Boolean).join(' ');
}

export function explain(shot) {
  // В лучшей зоне разбирать нечего: слагаемые малы или погасили друг друга.
  if (shot.value === shot.best) return { cause: null };
  const size = (p) => Math.hypot(p.x, p.y);
  const cause = CAUSES.reduce((a, b) => (size(shot.parts[b]) > size(shot.parts[a]) ? b : a));
  const part = shot.parts[cause];
  return { cause, size: size(part), to: direction(part.x, part.y) };
}
