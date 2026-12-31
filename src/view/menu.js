// Меню с контроллера. Рамка идёт туда, куда толкнули крестовину или левый стик. A нажимает кнопку и ставит
// галочку, а список и ползунок берёт в руки: дальше крестовина меняет значение, A оставляет его. B — назад.
const LATER = 0.4, AGAIN = 0.09; // удержание: через сколько секунд шаги пойдут сами и как часто

// Шаги меню: сразу по толчку, а если держат — подряд.
export class Steps {
  last = null;
  wait = 0;

  next(push, dt) {
    if (push !== this.last) {
      this.hold(push);
      return push;
    }
    if (!push || (this.wait -= dt) > 0) return null;
    this.wait = AGAIN;
    return push;
  }

  // Толчок уже был: этот не считается, пока не отпустят или не додержат.
  hold(push) {
    this.last = push;
    this.wait = LATER;
  }
}

// Прямоугольник вдоль толчка (from, to) и поперёк (side, end): дальше все стороны считаются одинаково.
const turned = ({ left, right, top, bottom }, push) => ({
  down: { from: top, to: bottom, side: left, end: right },
  up: { from: -bottom, to: -top, side: left, end: right },
  right: { from: left, to: right, side: top, end: bottom },
  left: { from: -right, to: -left, side: top, end: bottom },
}[push]);

// Номер ближайшего прямоугольника в сторону толчка или −1. Стоящий сбоку проигрывает тому, что напротив; вбок
// уступка меньше: столбцы разной высоты, и соседний важнее дальнего, даже если в нём напротив пусто.
// Вверх и вниз в чужой столбец (column) не сворачиваем: край списка — это край.
export function nearest(here, boxes, push) {
  const a = turned(here, push), across = push === 'left' || push === 'right';
  let best = -1, least = Infinity;
  boxes.forEach((box, i) => {
    const b = turned(box, push);
    if (b.from < a.to - 2) return;
    const aside = Math.max(0, b.side - a.end, a.side - b.end);
    if (!across && aside && box.column !== here.column) return;
    const far = b.from - a.to + (across ? 1 : 2) * aside + 0.01 * Math.abs(b.side - a.side);
    if (far < least) [best, least] = [i, far];
  });
  return best;
}

const frameOf = (item) => item.closest('label') ?? item;
const boxOf = (item) => {
  const { left, right, top, bottom } = frameOf(item).getBoundingClientRect();
  return { left, right, top, bottom, column: item.closest('.face, .side, form') };
};
// По этому узнаём ту же строку, когда меню перерисовали.
const keyOf = (item) => item.id || item.name || JSON.stringify(item.dataset);

export class Menu {
  // home — главная кнопка: с неё начинают и на неё возвращаются.
  constructor(root, home) {
    Object.assign(this, { root, home, key: '', held: null, steps: new Steps() });
    this.sheet = root.querySelector('.sheet');
    this.list = Object.assign(document.createElement('ul'), { id: 'picker', hidden: true });
    root.append(this.list);
    document.addEventListener('pointerdown', () => this.drop(), { capture: true });
  }

  items() {
    const shots = this.root.querySelector('#shots'), frame = shots.getBoundingClientRect(), inside = shots.contains(document.activeElement);
    return [...this.root.querySelectorAll('button, select, input, #shots li')].filter((item) => {
      if (item.disabled || !item.getClientRects().length) return false;
      if (!shots.contains(item) || inside) return true;
      const { top, bottom } = item.getBoundingClientRect(); // прокрученные строки списка со стороны не видны
      return bottom > frame.top && top < frame.bottom;
    });
  }

  at(items = this.items()) {
    const now = document.activeElement;
    return items.includes(now) ? now : items.find((item) => keyOf(item) === this.key) ?? items.find((item) => item === this.home) ?? items[0];
  }

  go(item) {
    this.key = keyOf(item);
    item.focus({ preventScroll: true });
    const now = this.at(); // строку списка при этом могли перерисовать
    frameOf(now).scrollIntoView({ block: 'nearest' });
  }

  // Меню открылось или за него взялись контроллером: начинаем с главной кнопки, где бы ни щёлкали мышью. push — куда стик отклонён уже сейчас: это ещё не шаг.
  enter(push) {
    this.drop();
    this.steps.hold(push);
    this.go(this.home);
  }

  // Кадр меню. Возвращает true, если B нажали на главной кнопке: дальше назад — только на рубеж.
  update({ push, pressed, scroll }, dt) {
    const step = this.steps.next(push, dt);
    if (scroll) this.sheet.scrollTop += scroll * 900 * dt;
    if (this.held) return this.adjust(step, pressed);
    const items = this.items(), at = this.at(items);
    if (pressed.has('b')) {
      if (at === this.home || this.home.disabled) return true;
      this.go(this.home);
    } else if (pressed.has('a')) this.take(at);
    else if (step) {
      const i = nearest(boxOf(at), items.map(boxOf), step);
      this.go(items[i] ?? at);
    } else if (at !== document.activeElement) this.go(at);
    return false;
  }

  take(item) {
    if (item.matches('button, [type=checkbox]')) item.click();
    else if (item.matches('select, [type=range]')) {
      this.held = item;
      frameOf(item).classList.add('held');
      if (item.matches('select')) this.unfold(item);
    }
  }

  // Раскрыть настоящий список браузер даёт только щелчку, поэтому рисуем свой.
  unfold(select) {
    this.list.replaceChildren(...[...select.options].map((option) => Object.assign(document.createElement('li'), { textContent: option.text, className: option.disabled ? 'off' : '' })));
    this.list.hidden = false;
    this.mark(select.selectedIndex);
    const { left, top, bottom, width } = select.getBoundingClientRect(), { innerWidth, innerHeight } = window;
    this.list.style.minWidth = `${width}px`;
    const below = bottom + this.list.offsetHeight + 12 < innerHeight;
    this.list.style.left = `${Math.max(8, Math.min(left, innerWidth - this.list.offsetWidth - 8))}px`;
    this.list.style.top = `${below ? bottom + 4 : Math.max(8, top - this.list.offsetHeight - 4)}px`;
  }

  mark(index) {
    this.index = index;
    [...this.list.children].forEach((li, i) => li.classList.toggle('on', i === index));
    this.list.children[index]?.scrollIntoView({ block: 'nearest' });
  }

  adjust(step, pressed) {
    const { held } = this;
    if (pressed.has('b')) this.drop();
    else if (held.matches('select')) {
      if (pressed.has('a')) {
        const { index } = this, changed = index !== held.selectedIndex;
        this.drop();
        if (changed) {
          held.selectedIndex = index;
          tell(held);
        }
      } else if (step === 'up' || step === 'down') {
        const by = step === 'up' ? -1 : 1;
        let i = this.index + by;
        while (held.options[i]?.disabled) i += by;
        if (held.options[i]) this.mark(i);
      }
    } else if (pressed.has('a') || step === 'up' || step === 'down') {
      this.drop();
      if (step) this.go(this.items()[nearest(boxOf(held), this.items().map(boxOf), step)] ?? held);
    } else if (step) {
      step === 'right' ? held.stepUp() : held.stepDown();
      tell(held);
    }
    return false;
  }

  drop() {
    if (!this.held) return;
    frameOf(this.held).classList.remove('held');
    this.held = null;
    this.list.hidden = true;
  }
}
const tell = (field) => field.dispatchEvent(new Event('input', { bubbles: true }));
