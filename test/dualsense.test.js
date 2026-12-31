// Упор на курке DualSense. Настоящего контроллера у теста нет: сверяем байты с описаниями и ведём себя,
// как он, — упираемся и проваливаемся.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pistols } from '../src/config/pistols.js';
import { fmj124 } from '../src/config/ammo.js';
import { shooter } from '../src/config/shooter.js';
import { targets } from '../src/config/targets.js';
import { assemble } from '../src/sim/assemble.js';
import { Range } from '../src/sim/range.js';
import { CLICK, CLICK_MS, feelNow, feelOf, FREE, isDualSense, pulse, report, Resistance, slope, squeezeBy, wall } from '../src/view/dualsense.js';
import { squeezeAt } from '../src/view/gamepad.js';

const list = (bytes) => [...bytes];
const tick = () => new Promise((r) => setTimeout(r));

// Числа посчитаны руками по формулам Nielk1.
test('байты эффектов', () => {
  assert.deepEqual(list(FREE), [0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(list(wall(2, 5, 8)), [0x25, 0x24, 0x00, 7, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(list(wall(7, 8, 1)), [0x25, 0x80, 0x01, 0, 0, 0, 0, 0, 0, 0, 0]);
  // Все зоны на полной силе: десять раз по 0b111.
  assert.deepEqual(list(slope(Array(10).fill(8))), [0x21, 0xff, 0x03, 0xff, 0xff, 0xff, 0x3f, 0, 0, 0, 0]);
  // Сила 1 пишется нулём, поэтому зону выдаёт только маска.
  assert.deepEqual(list(slope([0, 1, 3, 0, 0, 0, 0, 0, 0, 0])), [0x21, 0x06, 0x00, 0x80, 0x00, 0, 0, 0, 0, 0, 0]);
  // Дрожь: те же зоны, частота в девятом байте. Сила 6 — десять раз по 0b101.
  assert.deepEqual(list(pulse(6, 30)), [0x26, 0xff, 0x03, 0x6d, 0xdb, 0xb6, 0x2d, 0, 0, 30, 0]);
});

test('отчёт по проводу трогает только правый курок', () => {
  const { id, data } = report(wall(6, 8, 6), false);
  assert.equal(id, 0x02);
  assert.equal(data.length, 47);
  assert.equal(data[0], 0x04);
  assert.deepEqual(list(data.subarray(10, 21)), list(wall(6, 8, 6)));
  assert.ok(data.every((b, i) => !b || i === 0 || i >= 10 && i < 21));
});

test('отчёт по Bluetooth: номер, метка и контрольная сумма', async () => {
  const { crc32 } = await import('node:zlib');
  const { id, data } = report(wall(6, 8, 6), true, 18);
  assert.equal(id, 0x31);
  assert.equal(data.length, 77);
  assert.deepEqual(list(data.subarray(0, 3)), [0x20, 0x10, 0x04]);
  assert.deepEqual(list(data.subarray(12, 23)), list(wall(6, 8, 6)));
  const sum = new DataView(data.buffer).getUint32(73, true);
  assert.equal(sum, crc32(Buffer.from([0xa2, 0x31, ...data.subarray(0, 73)])));
});

test('узнаём DualSense по имени от разных браузеров', () => {
  for (const id of ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', '054c-0df2-DualSense Edge Wireless Controller', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)']) assert.ok(isDualSense(id), id);
  for (const id of ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', '', undefined]) assert.ok(!isDualSense(id), id);
});

const every = Object.values(pistols).flatMap((p) => p.slots.trigger.map((trigger) => assemble(p, { trigger })));

test('у каждого спуска стенка раньше срыва, а срыв не у самого упора', () => {
  const strength = {};
  for (const pistol of every) {
    const name = `${pistol.id} ${pistol.fitted.trigger}`;
    for (const [p, long] of [[pistol.trigger, false], pistol.doubleAction && [pistol.doubleAction, true]].filter(Boolean)) {
      const feel = feelOf(p, long);
      assert.ok(feel.wall > 0.2 && feel.snap > feel.wall && feel.snap <= 0.9, `${name}: ${feel.wall}–${feel.snap}`);
      let before = -1;
      for (let v = 0; v <= 1.0001; v += 0.005) {
        const position = squeezeBy(feel, v);
        assert.ok(position >= before && position <= 1.0801, `${name}: курок ${v}`);
        assert.ok(position - before < 0.05 || before < 0, `${name}: скачок у ${v}`);
        before = position;
      }
      assert.ok(squeezeBy(feel, feel.wall - 0.01) < p.wallShare && squeezeBy(feel, feel.wall + 0.01) > p.wallShare, name);
      assert.ok(squeezeBy(feel, feel.snap - 0.01) < 1 && squeezeBy(feel, feel.snap) >= 1, name);
      if (!long) strength[name] = feel.effect[3] + 1;
    }
  }
  assert.ok(strength['fullsize sport'] < strength['hammerfired stock'], 'спортивный легче');
  assert.ok(strength['hammerfired stock'] < strength['fullsize stock'], 'взведённый курок легче обычного спуска');
});

test('самовзвод тяжелеет к срыву и потом отпускает', () => {
  const { doubleAction } = assemble(pistols.hammerfired, {});
  const { effect } = feelOf(doubleAction, true);
  const forces = effect[3] | (effect[4] << 8) | (effect[5] << 16) | (effect[6] << 24), zones = effect[1] | (effect[2] << 8);
  const strengths = Array.from({ length: 10 }, (_, i) => (zones >> i & 1 ? (forces >> (3 * i) & 7) + 1 : 0));
  assert.deepEqual(strengths.slice(8), [0, 0]);
  for (let i = 1; i < 8; i++) assert.ok(strengths[i] >= strengths[i - 1], strengths.join());
  assert.equal(strengths[7], 8);
});

// Поддельный контроллер. Проваливается в своём месте, а не там, где мы его ждём.
function fake({ bluetooth = false, breaks = 0.8, starts = 0.62, broken = false } = {}) {
  const heard = {}, sent = [];
  const device = {
    vendorId: 0x054c, productId: 0x0ce6, opened: false, sent,
    collections: [{ usagePage: 1, usage: 5, inputReports: [{ reportId: 1 }, ...(bluetooth ? [{ reportId: 0x31 }] : [])] }],
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    addEventListener: (type, f) => { heard[type] = f; },
    removeEventListener: (type) => { delete heard[type]; },
    async sendReport(id, data) { sent.push({ id, mode: data[bluetooth ? 12 : 10] }); },
  };
  let stage = 0;
  let trembles = 0; // сколько отчётов подряд контроллер ещё говорит о дрожи
  device.move = (value) => {
    device.value = value;
    if (sent.at(-1)?.mode === 0x26) trembles = 3;
    else if (trembles) trembles--;
    device.trembles = trembles > 0;
    if (value < starts) stage = 0;
    else if (value >= breaks) stage = 2;
    else if (stage < 2) stage = 1;
    const at = bluetooth ? 1 : 0, bytes = new Uint8Array(bluetooth ? 77 : 63);
    bytes[5 + at] = Math.round(value * 255);
    bytes[41 + at] = broken ? 0x50 : trembles ? 0x10 : stage << 4;
    heard.inputreport?.({ reportId: bluetooth ? 0x31 : 1, data: new DataView(bytes.buffer) });
  };
  return device;
}
function browser(device, { allowed = false, clicked = true } = {}) {
  const on = {};
  return {
    asked: 0,
    addEventListener: (type, f) => { on[type] = f; },
    fire: (type) => on[type]({ device }),
    getDevices: async () => (allowed ? [device] : []),
    async requestDevice({ filters }) {
      this.asked++;
      if (!clicked) throw Object.assign(new Error('нужен щелчок'), { name: 'SecurityError' });
      assert.ok(filters.every((f) => f.vendorId === 0x054c));
      return device ? [device] : [];
    },
  };
}

const line = (pistol = assemble(pistols.fullsize, {})) => new Range({ pistol, ammo: fmj124, target: targets.issf25, shooter, seed: 3 });
// Рука тянет курок до value и отпускает; отдаёт положения курка, на которых случились срыв и возврат.
function pull(range, resistance, device, to = 1, rate = 1.2, each = () => {}) {
  const at = {};
  range.on((type) => { at[type] ??= v; });
  let v = 0;
  const dt = 1 / 240;
  const go = (step, end) => {
    while (step > 0 ? v < end : v > end) {
      v = Math.max(0, Math.min(1, v + step));
      device.move(v);
      resistance.set(feelNow(range));
      range.squeeze(resistance.squeeze(v));
      range.advance(dt);
      each(dt * 1000);
    }
  };
  go(rate * dt, to);
  go(-2 * rate * dt, 0);
  range.advance(0.4);
  return at;
}

test('первый выстрел — по расчёту, дальше ровно там, где курок провалился', async () => {
  for (const bluetooth of [false, true]) {
    const device = fake({ bluetooth, breaks: 0.79 }), resistance = new Resistance(browser(device));
    assert.equal(await resistance.open(true), 'on');
    const range = line();
    const first = pull(range, resistance, device), second = pull(range, resistance, device);
    assert.ok(Math.abs(first.break - 0.85) < 0.06, `первый срыв на ${first.break}`);
    assert.ok(resistance.trusted);
    assert.ok(second.break >= 0.79 && second.break < 0.84, `второй срыв на ${second.break}`);
    assert.ok(second.reset < 0.62, `возврат на ${second.reset}`);
    assert.equal(range.shots.length, 2);
    assert.equal(device.sent[0].id, bluetooth ? 0x31 : 0x02);
  }
});

test('недожатый курок не стреляет, даже если рука остановилась у самого срыва', async () => {
  const device = fake({ breaks: 0.88 }), resistance = new Resistance(browser(device));
  await resistance.open(true);
  const range = line();
  pull(range, resistance, device);
  pull(range, resistance, device, 0.87);
  assert.equal(range.shots.length, 1);
  pull(range, resistance, device);
  assert.equal(range.shots.length, 2);
});

test('состояние курка врёт — стреляем по положению', async () => {
  for (const options of [{ broken: true }, { breaks: 2 }, { starts: 2, breaks: 3 }]) {
    const device = fake(options), resistance = new Resistance(browser(device));
    await resistance.open(true);
    const range = line();
    for (let i = 0; i < 4; i++) pull(range, resistance, device);
    assert.equal(range.shots.length, 4, JSON.stringify(options));
    assert.ok(!resistance.trusted);
  }
});

test('курок тугой, только когда есть чем стрелять, и лишнего не шлём', async () => {
  const device = fake(), resistance = new Resistance(browser(device));
  await resistance.open(true);
  const range = line();
  for (let i = 0; i < 50; i++) resistance.set(feelNow(range));
  assert.deepEqual(device.sent.map((s) => s.mode), [0x25]);
  range.turnAim(0, -0.3);
  range.advance(1);
  resistance.set(feelNow(range));
  assert.equal(device.sent.at(-1).mode, 0x05, 'пистолет опущен');
  range.turnAim(0, 0.3);
  range.magazine = 1;
  pull(range, resistance, device);
  resistance.set(feelNow(range));
  assert.ok(range.slide.locked);
  assert.equal(device.sent.at(-1).mode, 0x05, 'затвор на задержке');
  range.reload();
  range.advance(4);
  resistance.set(feelNow(range));
  assert.equal(device.sent.at(-1).mode, 0x25, 'магазин сменили');
  await resistance.close();
  assert.equal(device.sent.at(-1).mode, 0x05, 'выключили');
  assert.equal(resistance.on, false);
  assert.equal(resistance.squeeze(0.9), squeezeAt(0.9));
});

test('на возврате курок щёлкает один раз, и стенка возвращается', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const bluetooth of [false, true]) for (const name of ['fullsize', 'hammerfired']) {
    const [starts, breaks] = name === 'fullsize' ? [0.62, 0.79] : [0.52, 0.74];
    const device = fake({ bluetooth, starts, breaks }), resistance = new Resistance(browser(device));
    await resistance.open(true);
    const range = line(assemble(pistols[name], {}));
    const heard = [];
    range.on((type) => {
      if (['wall', 'break', 'reset'].includes(type)) heard.push(type);
      if (type === 'reset') assert.ok(resistance.click());
    });
    let checked = 0;
    const each = (ms) => {
      if (device.trembles) checked++, assert.equal(resistance.squeeze(device.value), squeezeBy(resistance.feel, device.value), 'дрожь двинула палец');
      t.mock.timers.tick(ms);
    };
    for (let i = 0; i < 4; i++) pull(range, resistance, device, 1, 1.2, each);
    assert.equal(range.shots.length, 4, name);
    assert.deepEqual(heard, Array(4).fill(['wall', 'break', 'reset']).flat(), 'дрожь не принята за стенку');
    assert.ok(checked > 20 && resistance.trusted);
    // У куркового стенка впервые появляется после первого выстрела.
    const first = name === 'hammerfired' ? [0x21, 0x25] : [0x25];
    assert.deepEqual(device.sent.map((s) => s.mode), [...first, ...Array(4).fill([0x26, 0x25]).flat()], name);
  }
});

test('быстрый второй выстрел: палец пошёл назад раньше, чем курок отщёлкал', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const device = fake({ breaks: 0.79 }), resistance = new Resistance(browser(device));
  await resistance.open(true);
  const range = line();
  pull(range, resistance, device); // контроллеру поверили
  let v = 0, step = 0.02, clicked = false;
  range.on((type) => { if (type === 'reset') clicked = resistance.click(), step = 0.04; });
  for (let i = 0; i < 400 && range.shots.length < 3; i++) {
    v = Math.min(1, v + step);
    if (v === 1) step = -0.01;
    device.move(v);
    resistance.set(feelNow(range));
    range.squeeze(resistance.squeeze(v));
    range.advance(1 / 240);
    t.mock.timers.tick(1000 / 240);
  }
  assert.ok(clicked);
  assert.equal(range.shots.length, 3);
});

test('очередь: курок дрожит в её темпе, дрожь её не рвёт, а потом возвращается стенка', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const bluetooth of [false, true]) {
    const device = fake({ bluetooth, breaks: 0.79 }), resistance = new Resistance(browser(device));
    await resistance.open(true);
    const range = line(assemble(pistols.automatic, {}));
    const resets = [];
    range.on((type) => { if (type === 'reset') resets.push(resistance.click()); });
    const go = (value, seconds) => {
      for (let i = 0; i < seconds * 240; i++) {
        device.move(value(i));
        resistance.set(feelNow(range));
        range.squeeze(resistance.squeeze(device.value));
        range.advance(1 / 240);
        t.mock.timers.tick(1000 / 240);
      }
    };
    go((i) => Math.min(0.84, i * 0.01), 0.6);
    assert.ok(range.bursting);
    go((i) => 0.82 + 0.04 * Math.sin(i), 0.2); // палец дрожит вместе с курком
    assert.ok(range.bursting, 'дрожь оборвала очередь');
    const { effect } = feelNow(range);
    assert.deepEqual([effect[0], effect[9]], [0x26, 20]);
    const before = range.shots.length;
    go(() => 0.7, 0.3);
    assert.ok(!range.bursting && range.shots.length <= before + 2, 'палец отпустил, а пистолет стреляет');
    go(() => 0, 0.3);
    assert.deepEqual(resets, [true]);
    assert.deepEqual(device.sent.map((s) => s.mode), [0x25, 0x26, 0x25, 0x26, 0x25]);
    // Что бы контроллер ни сказал посреди дрожи, это не про стенку.
    const wall = feelNow(range);
    resistance.set({ ...wall, trembles: true });
    resistance.hear(0, 0.9);
    resistance.set(wall);
    resistance.hear(1, 0.9);
    assert.equal(resistance.stage, 0);
  }
});

test('щелчок обрывается, если упор пропал, и без упора не щёлкает', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const device = fake(), resistance = new Resistance(browser(device));
  assert.equal(resistance.click(), false, 'контроллера нет');
  await resistance.open(true);
  assert.equal(resistance.click(), false, 'упора нет');
  const feel = feelNow(line());
  resistance.set(feel);
  assert.ok(resistance.click());
  resistance.set(feel);
  assert.deepEqual(device.sent.map((s) => s.mode), [0x25, 0x26], 'стенка щелчок не перебивает');
  resistance.set(null);
  assert.equal(device.sent.at(-1).mode, 0x05, 'меню открыли посреди щелчка');
  t.mock.timers.tick(CLICK_MS * 2);
  assert.equal(device.sent.length, 3, 'потом ничего не приходит');
  resistance.set(feel);
  resistance.click();
  await resistance.close();
  t.mock.timers.tick(CLICK_MS * 2);
  assert.equal(device.sent.at(-1).mode, 0x05, 'выключили посреди щелчка');
  assert.equal(CLICK[0], 0x26);
});

test('пистолет с курком: первый выстрел самовзводом, дальше стенка', async () => {
  const device = fake({ starts: 0.52, breaks: 0.74 }), resistance = new Resistance(browser(device));
  await resistance.open(true);
  const range = line(assemble(pistols.hammerfired, {}));
  for (let i = 0; i < 4; i++) pull(range, resistance, device);
  assert.equal(range.shots.length, 4);
  assert.deepEqual(device.sent.map((s) => s.mode), [0x21, 0x25]);
});

test('разрешение: спросили, отказали, спросить нельзя, браузер не умеет', async () => {
  const shop = browser(fake(), { allowed: true });
  assert.equal(await new Resistance(shop).open(), 'on', 'браузер помнит разрешение');
  assert.equal(shop.asked, 0);
  const silent = browser(fake());
  assert.equal(await new Resistance(silent).open(), 'off', 'без щелчка не спрашиваем');
  assert.equal(silent.asked, 0);
  assert.equal(await new Resistance(browser(null)).open(true), 'off', 'игрок закрыл окно');
  assert.equal(await new Resistance(browser(fake(), { clicked: false })).open(true), 'mouse');
  const busy = fake();
  busy.open = async () => { throw Object.assign(new Error('занят'), { name: 'NotAllowedError' }); };
  assert.equal(await new Resistance(browser(busy)).open(true), 'failed');
  assert.equal(await new Resistance(undefined).open(true), 'off');
});

test('контроллер уснул и вернулся', async () => {
  const device = fake(), shop = browser(device, { allowed: true }), resistance = new Resistance(shop);
  let changes = 0;
  resistance.changed = () => { changes++; };
  await resistance.open(true);
  resistance.set(feelNow(line()));
  shop.fire('disconnect');
  assert.equal(resistance.on, false);
  assert.equal(resistance.squeeze(0.5), squeezeAt(0.5));
  shop.fire('connect');
  await tick();
  assert.equal(resistance.on, true);
  resistance.set(feelNow(line()));
  assert.equal(device.sent.length, 2, 'после возвращения упор ставим заново');
  assert.equal(changes, 3);
});
