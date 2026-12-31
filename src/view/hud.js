import { explain } from '../sim/analysis.js';
import { lastBurst } from '../sim/scoring.js';
import { PULL_TIMES } from '../config/shooter.js';
import { showDistance, showSize, number, seconds, t } from '../words/index.js';
import { drawFace } from './face.js';
import { write } from './keys.js';
import { drawPicture } from './picture.js';
import { headline, walkName, walkTable } from './walk.js';

const $ = (id) => document.getElementById(id);

// Очки и зоны на всех языках одни, а промах и пластины называются словом.
export const label = ({ label: l }) => (['miss', 'down', 'standing'].includes(l) ? t(l) : l);
// Одиночный выстрел разбираем по причинам, а в очереди причина одна: отдача.
const verdict = (shot) => {
  if (shot.burst > 1) return t('burst.shot', { n: shot.burst });
  const { cause, size, to } = explain(shot);
  return cause ? t('verdict', { cause: t(`cause.${cause}`), shift: shift(size, to) }) : t('clean');
};
const burst = (shots) => {
  const last = lastBurst(shots);
  return last && [t('burst', last), last.gone ? t('burst.gone', last) : ''].filter(Boolean).join(' ');
};
const shift = (size, to, digits) => t('shift', { size: showSize(Math.abs(size), digits), to: t(`to.${to}`) });
const astray = (shot) => shot.value !== shot.best; // не в лучшей зоне
// Где стояла мушка или точка, словами и картинкой.
const offset = ({ sight, dot, n }) => t(dot ? 'offset.dot' : 'offset.iron', { shot: n, ...apart(sight, dot ? 1 : 2) });
const picture = (range, shot, close) => drawPicture(shot, range.pistol.sights, range.shooter.eyeToRearSight, { close, title: offset(shot) });
const apart = ({ x, y }, digits) => ({ x: shift(x, x < 0 ? 'left' : 'right', digits), y: shift(y, y < 0 ? 'down' : 'up', digits) });

// Какой кусок мишени показать: середина и половина стороны, м. Круг приближаем к попаданиям,
// картон и ряд пластин показываем целиком.
function view(target, shots) {
  if (target.kind === 'zones') return { x: 0, y: target.paper.lift, half: target.paper.height / 2 + 0.01 };
  if (target.kind === 'plates') return { x: 0, y: target.plates[0].y, half: target.plates.at(-1).x + target.radius + 0.05 };
  const reach = shots.filter((s) => s.onPaper).reduce((m, s) => Math.max(m, Math.abs(s.x), Math.abs(s.y)), 0);
  return { x: 0, y: 0, half: Math.min(target.paper.width / 2, Math.max(0.13, reach + 0.02)) };
}

// Мишень с пробоинами и траекторией наводки выбранного выстрела.
function plot(canvas, { target, ammo, shots, plates }, chosen) {
  const css = canvas.clientWidth || 208;
  const dpr = window.devicePixelRatio;
  // Ряд пластин широкий и низкий, остальные мишени показываем в квадрате.
  const tall = target.kind === 'plates' ? 0.4 : 1;
  const width = Math.round(css * dpr), height = Math.round(css * dpr * tall);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  canvas.style.aspectRatio = `1 / ${tall}`;
  const ctx = canvas.getContext('2d');
  const { x: cx, y: cy, half } = view(target, shots);
  const scale = canvas.width / (2 * half);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#2b2e33';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2 - cx * scale, canvas.height / 2 + cy * scale);
  drawFace(ctx, target, scale, { numerals: scale / dpr > 600, down: plates?.items.map((plate) => plate.falling) });

  if (chosen) {
    ctx.lineWidth = 1.6 * dpr;
    ctx.lineJoin = 'round';
    const parts = [[-9, -1, '#4f9d69'], [-1, -0.2, '#e0a33a'], [-0.2, 1, '#e5573f']];
    for (const [from, to, color] of parts) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (const p of chosen.trace) if (p.t >= from - 0.01 && p.t <= to) ctx.lineTo(p.x * scale, -p.y * scale);
      ctx.stroke();
    }
  }
  const r = Math.max((ammo.diameter / 2) * scale, 3 * dpr);
  for (const shot of shots) {
    if (!shot.onPaper && target.kind !== 'plates') continue;
    ctx.beginPath();
    ctx.arc(shot.x * scale, -shot.y * scale, r, 0, 2 * Math.PI);
    ctx.fillStyle = shot === chosen ? '#e5573f' : '#6fa8d8';
    ctx.fill();
    ctx.lineWidth = dpr;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    if (r > 6 * dpr) {
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${r * 1.1}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(shot.n), shot.x * scale, -shot.y * scale);
    }
  }
}

// Главная строка результата и вторая, потише. У пластин важны упавшие и время.
function result({ target, plates, runs, summary: s }) {
  if (target.kind !== 'plates') {
    return [t('score', s), s.hits > 1 ? t('spread', { size: showSize(s.spread) }) : ''];
  }
  const all = plates.items.length;
  const best = runs.length ? t('best.run', { time: seconds(Math.min(...runs), 2) }) : '';
  return [t('plates', { down: all - plates.left, all }), best];
}

export class Hud {
  // mode отвечает, что сейчас: new — игрок здесь впервые, lesson — идёт обучение, walk — упражнение,
  // free — стреляет сам.
  constructor(range, mode) {
    Object.assign(this, { range, mode });
    this.chosen = null;
    this.forget();
    $('pull-steps').innerHTML = PULL_TIMES.map(() => '<u></u>').join('');
    // Навели мышь или рамку контроллера.
    for (const type of ['mouseover', 'focusin']) $('shots').addEventListener(type, (e) => {
      const n = Number(e.target.closest('li')?.dataset.n);
      const shot = (this.stage ?? range).shots.find((s) => s.n === n);
      if (shot && shot !== this.chosen) {
        this.chosen = shot;
        this.console();
        if (type === 'focusin') $('shots').querySelector(`[data-n="${n}"]`).focus({ preventScroll: true });
      }
    });
    $('walk').addEventListener('click', (e) => {
      const { run, stage } = e.target.closest('button')?.dataset ?? {};
      if (!run) return;
      this.stage = this.runs[run].stages[stage];
      this.console();
      $('walk').querySelector('[aria-pressed=true]').focus();
    });
  }

  // Итог упражнения: проходы для сравнения, последний первым, и каким взглядом повторить (again).
  // Пока он на экране, мишень и список выстрелов под таблицей — про одну серию из него.
  report(runs, again) {
    const [{ stages }] = runs;
    Object.assign(this, { runs, again, stage: stages.find((s) => s.shots.some(astray)) ?? stages.at(-1) });
  }

  forget() {
    Object.assign(this, { runs: null, again: null, stage: null });
  }

  // Экран дорожки справа вверху.
  monitor() {
    const { range } = this;
    const last = range.shots.at(-1);
    plot($('monitor-face'), range, last);
    $('last-value').textContent = last ? label(last) : '—';
    $('last-sight').innerHTML = last ? picture(range, last, true) : '';
    $('last-cause').textContent = last ? burst(range.shots) ?? verdict(last) : t('no.shots');
    const [main, more] = result(range);
    $('sum').textContent = range.shots.length ? main : showDistance(range.goal);
    $('group').textContent = more;
  }

  status({ pullIndex, eyes, focus, device, captured, tip, lamp }) {
    const { range } = this;
    const { heldFor, holding } = range.body;
    const { limit, comfortable } = range.shooter.breath;
    $('rounds').textContent = range.magazine;
    $('rounds-word').textContent = t('rounds', { n: range.magazine });
    // С контроллером темп задаёт рука, а не настройка.
    $('pull').textContent = device === 'mouse' ? seconds(PULL_TIMES[pullIndex], 1, 2) : t('pull.pad');
    $('pull-word').textContent = t(device === 'mouse' ? 'pull' : 'pull.own');
    [...$('pull-steps').children].forEach((u, i) => u.classList.toggle('on', i <= pullIndex));
    $('air').style.width = `${100 * Math.max(0, 1 - heldFor / limit)}%`;
    $('air').classList.toggle('late', heldFor > comfortable);
    $('air-text').textContent = t(holding ? 'breath.held' : heldFor > 1 ? 'breath.late' : 'breath.even');
    const open = eyes === 'one' ? 'open.one' : 'open.two';
    $('eyes-text').textContent = t(open);
    $('eyes-word').textContent = t(`${open}.word`);
    $('focus-text').textContent = t(`focus.${focus}`);
    $('lamp').hidden = lamp === null;
    $('lamp-text').textContent = t(lamp ? 'lamp.on' : 'lamp.off');
    const { shots } = range;
    const mode = this.mode();
    const taught = mode === 'lesson'; // что делать, говорит карточка урока
    const first = shots.length < 3 && mode !== 'walk'; // в упражнении серии короткие, а игрок уже не новичок
    write($('hint'), range.change ? ''
      : range.lowered ? t(`hint.${device}.lowered`)
      : range.slide.locked ? t(`hint.${device}.empty`)
      : tip ? tip
      : device === 'mouse' && !captured && first && shots.length < 2 ? t('hint.uncaptured')
      : shots.length < 2 && range.trigger.double && !range.trigger.hammer ? t('hint.double')
      : range.auto && first ? t('hint.auto')
      : taught || device === 'touch' && !first ? ''
      : t(`hint.${device}.${first ? 'first' : range.pistol.sights.kind === 'dot' && !range.pistol.sights.covered ? 'idle' : 'iron'}`));
  }

  console() {
    const { range, runs, stage } = this;
    const shown = stage ?? range;
    const { shots, summary: s } = shown;
    if (!shots.includes(this.chosen)) this.chosen = (stage && shots.find(astray)) ?? shots.at(-1) ?? null;
    plot($('console-face'), shown, this.chosen);
    $('help').hidden = shots.length > 0;
    const [main, more] = result(shown);
    const mode = this.mode();
    const run = runs?.find(({ stages }) => stages.includes(stage));
    $('console-title').textContent = run ? headline(run) : shots.length ? main : mode === 'walk' ? walkName() : t('title');
    $('walk').innerHTML = run ? walkTable(runs, run, stage) : '';
    document.body.classList.toggle('newcomer', mode === 'new');
    $('go').textContent = t(mode === 'new' ? 'learn' : range.shots.length || mode !== 'free' ? 'resume' : 'start');
    $('other').textContent = t({ new: 'shoot', lesson: 'learn.stop', walk: 'walk.stop', free: 'learn.again' }[mode]);
    $('fresh').hidden = !range.shots.length || mode === 'walk';
    $('drill').hidden = mode !== 'free';
    $('drill').textContent = this.again ? t(`walk.again.${this.again}`) : walkName();

    const lines = [];
    if (shots.length) {
      lines.push([t('shots', { n: s.count, distance: showDistance(shown.distance) }), more].filter(Boolean).join(' · '));
      if (s.center && !shown.plates) lines.push(t('center', apart(s.center)));
      if (burst(shots)) lines.push(burst(shots));
    }
    $('results').replaceChildren(...lines.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
    $('chosen').innerHTML = this.chosen ? `${picture(shown, this.chosen, false)}<p>${offset(this.chosen)}</p>` : '';
    $('shots').innerHTML = shots
      .map((shot) => `<li tabindex="-1" data-n="${shot.n}" class="${shot === this.chosen ? 'chosen' : ''}"><span>${shot.n}</span><b>${label(shot)}</b>${picture(shown, shot, true)}<span>${verdict(shot)}</span></li>`)
      .reverse()
      .join('');
  }
}
