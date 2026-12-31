// Индикатор спуска: слева крючок и палец сбоку, справа усилие по ходу крючка.
import { showForce, t } from '../words/index.js';

const STAGES = {
  away: '#a9a69d',
  free: '#a9a69d',
  slack: '#6fa8d8',
  cocking: '#6fa8d8',
  wall: '#e0a33a',
  broken: '#e5573f',
  back: '#e5573f',
  ready: '#4f9d69',
};
const LEAST = 32; // Н: верх шкалы у обычного спуска; самовзвод тяжелее, шкала растёт

export class FingerPanel {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('canvas');
    this.stage = root.querySelector('strong');
    this.force = root.querySelector('span');
    this.top = LEAST;
  }

  draw(range) {
    const { trigger } = range;
    const p = trigger.p;
    this.top = Math.max(LEAST, p.breakForce * 1.15);
    const id = range.lowered || range.change ? 'away' : trigger.stage(range.pressed);
    const color = STAGES[id];
    this.stage.textContent = t(`stage.${id}`);
    this.stage.style.color = color;
    this.force.textContent = showForce(trigger.force);

    const dpr = window.devicePixelRatio;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w) return;
    if (this.canvas.width !== Math.round(w * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.#side(ctx, trigger.travel / p.fullTravel, id, color, h);
    this.#curve(ctx, trigger, p, color, { x: 98, y: 8, w: w - 106, h: h - 26 });
  }

  // Вид сбоку: ствол влево, палец тянет крючок вправо.
  #side(ctx, pull, id, color, h) {
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#5b5f66';
    ctx.lineWidth = 5;
    ctx.beginPath(); // рамка и скоба
    ctx.moveTo(4, 14);
    ctx.lineTo(82, 14);
    ctx.moveTo(10, 14);
    ctx.lineTo(13, h - 24);
    ctx.quadraticCurveTo(15, h - 13, 27, h - 13);
    ctx.lineTo(66, h - 13);
    ctx.quadraticCurveTo(76, h - 14, 78, h - 30);
    ctx.lineTo(80, 14);
    ctx.stroke();

    const tip = 34 + 26 * pull; // конец крючка
    ctx.strokeStyle = '#d5d2ca';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(50, 18);
    ctx.quadraticCurveTo(tip + 14, 44, tip, 74);
    ctx.stroke();

    // Подушечка пальца прижата к крючку; без нажима стоит чуть впереди.
    const rest = id === 'away' ? -13 : id === 'free' ? -3 : 0;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(tip - 6 + rest + 4 * pull, 52, 10, 13, 0.12, 0, 2 * Math.PI);
    ctx.fill();
  }

  #curve(ctx, trigger, p, color, box) {
    const X = (travel) => box.x + (travel / p.fullTravel) * box.w;
    const Y = (force) => box.y + box.h - (force / this.top) * box.h;
    const breakX = X(p.breakAt);
    const rest = p.restAt ?? 0; // где крючок стоит без нажима

    // Профиль усилия взведённого спуска, от касания до срыва.
    const path = (until) => {
      ctx.beginPath();
      ctx.moveTo(X(rest), Y(0));
      ctx.lineTo(X(rest), Y(p.startForce));
      if (until <= p.wallAt) {
        ctx.lineTo(X(until), Y(p.startForce + ((until - rest) / (p.wallAt - rest)) * (p.wallForce - p.startForce)));
      } else {
        ctx.lineTo(X(p.wallAt), Y(p.wallForce));
        const k = Math.min(1, (until - p.wallAt) / (p.breakAt - p.wallAt));
        ctx.lineTo(X(Math.min(until, p.breakAt)), Y(p.wallForce + k * (p.breakForce - p.wallForce)));
      }
    };
    if (trigger.cocked && trigger.travel > rest) {
      path(trigger.travel);
      ctx.lineTo(X(trigger.travel), Y(0));
      ctx.closePath();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    path(p.breakAt);
    ctx.strokeStyle = trigger.cocked ? '#d5d2ca' : '#5b5f66';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = '#5b5f66';
    ctx.beginPath();
    ctx.moveTo(box.x, Y(0));
    ctx.lineTo(box.x + box.w, Y(0));
    ctx.stroke();
    // Черта срыва, а после выстрела — точка возврата, до которой надо отпустить.
    const mark = trigger.cocked ? breakX : X(p.resetAt);
    ctx.strokeStyle = trigger.cocked ? '#e5573f' : '#4f9d69';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(mark, box.y);
    ctx.lineTo(mark, Y(0));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#c9c6bd';
    ctx.font = '11px -apple-system, "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(t('curve.travel'), box.x, Y(0) + 4);
    ctx.textAlign = trigger.cocked ? 'right' : 'center';
    ctx.fillText(t(trigger.cocked ? 'curve.break' : 'curve.reset'), trigger.cocked ? box.x + box.w : mark, Y(0) + 4);

    ctx.fillStyle = color;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(X(trigger.travel), Y(trigger.force), 5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}
