// Контроллер: Xbox и любой другой, который браузер отдаёт в стандартной раскладке.
// Курок RT — палец на спуске: сколько выжал рукой, столько прошёл крючок.
const BUTTONS = { a: 0, b: 1, x: 2, y: 3, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 };
const LT = 6, RT = 7;

const DEAD = 0.12; // стик в покое не стоит ровно в нуле
const FINE = 0.03, FAST = 0.8; // рад/с: у центра стика и добавка на краю
// Срыв чуть раньше упора: до самого конца курок дожимается не у всех контроллеров.
export const TOUCH = 0.03;
const BREAK = 0.86;

// Отклонение стика → скорость наводки, рад/с. У центра она мала: там поправляют мушку.
export function stickSpeed(x, y) {
  const size = Math.hypot(x, y);
  if (size <= DEAD) return { x: 0, y: 0 };
  const k = Math.min(1, (size - DEAD) / (1 - DEAD));
  const speed = FINE * k + FAST * k ** 3;
  return { x: (x / size) * speed, y: (-y / size) * speed }; // у контроллера ось y смотрит вниз
}

// Положение курка → положение пальца для Range.squeeze: 1 — срыв, до 1,08 — дожат.
export function squeezeAt(value) {
  if (value <= TOUCH) return 0;
  return Math.min(1.08, (value - TOUCH) / (BREAK - TOUCH));
}

// Куда толкают крестовину или левый стик в меню: up, down, left, right или null. last — куда толкали только что:
// у порога и на диагонали рамка не должна прыгать туда-сюда.
export function pushed(held, [x = 0, y = 0], last = null) {
  const key = ['up', 'down', 'left', 'right'].find((side) => held.has(side));
  if (key) return key;
  if (Math.max(Math.abs(x), Math.abs(y)) < (last ? 0.35 : 0.55)) return null;
  const upright = last ? (last === 'up' || last === 'down' ? 1.4 : 0.7) : 1;
  if (Math.abs(y) * upright > Math.abs(x)) return y > 0 ? 'down' : 'up';
  return x > 0 ? 'right' : 'left';
}

// Отдача и щелчки в ладонях: длительность, мс, и сила моторов — тяжёлого, лёгкого, под курком.
const RUMBLE = {
  shot: [130, 1, 0.8, 0.9],
  wall: [20, 0, 0.12, 0.25],
  reset: [25, 0, 0.35, 0.5],
  locked: [45, 0.5, 0.3, 0],
  magazineOut: [35, 0.15, 0.3, 0],
  magazineIn: [55, 0.6, 0.4, 0],
  slideForward: [50, 0.7, 0.4, 0],
};

export class Pad {
  // source отдаёт список контроллеров; в тестах его подменяют.
  constructor(source = () => navigator.getGamepads?.() ?? []) {
    this.source = source;
    this.held = new Set();
    this.device = null;
    this.push = null;
  }

  // Что сейчас делают руки; null — контроллера нет. Кнопки в pressed появляются один раз на нажатие.
  // by переводит положение курка в положение пальца.
  read(by = squeezeAt) {
    const all = [...this.source()].filter((p) => p?.connected && p.buttons.length > RT);
    // Если их несколько, слушаем тот, на котором последним что-то нажали.
    const busy = (p) => p.buttons.some((b) => b.value > 0.3);
    this.device = all.find(busy) ?? all.find((p) => p.index === this.device?.index) ?? all[0] ?? null;
    const pad = this.device;
    if (!pad) {
      this.held.clear();
      this.push = null;
      return null;
    }
    const pressed = new Set();
    for (const [name, i] of Object.entries(BUTTONS)) {
      const down = Boolean(pad.buttons[i]?.pressed);
      if (down && !this.held.has(name)) pressed.add(name);
      if (down) this.held.add(name);
      else this.held.delete(name);
    }
    // Наводить можно любым стиком: левым удобно, когда правая рука занята курком.
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
    const left = stickSpeed(lx, ly), right = stickSpeed(rx, ry);
    const turn = { x: left.x + right.x, y: left.y + right.y };
    this.push = pushed(this.held, [lx, ly], this.push);
    const scroll = Math.abs(ry) > DEAD ? ry : 0;
    const squeeze = by(pad.buttons[RT].value);
    const breath = pad.buttons[LT].value > 0.3;
    return { turn, squeeze, breath, pressed, push: this.push, scroll, active: Boolean(pressed.size || squeeze || breath || turn.x || turn.y) };
  }

  rumble(kind) {
    const motor = this.device?.vibrationActuator;
    if (!motor?.playEffect || !RUMBLE[kind]) return;
    const [duration, strongMagnitude, weakMagnitude, rightTrigger] = RUMBLE[kind];
    const play = (effect, more) => motor.playEffect(effect, { startDelay: 0, duration, strongMagnitude, weakMagnitude, ...more });
    // Мотор под курком есть не у всех контроллеров и не во всех браузерах.
    const byTrigger = motor.effects?.includes('trigger-rumble');
    Promise.resolve(byTrigger ? play('trigger-rumble', { leftTrigger: 0, rightTrigger }) : play('dual-rumble')).catch(() => {});
  }
}
