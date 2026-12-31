// Курок DualSense: упирается в «стенку» и проваливается на срыве.
//
// Обычный доступ к контроллеру (Gamepad API) усилием на курке не управляет, поэтому игра говорит с ним
// напрямую, через WebHID. Он есть в Chrome, Edge и Opera; разрешение даёт игрок в окне браузера.
//
// Раскладка байтов: ядро Linux (hid-playstation.c) и SDL (SDL_hidapi_ps5.c). Эффекты курка — описание
// Nielk1, gist.github.com/Nielk1/6d54cc2c00d2201ccb8c2720ad7538db. Где лежит состояние курка — DualSense-Windows.
import { squeezeAt, TOUCH } from './gamepad.js';

const SONY = 0x054c, MODELS = [0x0ce6, 0x0df2]; // обычный и Edge
export const isDualSense = (id = '') => /054c.*(0ce6|0df2)|dualsense/i.test(id);

// ——— Эффекты: 11 байт, первый — вид. Ход курка поделён на десять зон, сила — от 1 до 8 ———
const effect = (...bytes) => Uint8Array.from({ length: 11 }, (_, i) => bytes[i] ?? 0);
export const FREE = effect(0x05);

// Стенка от зоны start до зоны end, дальше курок проваливается.
export function wall(start, end, strength) {
  const zones = (1 << start) | (1 << end);
  return effect(0x25, zones & 255, zones >> 8, strength - 1);
}

// Своя сила в каждой зоне; 0 — курок идёт свободно.
export function slope(strengths) {
  let zones = 0, forces = 0;
  strengths.forEach((s, i) => {
    if (!s) return;
    zones |= 1 << i;
    forces |= (s - 1) << (3 * i); // по три бита на зону
  });
  return effect(0x21, zones & 255, zones >> 8, forces & 255, (forces >> 8) & 255, (forces >> 16) & 255, forces >> 24);
}

// Курок дрожит под пальцем одинаково на всём ходу.
export function pulse(strength, hertz) {
  const bytes = slope(Array(10).fill(strength));
  bytes[0] = 0x26;
  bytes[9] = hertz;
  return bytes;
}

// Возврат: спуск снова взведён, и в палец отдаёт маленький щелчок. Щёлкаем самим курком: вибрацию браузера
// DualSense получает не везде. В Chrome 159 для Windows её нет (raw_input_gamepad_device_win.cc,
// SupportsVibration). Сила, частота и длина — на глаз. [допущение]
export const CLICK = pulse(6, 30);
export const CLICK_MS = 40;

// Ступеней всего восемь, и ньютонов производитель не называет: сравнивать пистолеты между собой можно,
// а равнять с настоящим спуском нельзя. [допущение]
const STEP = 26 / 6; // Н на ступень для стенки: обычному спуску — шестая
const LONG_STEP = 53 / 8; // для самовзвода: самому тяжёлому — последняя
const clamp = (v, least, most) => Math.max(least, Math.min(most, v));

// Каким должен быть курок при таком спуске: { effect, wall, snap — где на ходу курка стенка и срыв, share }.
// Курок контроллера повторяет ход спускового крючка целиком, от покоя до упора.
export function feelOf(p, long = false) {
  const { restAt = 0, wallAt, breakAt, fullTravel, wallShare: share, startForce, wallForce, breakForce } = p;
  const place = (x) => (x - restAt) / (fullTravel - restAt);
  if (long) {
    // Самовзвод: усилие растёт до самого срыва, отдельной стенки нет.
    const end = clamp(Math.floor(place(breakAt) * 10), 2, 9), from = place(wallAt);
    const strengths = Array.from({ length: 10 }, (_, i) => {
      const x = (i + 0.5) / 10;
      const force = x < from ? startForce + (x / from) * (wallForce - startForce) : breakForce;
      return i < end ? clamp(Math.round(force / LONG_STEP), 1, 8) : 0;
    });
    return { effect: slope(strengths), wall: from, snap: end / 10 + 0.02, share };
  }
  const start = clamp(Math.floor(place(wallAt) * 10), 2, 7), end = clamp(Math.floor(place(breakAt) * 10), start + 1, 8);
  return { effect: wall(start, end, clamp(Math.round(breakForce / STEP), 1, 8)), wall: start / 10, snap: end / 10 + 0.05, share, steps: true };
}

// Идёт очередь: курок дрожит с её темпом. Чтобы не прервать её дрожью, отпускать надо заметнее, на LOOSE.
const LOOSE = 0.1;
const tremble = ({ lockTime, recoil }) => pulse(8, Math.round(1 / (lockTime + recoil.slideBackTime + recoil.slideForwardTime)));

// Есть ли сейчас что чувствовать пальцу: опущен, без магазина или затвор на задержке — спуск пустой.
export function feelNow(range) {
  if (range.away || range.slide.locked) return null;
  // Сразу после выстрела курок ещё спущен, но затвор вот-вот его взведёт: самовзвода тут уже не будет.
  const { single, double, hammer, cocked } = range.trigger;
  if (range.bursting) return { ...feelOf(single), effect: tremble(range.pistol), trembles: true };
  return double && !hammer && cocked ? feelOf(double, true) : feelOf(single);
}

// Положение курка → положение пальца, как squeezeAt, но стенка и срыв там, где их чувствует рука.
export function squeezeBy({ wall: from, snap, share }, value) {
  if (value <= TOUCH) return 0;
  if (value < from) return (share * (value - TOUCH)) / (from - TOUCH);
  if (value < snap) return share + ((1 - share) * (value - from)) / (snap - from);
  return 1 + (0.08 * (value - snap)) / (1 - snap);
}

// ——— Отчёты ———
function crc32(bytes) {
  let crc = ~0;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

// Трогаем только правый курок: моторы, подсветка и звук остаются за браузером и системой.
export function report(bytes, bluetooth, turn = 0) {
  const state = new Uint8Array(47);
  state[0] = 0x04; // «меняю правый курок»
  state.set(bytes, 10);
  if (!bluetooth) return { id: 0x02, data: state };
  const data = new Uint8Array(77);
  data[0] = (turn & 15) << 4;
  data[1] = 0x10;
  data.set(state, 2);
  new DataView(data.buffer).setUint32(73, crc32([0xa2, 0x31, ...data.subarray(0, 73)]), true);
  return { id: 0x31, data };
}

const overAir = (device) => device.collections.some((c) => c.inputReports?.some((r) => r.reportId === 0x31));
const same = (a, b) => a.every((v, i) => v === b[i]);

export class Resistance {
  device = null;
  feel = null; // что сейчас на курке
  stage = 0; // что о курке говорит сам контроллер: 0 — до стенки, 1 — в стенке, 2 — сорвался
  trusted = false; // этим словам верим, только когда они хоть раз сошлись с положением курка
  changed = () => {}; // зовём, когда упор появился или пропал
  wanted = false; // игрок включил упор; контроллер при этом может быть и не подключён
  #sent = null;
  #turn = 0;
  #seen = 0;
  #clicking = null; // таймер щелчка
  #deaf = false; // пока курок дрожит, контроллер говорит о дрожи, а не о стенке

  constructor(hid = globalThis.navigator?.hid) {
    this.hid = hid;
    // Контроллер уснул или выдернули провод; вернётся — откроем снова.
    hid?.addEventListener('disconnect', ({ device }) => { if (device === this.device) this.#forget(); });
    hid?.addEventListener('connect', () => { if (this.wanted) this.open(); });
  }

  get on() {
    return Boolean(this.device);
  }

  // ask — можно ли спросить разрешение. Ответ: on, off (игрок отказался или спрашивать нельзя),
  // mouse (браузер спрашивает только после щелчка), failed (контроллер не открылся).
  async open(ask = false) {
    this.wanted = true;
    if (this.on) return 'on';
    if (!this.hid) return 'off';
    const ours = (d) => d.vendorId === SONY && MODELS.includes(d.productId) && d.collections.some((c) => c.usagePage === 1 && c.usage === 5);
    try {
      let device = (await this.hid.getDevices()).find(ours);
      if (!device && ask) {
        const filters = MODELS.map((productId) => ({ vendorId: SONY, productId, usagePage: 1, usage: 5 }));
        device = (await this.hid.requestDevice({ filters })).find(ours);
      }
      if (!device || !this.wanted) return 'off';
      if (!device.opened) await device.open();
      if (this.device !== device) device.addEventListener('inputreport', this.#listen);
      this.device = device;
      this.#sent = null;
      this.changed();
      return 'on';
    } catch (e) {
      return e.name === 'SecurityError' ? 'mouse' : 'failed';
    }
  }

  async close() {
    this.wanted = false;
    const { device } = this;
    if (!device) return;
    this.set(null);
    this.#forget();
    await device.close().catch(() => {});
  }

  #forget() {
    this.device?.removeEventListener('inputreport', this.#listen);
    this.#hush();
    this.#deaf = false;
    Object.assign(this, { device: null, feel: null, stage: 0, trusted: false });
    this.changed();
  }

  #listen = ({ reportId, data }) => {
    const at = reportId === 0x31 ? 1 : 0;
    if (data.byteLength > 41 + at) this.hear(data.getUint8(41 + at) >> 4, data.getUint8(5 + at) / 255);
  };

  // Верим, когда увидели весь путь: до стенки, стенка, срыв — и каждый там, где мы его поставили.
  hear(stage, value) {
    const { feel } = this;
    if (!feel?.steps) return;
    // После щелчка и очереди ждём, пока контроллер скажет «до стенки»: до этого слова ещё о дрожи.
    if (this.#deaf && (this.#clicking || feel.trembles || stage)) return;
    this.#deaf = false;
    const near = (x) => Math.abs(value - x) < 0.2;
    if (stage !== this.stage) {
      if (stage === 1 && this.stage === 0 && near(feel.wall)) this.#seen = 1;
      else if (stage === 2 && this.stage === 1 && this.#seen && value > feel.wall) this.trusted = true;
      this.stage = stage;
    }
    if (stage < 2 && value > 0.97 || stage > 0 && value < TOUCH || stage > 2) this.trusted = false;
    if (!stage || !this.trusted && value < TOUCH) this.#seen = 0;
  }

  // Что поставить на курок; null — ничего.
  set(feel) {
    if (!this.device) return;
    this.feel = feel;
    if (feel && this.#clicking) return; // щелчок доиграет, и стенка вернётся сама
    this.#hush();
    if (feel?.trembles) this.#deaf = true;
    this.#send(feel?.effect ?? FREE);
  }

  // Щёлкнуть в палец. false — щёлкать нечем: упора сейчас нет.
  click() {
    if (!this.device || !this.feel) return false;
    this.#hush();
    this.#send(CLICK);
    this.#deaf = true;
    this.#clicking = setTimeout(() => {
      this.#clicking = null;
      this.set(this.feel);
    }, CLICK_MS);
    return true;
  }

  #hush() {
    clearTimeout(this.#clicking);
    this.#clicking = null;
  }

  // Шлём, только когда поменялось.
  #send(bytes) {
    if (this.#sent && same(bytes, this.#sent)) return;
    this.#sent = bytes;
    this.#seen = 0;
    const { id, data } = report(bytes, overAir(this.device), this.#turn++);
    this.device.sendReport(id, data).catch(() => {}); // отключился посреди отправки: узнаем из disconnect
  }

  // Положение пальца. Контроллер сам знает, упёрся курок или сорвался: выстрел ровно тогда, когда рука
  // почувствовала провал, а не на пару процентов хода раньше или позже.
  squeeze(value) {
    const { feel } = this;
    if (!feel) return squeezeAt(value);
    const position = squeezeBy(feel, value);
    if (feel.trembles) return value > feel.snap - LOOSE ? 1.08 : position;
    if (!this.trusted || this.#deaf || !feel.steps) return position;
    if (this.stage === 2) return 1.08; // дожат: палец проскочил вперёд вместе с курком
    return this.stage === 1 ? clamp(position, feel.share, 0.995) : Math.min(position, feel.share * 0.99);
  }
}
