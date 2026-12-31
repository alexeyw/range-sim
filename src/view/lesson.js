// Обучение прямо на рубеже: шаг кончается, когда игрок сделал то, о чём просили.
import { t } from '../words/index.js';
import { write } from './keys.js';

export const STEPS = ['aim', 'sights', 'press', 'result', 'breath', 'done'];
const SWING = 0.06; // рад: столько надо поводить руками, пальцем это один-два взмаха
const BLACK = 0.1; // м: радиус чёрного круга ISSF
const STILL = 1; // с, которую прицел держится на чёрном
const READ = { aim: 3, sights: 7, result: 6, done: 14 }; // с: раньше карточка не уходит, иначе её не успеть прочитать
const DEEP = 0.35; // доля хода, после которой отпущенный спуск — это «рано»
const TRIES = 3; // выстрелов без задержки дыхания, после которых не настаиваем

export class Lesson {
  step = null;
  early = false; // отпустил спуск до выстрела
  #clock = 0;
  #done = 0; // сколько сделано из того, что просили
  #deep = false;

  start() {
    this.#enter(STEPS[0]);
  }

  stop() {
    this.step = null;
  }

  #enter(step) {
    Object.assign(this, { step, early: false });
    this.#clock = this.#done = 0;
    this.#deep = false;
  }

  #next() {
    this.#enter(STEPS[STEPS.indexOf(this.step) + 1] ?? null);
  }

  // Событие тира. holding — дыхание сейчас задержано.
  hear(type, holding) {
    const { step } = this;
    if (type === 'reset' && step === 'result') this.#done = 1;
    if (type !== 'shot') return;
    if (step === 'press' || step === 'result') this.#next();
    else if (step === 'breath' && (holding || ++this.#done >= TRIES)) this.#next();
  }

  // swing — на сколько за кадр повернулись руки, рад; off — от середины мишени до прицела, м,
  // null — пистолет опущен; effort — положение пальца на спуске.
  update(dt, { swing, off, effort }) {
    const { step } = this;
    if (!step) return;
    this.#clock += dt;
    if (step === 'aim') this.#done += swing / SWING;
    if (step === 'sights') this.#done = off !== null && off < BLACK ? this.#done + dt / STILL : 0;
    if (step === 'press') {
      if (effort > DEEP) {
        this.#deep = true;
        this.early = false;
      } else if (this.#deep && effort < 0.05) {
        this.#deep = false;
        this.early = true;
      }
    }
    if (step === 'done') this.#done = 1;
    if (step in READ && this.progress >= 1) this.#next();
  }

  // Сколько осталось до следующей карточки: от 0 до 1.
  get progress() {
    return Math.min(1, this.#done, this.#clock / READ[this.step]);
  }
}

// Что написать на карточке шага. blurred — игрок смотрит на мушку, и мишень от этого размыта;
// value — куда попал последний выстрел; borrowed — на какой дистанции висит учебный круг, если у игрока
// выбрано другое.
export function lessonCard({ step, early, progress }, { device, tilting, dot, blurred, value, borrowed }) {
  const n = STEPS.indexOf(step) + 1, all = STEPS.length - 1;
  const kind = step === 'sights' ? (dot ? 'dot' : 'iron') : step === 'result' ? 'text' : step === 'aim' && tilting ? 'tilt' : device;
  return {
    step,
    count: n > all ? '' : t('lesson.step', { n, all }),
    title: t(`lesson.${step}`),
    text: t(`lesson.${step}.${kind}`, { value }),
    note: early ? t('lesson.early') : step === 'sights' && blurred ? t('lesson.blur') : step === 'aim' && borrowed ? t('lesson.borrowed', { distance: borrowed }) : '',
    skip: device === 'touch' ? '' : t(`lesson.skip.${device}`),
    progress,
  };
}

// Карточка рядом с прицелом: шаг обучения или серия упражнения.
const PARTS = ['count', 'title', 'text', 'note', 'skip'];
export class Coach {
  constructor(root) {
    PARTS.forEach((part) => { this[part] = root.querySelector(part === 'title' ? 'h2' : `.${part}`); });
    this.bar = root.querySelector('u');
  }

  // null — карточки нет.
  draw(card) {
    const step = card?.step ?? null;
    if ((document.body.dataset.lesson ?? null) !== step) {
      if (step) document.body.dataset.lesson = step;
      else delete document.body.dataset.lesson;
    }
    if (!card) return;
    for (const part of PARTS) write(this[part], card[part]);
    this.bar.style.width = `${100 * (card.progress || 0)}%`;
  }
}
