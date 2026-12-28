// Следит, успевает ли видеокарта. Не успевает — убавляет точки в кадре; если и на самой грубой картинке
// не стало быстрее (скажем, браузер сам держит 30 кадров ради батареи), возвращает прежнюю чёткость.
const SPAN = 700; // мс: за столько времени берём середину, поэтому одиночные запинки не в счёт
const PATIENCE = 2; // столько медленных отрезков прощаем: могла помешать другая программа
const SLOW = 22; // мс на кадр: медленнее 45 кадров в секунду
const FLOOR = 0.5; // грубее картинку не делаем: точек на пиксель страницы

export class Pace {
  #times = [];
  #sum = 0;
  #slow = 0; // сколько медленных отрезков подряд
  #before = null; // с чего началось торможение
  #settled = false;

  // ms — время с прошлого кадра, ratio — сколько сейчас точек на пиксель страницы.
  // Возвращает новое число точек, если его пора сменить.
  next(ms, ratio) {
    if (this.#settled) return undefined;
    this.#times.push(ms);
    this.#sum += ms;
    if (this.#sum < SPAN || this.#times.length < 5) return undefined;
    const usual = this.#times.sort((a, b) => a - b)[this.#times.length >> 1];
    this.#times = [];
    this.#sum = 0;
    if (usual < SLOW) {
      this.#slow = 0;
      return undefined;
    }
    if (++this.#slow === 1) this.#before = { usual, ratio };
    if (this.#slow <= PATIENCE) return undefined;
    if (ratio > FLOOR) return Math.max(FLOOR, ratio * (usual > 40 ? 0.6 : 0.75));
    this.#settled = true;
    return usual > this.#before.usual * 0.9 ? this.#before.ratio : undefined;
  }
}
