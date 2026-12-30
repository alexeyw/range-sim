// Упражнение с отходом на экране: карточка на рубеже и таблица итога.
import { conclude, DISTANCES, inside, SERIES } from '../sim/walkback.js';
import { meters, t } from '../words/index.js';

export function walkCard({ range, stages, shots }) {
  const n = shots.length, all = SERIES;
  return {
    step: 'walk',
    count: t('walk.count', { n: stages.length + 1, all: DISTANCES.length }),
    title: meters(range.goal),
    text: range.riding ? t('walk.ride') : n || stages.length ? t('walk.shots', { n, all }) : t('walk.start'),
    note: n === all ? t('walk.hits', { n: inside({ shots }), all }) : '',
    skip: '',
    progress: n / all,
  };
}

// Главное одной строкой.
export function headline(run) {
  const { reach, first } = conclude(run);
  return reach === null ? t('walk.none', { distance: meters(first) }) : t('walk.all', { distance: meters(reach) });
}

// Таблица: строка — дистанция, столбец — проход. Нажал на ячейку — ниже разбор этой серии.
export function walkTable(runs, run, chosen) {
  const cell = (stage, r, i) => {
    if (!stage) return '<td>—</td>';
    const total = inside(stage), possible = stage.shots.length;
    const kind = total < possible ? 'class="short" ' : '';
    return `<td><button type="button" ${kind}data-run="${r}" data-stage="${i}" aria-pressed="${stage === chosen}">${t('score', { total, possible })}</button></td>`;
  };
  const rows = DISTANCES.map((d, i) => `<tr><th scope="row">${meters(d)}</th>${runs.map(({ stages }, r) => cell(stages[i], r, i)).join('')}</tr>`);
  const { missed, cause, times } = conclude(run);
  return `<table><thead><tr><th scope="col">${t('walk.zone')}</th>${runs.map(({ way }) => `<th scope="col">${t(`walk.way.${way}`)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.join('')}</tbody></table>${missed ? `<p>${t('walk.missed', { missed, cause: t(`cause.${cause}`), times })}</p>` : ''}`;
}
