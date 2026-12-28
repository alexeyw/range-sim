// Спусковой механизм и палец.
//
// Палец ведёт крючок: effort растёт от 0 до 1 за выбранное время нажатия.
// Сначала свободный ход с малым усилием, потом «стенка», где усилие быстро
// растёт до срыва. После выстрела крючок надо отпустить до точки возврата;
// если нажать сразу после неё, путь до «стенки» уже почти пройден.
//
// У пистолета с курком два хода. Курок взведён — короткий и лёгкий, крючок уже стоит сзади (restAt).
// Курок спущен — длинный и тяжёлый: палец сам отводит курок, это самовзвод.
//
// Мышь знает только «нажато» и «отпущено», поэтому ведёт палец сама игра. У контроллера курок
// сообщает своё положение: оно и есть положение пальца (target), темп задаёт живая рука.
const FOLLOW = 0.012; // с: палец чуть отстаёт от курка, чтобы ход не шёл ступеньками опроса
const FASTEST = 0.1; // с: быстрее этого палец весь ход не проходит

export class Trigger {
  constructor(single, releaseTime, double = null) {
    this.single = single;
    this.double = double;
    this.hammer = true; // курок взведён; у пистолетов с ударником курка нет
    this.releaseTime = releaseTime;
    this.effort = 0;
    this.cocked = true; // механизм взведён и готов к срыву
    this.force = 0;
    this.travel = 0;
  }

  // Каким ходом крючок идёт сейчас.
  get p() {
    return this.double && !this.hammer ? this.double : this.single;
  }

  // Ход крючка при данном усердии пальца.
  travelAt(effort) {
    const { wallShare: s, wallAt, breakAt, fullTravel, restAt = 0 } = this.p;
    if (effort <= s) return restAt + (effort / s) * (wallAt - restAt);
    if (effort <= 1) return wallAt + ((effort - s) / (1 - s)) * (breakAt - wallAt);
    return Math.min(fullTravel, breakAt + (effort - 1) * 0.02);
  }

  forceAt(effort) {
    const { wallShare: s, startForce, wallForce, breakForce, overtravelForce } = this.p;
    if (effort <= 0) return 0;
    if (!this.cocked) return overtravelForce * Math.min(1, effort / s);
    // Первые 5 % хода усилие нарастает от нуля: палец ложится на крючок.
    const touch = Math.min(1, effort / 0.05);
    if (effort <= s) return touch * (startForce + (effort / s) * (wallForce - startForce));
    return wallForce + ((effort - s) / (1 - s)) * (breakForce - wallForce);
  }

  // Что сейчас делает палец: free — без нажима, slack — свободный ход, cocking — ход, на
  // котором палец взводит курок, wall — стенка, broken — выстрел был, палец дожат, back — палец идёт
  // назад, ready — снова взведён.
  stage(pressed) {
    if (!this.cocked) return pressed ? 'broken' : 'back';
    if (this.effort <= 0) return 'free';
    if (!pressed) return 'ready';
    if (this.effort >= this.p.wallShare) return 'wall';
    return this.p === this.double ? 'cocking' : 'slack';
  }

  // Возвращает 'break', 'reset', 'wall' или null.
  step(dt, pressed, pullTime, live, target = null) {
    const before = this.effort;
    if (target !== null) {
      const most = dt / FASTEST;
      this.effort = before + Math.max(-most, Math.min(most, ((target - before) * dt) / FOLLOW));
    } else if (pressed) this.effort = Math.min(1.08, before + dt / pullTime);
    else this.effort = Math.max(0, before - dt / this.releaseTime);
    this.travel = this.travelAt(this.effort);

    let event = null;
    if (this.cocked) {
      if (pressed && before < this.p.wallShare && this.effort >= this.p.wallShare) event = 'wall';
      if (this.effort >= 1 && live) {
        this.cocked = this.hammer = false;
        event = 'break';
      } else if (this.effort >= 1) {
        this.effort = 1;
      }
    } else if ((!pressed || target !== null) && this.travel <= this.p.resetAt) {
      this.cocked = true;
      event = 'reset';
    }
    this.force = live || !this.cocked ? this.forceAt(this.effort) : Math.min(4, this.forceAt(this.effort));
    return event;
  }
}
