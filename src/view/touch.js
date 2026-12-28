// Пальцы на экране: левый ведёт прицел, правый тянет спуск вниз — сколько провёл, столько прошёл крючок.
const SLIP = 4; // точек страницы: палец, просто положенный на экран, ещё не жмёт
const TRAVEL = 84; // точек до срыва, на экране это примерно 13 мм [допущение]
const PINNED = 1.08; // дожат до упора, как у Range.squeeze
const FINE = 0.00022, FAST = 4; // рад на точку при медленном движении и во сколько раз больше при быстром

// Сдвиг пальца за кадр → поворот рук, рад. Медленно — точно, быстро — размашисто.
export function dragTurn(x, y, dt) {
  const gain = FINE * Math.min(FAST, 1 + (Math.hypot(x, y) / dt / 500) ** 1.3);
  return { x: x * gain || 0, y: -y * gain || 0 }; // у экрана ось y смотрит вниз
}

// Палец на спуске: 0 — отпущен, 1 — срыв.
export class Pull {
  position = 0;
  #from = null;

  down(y) {
    this.#from = y;
  }

  move(y) {
    if (this.#from === null) return;
    // Палец ушёл дальше упора или выше начала — отсчёт едет за ним, иначе обратный ход начинался бы с пустоты.
    this.#from = Math.min(y, Math.max(this.#from, y - SLIP - TRAVEL * PINNED));
    this.position = Math.max(0, (y - this.#from - SLIP) / TRAVEL);
  }

  up() {
    this.#from = null;
    this.position = 0;
  }
}

export class Touch {
  breath = false; // дыхание задержано: оба больших пальца заняты, поэтому кнопка не удерживается
  #pull = new Pull();
  #moved = { x: 0, y: 0 };
  #pressed = new Set();
  #aiming = null; // палец на прицеле: { id, x, y }
  #pulling = null; // номер пальца на спуске

  constructor(root) {
    this.root = root;
    // Без этого Safari листает назад от края экрана и приближает страницу двойным касанием.
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'breath') this.breath = !this.breath;
      else if (act) this.#pressed.add(act);
      else if (e.target.closest('.pull')) {
        if (this.#pulling !== null) return;
        this.#pulling = e.pointerId;
        this.#pull.down(e.clientY);
      } else this.#aiming ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    root.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.#pulling) this.#pull.move(e.clientY);
      if (e.pointerId !== this.#aiming?.id) return;
      this.#moved.x += e.clientX - this.#aiming.x;
      this.#moved.y += e.clientY - this.#aiming.y;
      Object.assign(this.#aiming, { x: e.clientX, y: e.clientY });
    });
    for (const type of ['pointerup', 'pointercancel']) {
      root.addEventListener(type, (e) => {
        if (e.pointerId === this.#aiming?.id) this.#aiming = null;
        if (e.pointerId !== this.#pulling) return;
        this.#pulling = null;
        this.#pull.up();
      });
    }
  }

  // Что сделали пальцы с прошлого кадра; кнопки в pressed появляются один раз на нажатие.
  read(dt) {
    const input = { turn: dragTurn(this.#moved.x, this.#moved.y, dt), squeeze: this.#pull.position, breath: this.breath, pressed: this.#pressed };
    this.#moved = { x: 0, y: 0 };
    this.#pressed = new Set();
    return input;
  }

  clear() {
    this.#pull.up();
    this.#aiming = this.#pulling = null;
    this.breath = false;
    this.read(1);
  }

  // Подсветка кнопок, которые сейчас включены.
  show(states) {
    for (const [act, on] of Object.entries(states)) {
      const button = this.root.querySelector(`[data-act=${act}]`);
      if (button.ariaPressed !== String(on)) button.ariaPressed = on;
    }
  }
}

// Щелчки и отдача в ладонях, мс. Safari вибрацию страницам не отдаёт, там просто тишина.
const BUZZ = { shot: 45, wall: 6, reset: 12, locked: 20, magazineOut: 12, magazineIn: 25 };
export const buzz = (kind) => { if (BUZZ[kind]) navigator.vibrate?.(BUZZ[kind]); };
