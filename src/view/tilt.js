// Наклон телефона: куда повёрнута его спинка, туда смотрит пистолет.
// Браузеры отдают углы с точностью до 0,1° и только страницам на https.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, k, b, n) => a.map((v, i) => v * k + b[i] * n);

// Углы датчика, градусы → направления спинки, правой и верхней стороны картинки в осях земли.
// turned — на сколько градусов повёрнут экран. Матрица из стандарта: Rz(alpha)·Rx(beta)·Ry(gamma).
export function attitude({ alpha, beta, gamma }, turned = 0) {
  const [a, b, g, s] = [alpha, beta, gamma, turned].map((v) => (v * Math.PI) / 180);
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  const x = [ca * cg - sa * sb * sg, cg * sa + ca * sb * sg, -cb * sg];
  const y = [-cb * sa, ca * cb, sb];
  const z = [cg * sa * sb + ca * sg, sa * sg - ca * cg * sb, cb * cg];
  return { ahead: z.map((v) => -v), right: mix(x, Math.cos(s), y, -Math.sin(s)), up: mix(x, Math.sin(s), y, Math.cos(s)), turned };
}

// На сколько телефон повернулся от положения from, рад: вправо и вверх.
export function between(from, to) {
  const x = dot(to.ahead, from.right), y = dot(to.ahead, from.up), z = dot(to.ahead, from.ahead);
  return { x: Math.atan2(x, z), y: Math.atan2(y, Math.hypot(x, z)) };
}

const RETURN = 0.35; // с: отдача сбила наводку, а телефон остался на месте — за столько руки к нему возвращаются

export class Tilt {
  gain = 0.5; // на сколько поворачивается пистолет, когда телефон повернулся на единицу
  now = null;
  #from = null; // положение телефона и наводка, от которых считаем
  #base = { x: 0, y: 0 };
  #goal = { x: 0, y: 0 };
  #listening = false;

  // Вызывать прямо из нажатия: iPhone спрашивает разрешение только так. Отвечает, пошли ли данные.
  async start() {
    const Sensor = window.DeviceOrientationEvent;
    if (!Sensor) return false;
    if (Sensor.requestPermission && (await Sensor.requestPermission().catch(() => 'denied')) !== 'granted') return false;
    if (!this.#listening) {
      this.#listening = true;
      window.addEventListener('deviceorientation', (e) => {
        if (e.beta !== null) this.now = attitude(e, screen.orientation?.angle ?? window.orientation ?? 0);
      });
    }
    for (let i = 0; i < 20 && !this.now; i++) await new Promise((r) => setTimeout(r, 50));
    return Boolean(this.now);
  }

  // Нынешнее положение телефона отныне значит такую наводку.
  hold({ x, y }) {
    this.#from = this.now;
    this.#base = { x, y };
    this.#goal = { x, y };
  }

  // Палец поправил наводку, телефон ни при чём.
  shift({ x, y }) {
    for (const p of [this.#base, this.#goal]) {
      p.x += x;
      p.y += y;
    }
  }

  // На сколько повернуть руки за кадр, чтобы они шли за телефоном.
  follow(aim, dt) {
    if (this.now.turned !== this.#from.turned) this.hold(this.#goal); // экран перевернулся
    const turn = between(this.#from, this.now);
    const goal = { x: this.#base.x + this.gain * turn.x, y: this.#base.y + this.gain * turn.y };
    const left = Math.exp(-dt / RETURN);
    const step = (axis) => goal[axis] + (aim[axis] - this.#goal[axis]) * left - aim[axis];
    const by = { x: step('x'), y: step('y') };
    this.#goal = goal;
    return by;
  }
}
