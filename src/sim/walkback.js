// Упражнение с отходом: по пять выстрелов в картон, каждый раз дальше. Показывает, с какой дистанции пули
// начинают уходить из зоны A. Это не зачёт: куда они ушли и как стояла мушка, видно по каждому выстрелу.
import { explain } from './analysis.js';
import { summary } from './scoring.js';

export const DISTANCES = [5, 7, 10, 15, 25]; // метров или ярдов
export const SERIES = 5;
const LOOK = 1.6; // с: столько мишень стоит после последнего выстрела серии, чтобы увидеть попадание

export const inside = ({ shots }) => shots.filter((s) => s.value === s.best).length;

export class WalkBack {
  on = false;
  stages = []; // законченные серии: в них есть всё, что нужно, чтобы нарисовать их как обычную
  shots = []; // текущая серия
  #ways = new Set();
  #pause = 0;

  // looking отвечает, куда сейчас смотрит стрелок: front — на мушку, target — на мишень,
  // split — глаза на мишени, а резкая мушка.
  constructor(range, target, looking) {
    Object.assign(this, { range, target });
    range.on((type, data) => {
      // Лишний выстрел, пока мишень не отъехала, в серию не идёт.
      if (type !== 'shot' || !this.on || this.shots.length >= SERIES) return;
      this.shots.push(data.shot);
      this.#ways.add(looking());
    });
  }

  // yard — метров в единице, которой игрок меряет дистанцию.
  start(yard = 1) {
    Object.assign(this, { on: true, stages: [], distances: DISTANCES.map((d) => d * yard) });
    this.#ways.clear();
    this.#hang(false);
  }

  #hang(ride) {
    this.shots = [];
    this.#pause = 0;
    this.range.newTarget({ target: this.target, distance: this.distances[this.stages.length], ride });
  }

  // Возвращает итог, когда отстреляна последняя дистанция.
  update(dt) {
    const { range, shots } = this;
    if (!this.on || shots.length < SERIES) return null;
    this.#pause += dt;
    if (this.#pause < LOOK || range.exitIn !== null) return null;
    const { target, ammo, pistol, shooter, distance } = range;
    this.stages.push({ target, ammo, pistol, shooter, distance, shots, summary: summary(shots), plates: null, runs: [] });
    if (this.stages.length === DISTANCES.length) return this.stop();
    this.#hang(true);
    return null;
  }

  // Закончить раньше: в итог идут только полные серии, а если их нет, то и итога нет.
  stop() {
    this.on = false;
    const { stages, distances } = this;
    const way = this.#ways.size > 1 ? 'mixed' : [...this.#ways][0];
    return stages.length ? { stages, way, distances } : null;
  }
}

// Что видно по проходу: first — первая дистанция, где пули ушли из зоны A, reach — последняя до неё,
// missed — сколько всего ушло, cause и times — что и сколько раз было главной причиной.
export function conclude({ stages }) {
  const at = stages.findIndex((stage) => inside(stage) < stage.shots.length);
  const out = stages.flatMap(({ shots }) => shots.filter((s) => s.value !== s.best));
  const causes = new Map();
  for (const shot of out) causes.set(explain(shot).cause, (causes.get(explain(shot).cause) ?? 0) + 1);
  const [cause, times] = [...causes].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return {
    reach: (at < 0 ? stages.at(-1) : stages[at - 1])?.distance ?? null,
    first: stages[at]?.distance ?? null,
    missed: out.length,
    cause,
    times,
  };
}
