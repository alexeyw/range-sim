import { hallEcho, impacts } from './soundbank.js';

// Звук тира. Выстрел, гильзы, магазин, затвор и гул зала вырезаны из записи настоящей тренировки
// (assets/cut_sounds.mjs), эхо зала в них уже есть. Промахов в стену на записи нет: их считает
// soundbank.js. Стрелок в наушниках, насколько они глушат — задаёт ползунок.
const several = (file, count) => Array.from({ length: count }, (_, i) => `${file}-${i + 1}`);
export const RECORDINGS = {
  shot: several('shot', 4),
  casingHard: several('casing-hard', 6),
  casingSoft: several('casing-soft', 6),
  magazineOut: several('magazine-out', 1),
  magazineIn: several('magazine-in', 1),
  slideBack: several('slide-back', 2),
  slideForward: several('slide-forward', 3),
  click: several('click', 1),
  hum: ['hum'],
};
// Через сколько секунд после начала записи магазина слышен сам удар: по нему идут руки (reload.js).
export const HIT = { out: 0.1, in: 0.035 };

// Скачивает записи заранее; разбирает их браузер потом, когда игрок разрешит звук.
export async function loadSounds() {
  const get = async (file) => {
    const r = await fetch(`./sounds/${file}.wav`);
    if (!r.ok) throw new Error(`${file}.wav, HTTP ${r.status}`);
    return r.arrayBuffer();
  };
  return Object.fromEntries(await Promise.all(
    Object.entries(RECORDINGS).map(async ([name, files]) => [name, await Promise.all(files.map(get))])));
}

export class Sound {
  constructor(recordings) {
    this.recordings = recordings;
    this.volume = 0.8;
    this.muffs = 0.2;
    this.bank = {};
    this.last = {};
  }

  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    const sr = ctx.sampleRate;
    const buffer = (...channels) => {
      const b = ctx.createBuffer(channels.length, channels[0].length, sr);
      channels.forEach((c, i) => b.copyToChannel(c, i));
      return b;
    };
    const filter = (type, frequency, q) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      if (q) f.Q.value = q;
      return f;
    };
    this.out = ctx.createGain();
    this.out.gain.value = this.volume;
    const limiter = ctx.createDynamicsCompressor();
    Object.entries({ threshold: -2, knee: 2, ratio: 14, attack: 0.0005, release: 0.06 }).forEach(([k, v]) => { limiter[k].value = v; });
    limiter.connect(this.out).connect(ctx.destination);

    this.pads = [filter('highshelf', 700), filter('highshelf', 2400), filter('lowpass', 20000, 0.5)];
    this.air = this.pads[0];
    this.air.connect(this.pads[1]).connect(this.pads[2]).connect(limiter);
    this.setMuffs(this.muffs);
    const echo = ctx.createConvolver();
    echo.normalize = false;
    echo.buffer = buffer(...hallEcho(sr));
    this.hall = ctx.createGain();
    this.hall.connect(echo).connect(this.air);
    // На записи гильзы падают на пол. О коврик они тычутся глуше, о стекло — чуть мягче.
    this.surfaces = { floor: this.air, rubber: filter('lowpass', 1500), glass: filter('lowpass', 5000) };
    this.surfaces.rubber.connect(this.air);
    this.surfaces.glass.connect(this.air);

    for (const [name, x] of Object.entries(impacts(sr))) this.bank[name] = [buffer(x)];
    this.ready = Promise.all(Object.entries(this.recordings).map(async ([name, files]) => {
      this.bank[name] = await Promise.all(files.map((f) => ctx.decodeAudioData(f)));
    })).then(() => this.#hum());
  }

  // Ровный гул вентиляции.
  #hum() {
    const fan = this.ctx.createBufferSource();
    [fan.buffer] = this.bank.hum;
    fan.loop = true;
    const hush = this.ctx.createGain();
    hush.gain.value = 0.03;
    fan.connect(hush).connect(this.air);
    fan.start();
  }

  setVolume(v) {
    this.volume = v;
    if (this.out) this.out.gain.value = v;
  }

  // Глушение наушников: 0 — без них, 1 — толстые пассивные.
  setMuffs(k) {
    this.muffs = k;
    if (!this.pads) return;
    const [middle, top, edge] = this.pads;
    middle.gain.value = top.gain.value = -11 * k;
    edge.frequency.value = 20000 * 0.35 ** k;
  }

  // Две одинаковые записи подряд ухо сразу замечает, поэтому повтор пропускаем.
  #pick(name) {
    const list = this.bank[name];
    if (!list) return null;
    let i = Math.floor(Math.random() * list.length);
    if (i === this.last[name]) i = (i + 1) % list.length;
    this.last[name] = i;
    return list[i];
  }

  // to: пары [куда, громкость]; spread — насколько от раза к разу гуляет высота; tail — во сколько раз
  // тише становится всё, что после удара.
  #play(name, to, { delay = 0, spread = 0.02, pan = 0, tail = 1 } = {}) {
    const sound = this.ctx && this.#pick(name);
    if (!sound) return;
    const source = this.ctx.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * spread;
    let last = source;
    if (pan) {
      last = this.ctx.createStereoPanner();
      last.pan.value = pan;
      source.connect(last);
    }
    const at = this.ctx.currentTime + delay;
    for (const [target, gain] of to) {
      const g = this.ctx.createGain();
      g.gain.value = gain;
      if (tail !== 1) {
        g.gain.setValueAtTime(gain, at + 0.008);
        g.gain.linearRampToValueAtTime(gain * tail, at + 0.045);
      }
      last.connect(g).connect(target);
    }
    source.start(at);
  }

  // again — выстрел из очереди. Раскаты в ней ложатся друг на друга, и если их не убавить, отдельные
  // выстрелы тонут в гуле. [допущение]
  shot(again) { this.#play('shot', [[this.air, 1.4]], again ? { spread: 0.05, tail: 0.4 } : {}); }

  // Промах: звук ждёт, пока пуля долетит и отзвук вернётся. Удар в пулеулавливатель уже есть
  // в записи выстрела, поэтому для него отдельного звука нет.
  impact(kind, distance) {
    if (!this.bank[kind]) return;
    const loud = Math.min(0.7, { stone: 3, sheet: 2.2, steel: 5, plate: 6 }[kind] / distance);
    this.#play(kind, [[this.air, loud], [this.hall, loud * 1.4]], { delay: distance / 340 + distance / 343 });
  }

  // Пластина легла на раму; ряд подняли тягой.
  down(distance) { this.#rack(distance, 2.2); }
  raised(distance) { this.#rack(distance, 1.4); }
  #rack(distance, power) {
    const loud = power / distance;
    this.#play('fall', [[this.air, loud], [this.hall, loud]], { delay: distance / 343, spread: 0.06 });
  }

  // Спуск еле слышно встаёт на «стенку» и чётко щёлкает на возврате.
  wall() { this.#play('click', [[this.air, 0.03]]); }
  reset() { this.#play('click', [[this.air, 0.2]]); }
  locked() { this.#play('slideBack', [[this.air, 0.3]]); }

  // Смена магазина: моменты назначает симуляция, руки на экране движутся по ним же.
  magazineOut() { this.#play('magazineOut', [[this.air, 0.35]]); }
  magazineIn() { this.#play('magazineIn', [[this.air, 0.6]]); }
  slideForward() { this.#play('slideForward', [[this.air, 0.65]]); }

  // surface: 'floor', 'rubber' или 'glass'; n — какой это по счёту отскок.
  casing(surface, n) {
    if (!this.ctx) return;
    const loud = { floor: 0.5, rubber: 0.4, glass: 0.36 }[surface] / n ** 0.8;
    this.#play(n < 3 ? 'casingHard' : 'casingSoft', [[this.surfaces[surface], loud]], { spread: 0.04, pan: 0.45 });
  }
}
