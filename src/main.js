import * as THREE from 'three';
import { fmj124 } from './config/ammo.js';
import { gear } from './config/gear.js';
import { pistols } from './config/pistols.js';
import { DEFAULT_PULL, levels, PULL_TIMES, shooter } from './config/shooter.js';
import { targets } from './config/targets.js';
import { assemble } from './sim/assemble.js';
import { Range } from './sim/range.js';
import { DISTANCES, WalkBack } from './sim/walkback.js';
import { Armory } from './view/armory.js';
import { loadAssets } from './view/assets.js';
import { Casings } from './view/brass.js';
import { feelNow, isDualSense, Resistance } from './view/dualsense.js';
import { Eye } from './view/eye.js';
import { FingerPanel } from './view/finger.js';
import { Pad } from './view/gamepad.js';
import { handheld } from './view/handheld.js';
import { Hud, label } from './view/hud.js';
import { write } from './view/keys.js';
import { Coach, Lesson, lessonCard } from './view/lesson.js';
import { Marks } from './view/marks.js';
import { Pace } from './view/pace.js';
import { buildRoom } from './view/room.js';
import { loadSounds, Sound } from './view/sound.js';
import { buildTarget } from './view/target.js';
import { Tilt } from './view/tilt.js';
import { buzz, Touch } from './view/touch.js';
import { walkCard } from './view/walk.js';
import { button, customary, LANGUAGES, measure, nameButtons, number, percent, preferred, showDistance, showForce, showMass, speak, t, yard, YARD } from './words/index.js';

const DEFAULTS = {
  target: 'issf25', pistol: 'fullsize', sight: 'stock', muzzle: 'none', light: 'none', trigger: 'stock', lamp: true, hall: 1,
  distance: 10, level: 'regular', focus: 'front', eyes: 'one', ghost: shooter.eyes.second, shake: 1, panel: true, fov: 24, sensitivity: 1, stick: 1, drag: 1, resist: false, tilt: false, tiltGain: 0.5, volume: 0.8, muffs: 0.2, pull: DEFAULT_PULL,
  learned: false, // обучение пройдено или пропущено
};
const STORE = 'range-sim';
const settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(STORE)));
} catch { /* испорченные настройки — берём обычные */ }
if (!pistols[settings.pistol]) settings.pistol = DEFAULTS.pistol;
if (!targets[settings.target]) settings.target = DEFAULTS.target;
// Язык выбирает игрок, а до этого — его браузер.
function translate() {
  if (!LANGUAGES[settings.language]) settings.language = preferred(navigator.languages);
  speak(settings.language);
  document.documentElement.lang = LANGUAGES[settings.language].locale;
  document.title = t('title');
  for (const e of document.querySelectorAll('[data-t]')) write(e, t(e.dataset.t));
  for (const e of document.querySelectorAll('[data-button]')) e.textContent = button(e.dataset.button);
}
translate();
if (!DISTANCES.includes(settings.distance)) settings.distance = DEFAULTS.distance;
if (!(settings.units in YARD)) settings.units = customary(Intl.DateTimeFormat().resolvedOptions().timeZone);
measure(settings.units);
// Дистанция в настройках — число из списка, метров или ярдов. До железа не меньше семи метров.
const reachable = (target, d) => d * yard() >= (target.nearest ?? 0);
const allowed = (target) => DISTANCES.find((d) => d >= settings.distance && reachable(target, d));
const chosenPistol = () => assemble(pistols[settings.pistol], settings);

const range = new Range({
  pistol: chosenPistol(), ammo: fmj124, target: targets[settings.target], shooter,
  level: levels[settings.level], distance: allowed(targets[settings.target]) * yard(), pullTime: PULL_TIMES[settings.pull],
  seed: (Math.random() * 2 ** 32) >>> 0,
});
range.body.shake = settings.shake;

// Модели, картинки и звуки грузятся один раз; пока их нет, кнопка показывает, сколько готово.
document.body.classList.toggle('handheld', handheld);
const go = document.getElementById('go');
go.disabled = true;
const [assets, recordings] = await Promise.all([
  loadAssets((done) => { go.textContent = t('loading', { done: percent(done) }); }),
  loadSounds(),
]).catch((error) => {
  go.textContent = t('failed');
  document.getElementById('help').textContent = t('failed.help', { error: error.message });
  throw error;
});
go.textContent = t('start');
go.disabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
const eye = new Eye(document.getElementById('view'), shooter.eyes);
const head = new THREE.Vector3(0, shooter.eyeHeight, 0);
eye.camera.position.copy(head);
const setHall = buildRoom(scene, assets);
const marks = new Marks(scene, assets);
const armory = new Armory(scene, assets);
let weapon = await armory.take(range.pistol);
let hung = null; // мишень, которая сейчас в тире
const built = new Map();
function hang() {
  const { target } = range;
  if (!built.has(target.id)) built.set(target.id, buildTarget(target, fmj124.diameter, assets));
  if (hung) scene.remove(hung.group);
  hung = built.get(target.id);
  hung.clear();
  hung.place(shooter.eyeHeight, range.distance);
  if (!range.riding) Object.assign(range.body.aim, middle()); // руки сразу смотрят на мишень
  scene.add(hung.group);
  document.body.classList.toggle('wide-target', target.kind === 'plates');
}
// Наводка на середину мишени: пластины стоят ниже бумаги.
const middle = () => ({ x: 0, y: range.plates ? Math.atan(range.target.plates[0].y / range.distance) : 0 });
const sound = new Sound(recordings);
const casings = new Casings(scene, (surface, n) => sound.casing(surface, n));
const lesson = new Lesson();
const coach = new Coach(document.getElementById('coach'));
const walk = new WalkBack(range, targets.ipsc, () => gazing());
const mode = () => (lesson.step ? 'lesson' : walk.on ? 'walk' : settings.learned || range.shots.length ? 'free' : 'new');
const hud = new Hud(range, mode);
const fingerPanel = new FingerPanel(document.getElementById('finger'));

let flash = 0;
// Очередь даёт 20 вспышек в секунду, и мигал бы почти весь экран, а это опасно при светочувствительной
// эпилепсии. Поэтому свет загорается один раз и до конца очереди держится почти ровно.
const GLOW = 0.9;
let nod = { a: 0, v: 0 }; // голова вздрагивает от отдачи
const pad = new Pad();
const resistance = new Resistance(); // упор на курке DualSense
const touch = new Touch(document.getElementById('touch'));
const tilt = new Tilt();
const hands = handheld ? 'touch' : 'mouse'; // чем управляют без контроллера
let device = hands; // чем управляли последним: mouse, touch или pad
range.on((type, data) => {
  // С упором стенку палец чувствует сам, а возврат щёлкает в самом курке.
  if (device === 'pad' && !(resistance.on && (type === 'wall' || type === 'reset' && resistance.click()))) pad.rumble(type);
  if (device === 'touch') buzz(type);
  lesson.hear(type, range.body.holding);
  if (type === 'shot') {
    const { shot } = data;
    hung.hit(shot);
    flash = 1;
    weapon.fire(shot.burst > 1);
    nod.v += 0.16;
    sound.shot(shot.burst > 1);
    // Сталь пулю останавливает, бумагу она проходит насквозь.
    const wall = shot.plate === undefined ? marks.hit(data.path.map((p) => new THREE.Vector3(...p).add(head))) : { kind: 'plate', distance: range.distance };
    if (wall) sound.impact(wall.kind, wall.distance);
    hud.monitor();
  } else if (type === 'eject') {
    const [x, y, z] = data.pose.point(weapon.port.toArray());
    casings.eject(new THREE.Vector3(x, y, z).add(head));
  } else if (type === 'target') {
    hang();
    hud.forget();
    showSettings();
    hud.monitor();
  } else if (type === 'down' || type === 'raised') {
    sound[type](range.distance);
    hud.monitor();
  } else sound[type]?.(data);
});

// ——— Мышь ———
let travelled = 0; // сколько мышь прошла с тех пор, как стреляют контроллером
let running = false;
let captured = false; // браузер отдал мышь целиком
let moved = { x: 0, y: 0 };
let wheel = { sum: 0, last: 0 };

function setRunning(on) {
  running = on;
  weapon.gun.visible = on; // за окном результатов руки только мешают
  document.body.classList.toggle('running', on);
  range.release();
  range.wantHold = false;
  moved = { x: 0, y: 0 };
  touch.clear();
  if (!on) resistance.set(null);
  if (on) {
    hud.forget();
    hud.monitor();
    document.activeElement?.blur();
  } else hud.console();
}

// Просит браузер отдать мышь целиком. Сразу после Esc он отказывает около секунды,
// поэтому попытка повторяется при каждом нажатии, пока не получится.
async function capture() {
  const canvas = eye.renderer.domElement;
  try {
    // Без системного ускорения указателя движение руки и прицела совпадает.
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch (e) {
    if (e.name === 'NotSupportedError') await canvas.requestPointerLock()?.catch(() => {});
  }
  captured = Boolean(document.pointerLockElement);
}

async function begin() {
  // Разрешение на наклон и полный экран браузер даёт только в самом нажатии, до любого ожидания.
  const tilted = device === 'touch' && settings.tilt ? tilt.start() : false;
  sound.start();
  if (handheld) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  if (device === 'mouse') await capture();
  tilting = await tilted;
  noTilt = device === 'touch' && settings.tilt && !tilting ? performance.now() + 8000 : 0;
  steady();
  if (tilting) tilt.hold(middle());
  if (range.lowered) range.body.aim.y = -0.05;
  if (borrowed && !lesson.step && !walk.on) chosenTarget(); // обучение прошли до конца и посмотрели итог
  explainEyes();
  setRunning(true);
}

function stop() {
  if (lesson.step === 'done') lesson.stop();
  if (document.pointerLockElement) document.exitPointerLock();
  setRunning(false);
}

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && captured && running) stop();
});
document.addEventListener('mousemove', (e) => {
  if (!running || echo(e)) return;
  // Задетая мышь не должна переключать подсказки.
  if (device === 'pad' && (travelled += Math.hypot(e.movementX, e.movementY)) > 60) useDevice('mouse');
  moved.x += e.movementX;
  moved.y += e.movementY;
});
document.addEventListener('mousedown', (e) => {
  if (!running || echo(e)) return;
  e.preventDefault();
  useDevice('mouse');
  sound.start(); // если начали с контроллера, браузер ждал щелчка, чтобы включить звук
  if (!captured) capture();
  if (e.button === 0) range.press();
  if (e.button === 1) toggleEyes();
  if (e.button === 2) {
    if (range.lowered) stop();
    else range.wantHold = true;
  }
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) range.release();
  if (e.button === 2) range.wantHold = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ——— Клавиатура ———
// С трекпадом неудобно держать кнопку и целиться, а нажать на колесо нечем: всё это есть и на клавишах.
// Клавиша узнаётся по месту, а не по букве, поэтому раскладка не важна.
const KEYS = {
  Space: () => range.press(),
  ShiftLeft: () => { range.wantHold = true; },
  ShiftRight: () => { range.wantHold = true; },
  KeyR: () => range.reload(),
  KeyE: () => toggleEyes(),
  KeyT: () => toggleFocus(),
  KeyF: () => toggleLamp(),
  ArrowDown: () => lower(true),
  ArrowUp: () => lower(false),
  Enter: () => endLesson(),
  Escape: () => stop(),
};
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; // Cmd+R — это обновить страницу
  if (!running) {
    if (e.code === 'Enter' && !go.disabled && !e.target.closest('button, select, input')) go.click();
    return;
  }
  if (!KEYS[e.code]) return;
  e.preventDefault();
  if (e.repeat) return;
  useDevice('mouse');
  KEYS[e.code]();
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space') range.release();
  if (e.key === 'Shift') range.wantHold = false;
});
window.addEventListener('blur', () => running && stop());
document.addEventListener('visibilitychange', () => document.hidden && running && stop());
document.addEventListener('wheel', (e) => {
  if (!running) return;
  // Трекпад шлёт много мелких событий: копим их до одного шага.
  if (e.timeStamp - wheel.last > 250) wheel.sum = 0;
  wheel.last = e.timeStamp;
  wheel.sum += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  if (Math.abs(wheel.sum) < 40) return;
  setPull(settings.pull + (wheel.sum < 0 ? 1 : -1));
  wheel.sum = 0;
}, { passive: true });

// ——— Контроллер ———
const LOWERED = -0.3, LOWERING = 1.3; // куда опускают пистолет, рад, и как быстро, рад/с
let raiseTo = null; // куда вернуть руки после отдыха
let heading = null; // куда руки едут сами, когда пистолет опускают кнопкой
function lower(on) {
  if (on) raiseTo = range.body.aim.y;
  heading = on ? LOWERED : raiseTo ?? middle().y;
}
function glide(dt) {
  if (heading === null) return;
  const left = heading - range.body.aim.y, step = LOWERING * dt;
  range.turnAim(0, Math.max(-step, Math.min(step, left)));
  if (Math.abs(left) <= step) heading = null;
}

function useDevice(name) {
  if (device === name) return;
  device = name;
  travelled = 0;
  if (range.finger !== null) range.squeeze(0);
  showDevice();
}

function applyPad(dt) {
  const input = document.hasFocus() ? pad.read(resistance.on ? (value) => resistance.squeeze(value) : undefined) : null;
  showDevice(Boolean(pad.device));
  if (!input) {
    // Контроллер отключился или окно ушло в фон: палец и дыхание отпускаем.
    if (device === 'pad') {
      if (running) stop();
      useDevice(hands);
    }
    return;
  }
  if (input.active) useDevice('pad');
  if (device !== 'pad') return;
  const { pressed, turn } = input;
  if (!running) {
    if (go.disabled) return;
    if (pressed.has('a') || pressed.has('menu')) go.click();
    else if (pressed.has('x') && !fresh.hidden) fresh.click();
    else if (pressed.has('view') && !drill.hidden) drill.click();
    else if (pressed.has('y')) other.click();
    else choose(pressed);
    return;
  }
  const speed = settings.stick * dt;
  act(input, { x: turn.x * speed, y: turn.y * speed }, Math.abs(turn.y) > 0.1);
}

// Общее для контроллера и пальцев: кнопки, наводка, спуск, дыхание. led — руку ведут вверх или вниз нарочно.
function act({ pressed, squeeze, breath }, turn, led) {
  if (pressed.has('menu')) return stop();
  if (pressed.has('y')) toggleEyes();
  if (pressed.has('a')) toggleFocus();
  if (pressed.has('up')) toggleLamp();
  if (pressed.has('x')) range.reload();
  if (pressed.has('view')) endLesson();
  if (pressed.has('b')) lower(!range.lowered);
  if (led) heading = null;
  if (turn.x || turn.y) range.turnAim(turn.x, turn.y);
  range.squeeze(squeeze);
  range.wantHold = breath;
}

// ——— Пальцы и наклон телефона ———
let tilting = false; // целятся телефоном
let noTilt = 0; // до какого момента говорить, что наклона нет
let parked = false; // пистолет опустили кнопкой: телефон его пока не ведёт
let touched = -Infinity;
// После касания браузер присылает ещё и нажатие «мыши». Оно лишнее.
const echo = (e) => e.timeStamp - touched < 1000;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  touched = e.timeStamp;
  useDevice('touch');
}, { capture: true });
document.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch') return;
  touched = e.timeStamp;
  if (running) sound.start(); // звук мог замолчать после звонка, а вернуть его можно, только когда палец отпущен
}, { capture: true });

function applyTouch(dt) {
  if (device !== 'touch' || !running) return;
  const { body } = range;
  if (body.gasp || range.change || range.lowered) touch.breath = false; // воздух кончился или уже не целимся
  const input = touch.read(dt);
  const turn = { x: input.turn.x * settings.drag, y: input.turn.y * settings.drag };
  if (input.pressed.has('level')) tilt.hold(middle());
  act(input, turn, Math.abs(turn.y) > 0.002);
  touch.show({ breath: touch.breath, y: settings.eyes !== 'one', a: gazing() === 'target', b: range.lowered, up: settings.lamp });
  if (!tilting) return;
  if (heading !== null) parked = true;
  else if (parked && !range.lowered) {
    parked = false;
    tilt.hold(body.aim);
  }
  if (parked) return;
  tilt.shift(turn);
  const { x, y } = tilt.follow(body.aim, dt);
  range.turnAim(x, y);
}

// Телефон в руках дрожит сам, поэтому нарисованной дрожи с ним меньше.
const steady = () => { range.body.shake = settings.shake * (tilting ? 0.3 : 1); };

// Настройки с крестовины: вверх и вниз — строка, влево и вправо — значение.
let row = null;
function choose(pressed) {
  const step = pressed.has('down') - pressed.has('up'), turn = pressed.has('right') - pressed.has('left');
  if (!step && !turn) return;
  const fields = [...form.elements].filter((e) => e.matches('select, input') && !e.disabled && e.offsetParent);
  const at = fields.findIndex((e) => e.name === row);
  if (step || at < 0) row = fields[at < 0 ? 0 : (at + step + fields.length) % fields.length].name;
  else {
    const field = fields[at];
    if (field.type === 'checkbox') field.checked = !field.checked;
    else if (field.type === 'range') turn > 0 ? field.stepUp() : field.stepDown();
    else {
      const free = [...field.options].filter((o) => !o.disabled);
      field.value = free[(free.findIndex((o) => o.selected) + turn + free.length) % free.length].value;
    }
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  for (const label of form.querySelectorAll('label')) label.classList.toggle('on', label.contains(form.elements[row]));
  form.elements[row].scrollIntoView({ block: 'nearest' });
}

// Нажатие на контроллере браузер не считает разрешением на звук, а щелчок и клавишу считает.
// Строка про звук прячется, когда кнопку мыши отпустили: раньше меню сдвинулось бы прямо под нажатием.
for (const type of ['mouseup', 'keydown']) document.addEventListener(type, () => document.body.classList.add('touched'));

// Подсказки и кнопки под то, что в руках.
let shown = '';
function showDevice(connected = Boolean(pad.device)) {
  const sony = connected && isDualSense(pad.device?.id);
  const state = `${device} ${connected} ${sony}`;
  if (state === shown) return;
  shown = state;
  document.body.classList.toggle('with-sony', sony);
  nameButtons(sony);
  translate();
  document.body.classList.toggle('with-pad', connected);
  document.body.classList.toggle('by-pad', device === 'pad');
  document.body.classList.toggle('by-touch', device === 'touch');
}

// Упор на курке DualSense. Галочка показывает то, что есть на самом деле: доступ к контроллеру даёт браузер,
// и после переподключения он может спросить снова.
function showResistance(why = resistance.hid ? '' : 'chrome') {
  form.elements.resist.checked = resistance.on;
  form.elements.resist.disabled = !resistance.hid;
  const note = document.getElementById('resist-note');
  note.hidden = !why;
  if (why) write(note, t(`resist.${why}`));
}
async function resist(on) {
  if (!on) await resistance.close();
  const answer = on ? await resistance.open(true) : '';
  showResistance(['mouse', 'failed'].includes(answer) ? answer : undefined);
}
resistance.changed = () => showResistance();
addEventListener('pagehide', () => resistance.set(null)); // не оставлять курок тугим

// Прикрыть или открыть второй глаз; какой глаз ведущий, помним между переключениями.
let leading = settings.eyes === 'left' ? 'left' : 'right';
let tipUntil = 0; // до какого момента показывать, почему двоится
const explained = new Set(); // про какой взгляд уже рассказали: переводят его часто, каждый раз повторять незачем
const covered = () => Boolean(range.pistol.sights.covered);
const story = () => (covered() ? `cover.${settings.eyes === 'one' ? 'one' : gazing()}` : settings.eyes === 'one' ? null : `eyes.${gazing()}`);
const explainEyes = () => {
  tipUntil = story() ? performance.now() + 10000 : 0;
  explained.add(story());
};
function toggleEyes() {
  settings.eyes = settings.eyes === 'one' ? leading : 'one';
  explainEyes();
  showSettings();
  save();
}

// Куда смотрит стрелок: front — на мушку, target — на мишень, split — глаза сведены на мишени, а резкая мушка.
// Через коллиматор всегда смотрят на мишень. Одним глазом split не отличить от front: двоиться нечему.
// С заклеенным можно перевести взгляд на сам прицел (optic) и увидеть, как мишень пропадает. Настройку для
// мушки это не трогает и дальше этого раза не помнится.
let onOptic = false;
const gazing = () => {
  if (covered()) return onOptic ? 'optic' : 'target';
  if (range.pistol.sights.kind === 'dot') return 'target';
  return settings.focus === 'split' && settings.eyes === 'one' ? 'front' : settings.focus;
};
let sharp = settings.focus === 'split' ? 'split' : 'front'; // как смотрит, когда резкая мушка
function gazeAt(way) {
  settings.focus = way;
  if (way !== 'target') sharp = way;
  if (way === 'split' && settings.eyes === 'one') settings.eyes = leading; // для этого нужны оба глаза
}

// Перевести взгляд на мишень или обратно на мушку. Стрелки выбирают это под каждый выстрел: близко и быстро —
// мишень, далеко и точно — мушка. Когда именно, решает игрок.
function toggleFocus() {
  if (covered()) onOptic = !onOptic;
  else if (range.pistol.sights.kind === 'dot') return;
  else settings.focus = settings.focus === 'target' ? sharp : 'target';
  if (!explained.has(story())) explainEyes();
  showSettings();
  save();
}

function toggleLamp() {
  if (range.pistol.fitted.light === 'none') return;
  settings.lamp = !settings.lamp;
  sound.wall();
  showLight();
  save();
}

// Яркость зала и фонарь. В темноте глаз привыкает, но не до конца.
function showLight() {
  setHall(settings.hall);
  eye.renderer.toneMappingExposure = 0.95 * settings.hall ** -0.35;
  weapon.shine(settings.lamp, gear.light.light.candela);
}

function setPull(index) {
  settings.pull = Math.max(0, Math.min(PULL_TIMES.length - 1, index));
  range.pullTime = PULL_TIMES[settings.pull];
  save();
}

// Медленное движение точное, быстрое — размашистое.
function applyMouse(dt) {
  if (!moved.x && !moved.y) return;
  const speed = Math.hypot(moved.x, moved.y) / dt;
  const gain = 0.00016 * settings.sensitivity * Math.min(5, 1 + (speed / 900) ** 1.3);
  if (Math.abs(moved.y) > 3) heading = null; // руку повели нарочно
  range.turnAim(moved.x * gain, -moved.y * gain);
  moved = { x: 0, y: 0 };
}

// ——— Настройки ———
const form = document.getElementById('settings');
const save = () => localStorage.setItem(STORE, JSON.stringify(settings));

const TEXT = ['target', 'pistol', 'sight', 'muzzle', 'light', 'trigger', 'level', 'focus', 'eyes', 'language', 'units']; // остальные — числа
const CHOICES = { target: Object.keys(targets), level: Object.keys(levels), focus: ['front', 'target', 'split'], eyes: ['one', 'right', 'left'], hall: [1, 0.25, 0.03], units: Object.keys(YARD) };
const options = (name, list) => form.elements[name].replaceChildren(...list.map(([value, text]) => new Option(text, value)));
const named = (name, ids) => options(name, ids.map((id) => [id, t(`${name}.${id}`)]));
function fillLists() {
  for (const [name, ids] of Object.entries(CHOICES)) named(name, ids);
  options('distance', DISTANCES.map((d) => [d, showDistance(d * yard())]));
  options('pistol', Object.values(pistols).map((p) => [p.id, t(`pistol.${p.id}`)]));
  options('language', Object.entries(LANGUAGES).map(([code, { name }]) => [code, name]));
}
fillLists();

// Что стоит на пистолете и что из этого вышло. Чего пистолет не принимает, того в списках нет.
function showGear() {
  const { pistol } = range;
  for (const [slot, list] of Object.entries(pistol.slots)) {
    named(slot, list);
    form.elements[slot].value = pistol.fitted[slot];
    form.elements[slot].disabled = walk.on || list.length < 2;
  }
  // Посреди упражнения условия не меняют: иначе серии не сравнить.
  for (const name of ['target', 'distance', 'pistol', 'level', 'shake', 'units']) form.elements[name].disabled = walk.on;
  const { trigger, doubleAction, body, rise } = pistol;
  const force = (p) => showForce(p.breakForce);
  const rows = [
    ['spec.mass', showMass(body.massLoaded)],
    [doubleAction ? 'spec.triggers' : 'spec.trigger', doubleAction ? `${force(doubleAction)}, ${force(trigger)}` : force(trigger)],
    ['spec.rise', percent(rise)],
    ['spec.rounds', pistol.capacity],
  ];
  document.getElementById('specs').innerHTML = rows.map(([name, value]) => `<div><dt>${t(name)}</dt><dd>${value}</dd></div>`).join('');
  document.body.classList.toggle('with-lamp', pistol.fitted.light !== 'none');
  document.body.classList.toggle('with-dot', pistol.sights.kind === 'dot');
  document.body.classList.toggle('with-cover', covered());
  document.body.classList.toggle('bare', ['sight', 'muzzle', 'light'].every((slot) => pistol.slots[slot].length < 2));
  document.body.classList.toggle('with-hammer', Boolean(doubleAction));
  document.body.classList.toggle('with-auto', Boolean(pistol.auto));
}

function showSettings() {
  for (const name of ['language', 'units', 'target', 'pistol', 'distance', 'level', 'eyes', 'hall', 'ghost', 'shake', 'fov', 'sensitivity', 'stick', 'drag', 'tiltGain', 'volume', 'muffs']) form.elements[name].value = settings[name];
  form.elements.target.value = walk.on ? range.target.id : settings.target; // в упражнении мишень своя
  showGear();
  named('focus', covered() ? ['target', 'optic'] : CHOICES.focus);
  form.elements.focus.value = gazing();
  form.elements.focus.disabled = range.pistol.sights.kind === 'dot' && !covered(); // через коллиматор смотрят на мишень, выбора тут нет
  for (const option of form.elements.distance.options) option.disabled = !walk.on && !reachable(targets[settings.target], Number(option.value));
  form.elements.distance.value = walk.on ? DISTANCES[walk.stages.length] : allowed(targets[settings.target]);
  form.elements.panel.checked = settings.panel;
  form.elements.tilt.checked = settings.tilt;
  form.elements.resist.checked = resistance.on;
  document.body.classList.toggle('with-tilt', settings.tilt);
  tilt.gain = settings.tiltGain;
  form.elements.ghostOut.value = percent(settings.ghost);
  form.elements.ghost.disabled = settings.eyes === 'one';
  form.elements.shakeOut.value = percent(settings.shake);
  document.body.classList.toggle('no-panel', !settings.panel);
  form.elements.fovOut.value = `${settings.fov}°`;
  form.elements.sensitivityOut.value = number(settings.sensitivity, 1);
  for (const name of ['stick', 'drag', 'tiltGain']) form.elements[`${name}Out`].value = number(settings[name], 1);
  form.elements.volumeOut.value = percent(settings.volume);
  form.elements.muffsOut.value = settings.muffs ? percent(settings.muffs) : t('muffs.off');
}
document.getElementById('console').addEventListener('input', (e) => {
  const { name, value, type, checked } = e.target;
  if (name === 'focus' && covered()) onOptic = value === 'optic';
  else settings[name] = type === 'checkbox' ? checked : TEXT.includes(name) ? value : Number(value);
  if (name === 'distance' || name === 'target') {
    chosenTarget();
    hud.console();
  }
  if (name in gear || name === 'pistol') equip();
  if (name === 'language') {
    translate();
    fillLists();
    showResistance();
    hud.console();
    hud.monitor();
  }
  if (name === 'units') {
    measure(value);
    fillLists();
    if (!range.shots.length) chosenTarget(); // было 10 метров, стало 10 ярдов; отстрелянное не трогаем
    hud.console();
    hud.monitor();
  }
  if (name === 'hall') showLight();
  if (name === 'level') range.body.level = levels[value];
  if (name === 'shake') steady();
  if (name === 'resist') resist(checked);
  if (name === 'eyes' && value !== 'one') leading = value;
  if (name === 'focus' && !covered()) gazeAt(value);
  if (name === 'sight') {
    onOptic = false;
    if (value === 'covered' && settings.eyes === 'one') settings.eyes = leading; // одному глазу за заклейкой ничего не видно
  }
  if (name === 'volume') sound.setVolume(settings.volume);
  if (name === 'muffs') sound.setMuffs(settings.muffs);
  showSettings();
  save();
});

// Вешает мишень. Карточки обучения говорят про чёрный круг, и попасть в него должно быть нетрудно:
// если у игрока выбрано другое, на время обучения висит круг, а его выбор остаётся в настройках.
let borrowed = false;
function chosenTarget() {
  const target = targets[settings.target], distance = allowed(target);
  borrowed = Boolean(lesson.step) && (target.id !== 'issf25' || distance > 10);
  range.newTarget(borrowed ? { target: targets.issf25, distance: 10 * yard() } : { target, distance: distance * yard() });
}

// Берёт выбранный пистолет с обвесом. Пока модель грузится, на рубеж не выйти.
let request = 0;
async function equip() {
  const mine = ++request;
  const pistol = chosenPistol();
  go.disabled = true;
  go.textContent = t('fetching');
  try {
    const next = await armory.take(pistol);
    if (mine !== request) return;
    weapon = next;
    range.equip(pistol);
    chosenTarget();
    showLight(); // до прогрева: с фонарём у каждой краски своя программа
    warmUp();
    hud.console();
  } catch (error) {
    if (mine !== request) return;
    settings.pistol = range.pistol.id;
    document.getElementById('results').textContent = t('fetching.failed', { error: error.message });
  }
  go.disabled = false;
  showSettings();
  save();
}

// ——— Обучение ———
const [other, fresh, drill] = ['other', 'fresh', 'drill'].map((id) => document.getElementById(id));
let swung = { x: 0, y: 0 }; // куда смотрели руки в прошлом кадре
function learn() {
  lesson.start();
  if (range.target.id !== 'issf25' || range.goal > 10 * yard()) chosenTarget();
}
function endLesson() {
  if (!lesson.step) return;
  lesson.stop();
  learned();
  if (borrowed) chosenTarget();
}
function learned() {
  if (settings.learned) return;
  settings.learned = true;
  save();
}
function teach(dt) {
  const { aim } = range.body;
  const point = lesson.step === 'sights' && !range.lowered ? range.aimPoint() : null;
  lesson.update(dt, { swing: Math.hypot(aim.x - swung.x, aim.y - swung.y), off: point && Math.hypot(point.x, point.y), effort: range.trigger.effort });
  swung = { x: aim.x, y: aim.y };
  if (lesson.step === 'done') learned();
  const dot = range.pistol.sights.kind === 'dot', last = range.shots.at(-1);
  coach.draw(walk.on ? walkCard(walk) : lesson.step ? lessonCard(lesson, { device, tilting, dot, blurred: gazing() !== 'target', value: last ? label(last) : '', borrowed: borrowed && showDistance(range.goal) }) : null);
}
document.querySelector('#coach button').addEventListener('click', endLesson);
go.addEventListener('click', () => {
  if (mode() === 'new') learn();
  begin();
});
other.addEventListener('click', () => {
  if (lesson.step) {
    endLesson();
    hud.console();
    return;
  }
  if (walk.on) {
    endWalk(walk.stop());
    hud.console();
    return;
  }
  if (settings.learned || range.shots.length) learn();
  learned();
  begin();
});
fresh.addEventListener('click', () => {
  chosenTarget();
  hud.console();
});

// ——— Упражнение с отходом ———
let runs = []; // последние проходы, по одному на каждый взгляд; сравнивают их, пока условия те же
let terms = '';
drill.addEventListener('click', () => {
  if (hud.again) gazeAt(hud.again);
  settings.learned = true;
  save();
  walk.start(yard());
  begin();
});
// Возвращает мишень игрока и готовит итог. run — null, если ни одной серии до конца не отстреляли.
function endWalk(run) {
  chosenTarget();
  if (!run) return;
  const now = JSON.stringify([range.pistol.id, range.pistol.fitted, settings.level, settings.shake, settings.units]);
  if (now !== terms) runs = [];
  terms = now;
  runs = [run, ...runs.filter((r) => r.way !== run.way)].slice(0, 3); // больше столбцов на телефон не влезет
  // Предлагаем тот взгляд, которым ещё не стреляли; третий — только тому, кто смотрит двумя глазами. Через коллиматор выбора нет.
  const ways = settings.eyes === 'one' ? ['front', 'target'] : ['front', 'target', 'split'];
  const again = range.pistol.sights.kind === 'dot' ? null : ways.find((way) => !runs.some((r) => r.way === way)) ?? null;
  hud.report(runs, again);
}
window.addEventListener('resize', () => {
  eye.resize();
  if (!running) hud.console();
});

// ——— Кадр ———
const matrix = new THREE.Matrix4();
function place(object, pose, turn) {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = turn;
  const [x, y, z] = pose.point([0, 0, 0]);
  matrix.set(m0, m1, m2, x + head.x, m3, m4, m5, y + head.y, m6, m7, m8, z + head.z, 0, 0, 0, 1);
  matrix.decompose(object.position, object.quaternion, object.scale);
}

// Опущенный пистолет держат ниже глаз и почти ровно, поэтому затвор виден сверху. Это только вид,
// на линии прицеливания поправка равна нулю.
const DIP = 0.34, across = new THREE.Vector3(1, 0, 0);
const wrist = new THREE.Vector3();
function dip(gun) {
  const angle = DIP * THREE.MathUtils.smoothstep(-range.body.aim.y, 0.16, 0.34);
  if (!angle) return;
  wrist.set(0, -0.075, 0.05).applyQuaternion(gun.quaternion).add(gun.position);
  gun.position.sub(wrist).applyAxisAngle(across, angle).add(wrist);
  gun.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(across, angle));
}

const WATCH = -0.47; // наклон головы при смене магазина, рад
const GRIP = new THREE.Vector3(0, -0.11, 0);
// Пистолет наведён на мишень: руки повёрнуты в её сторону, рад.
const reaches = ({ x, y }) => {
  const { plates: row } = range.target;
  if (!row) return Math.hypot(x, y) < 0.075;
  return Math.abs(x) < row.at(-1).x / range.distance + 0.05 && Math.abs(y - row[0].y / range.distance) < 0.06;
};
const beyond = (v, dead) => Math.sign(v) * Math.max(0, Math.abs(v) - dead);
let look = { x: 0, y: 0 };
const gaze = new THREE.Vector3(); // точка, на которую смотрит стрелок

function frame(dt) {
  applyPad(dt);
  if (resistance.on) resistance.set(running && device === 'pad' ? feelNow(range) : null);
  applyTouch(dt);
  if (running) {
    applyMouse(dt);
    glide(dt);
    // Пламя горит пару миллисекунд, но глаз видит его ещё около 60: первый кадр целиком, дальше гаснет.
    flash = Math.max(range.bursting && range.burst ? GLOW : 0, flash - dt / 0.06);
    range.single = Boolean(lesson.step) || walk.on; // там учатся одиночным
    range.advance(dt);
    casings.update(dt);
    nod.v += (-500 * nod.a - 32 * nod.v) * dt;
    nod.a += nod.v * dt;
  }
  const pose = range.gun();
  place(weapon.gun, pose, pose.turn);
  dip(weapon.gun);
  const armsOnly = range.gun({ withoutWrist: true });
  place(weapon.arms, armsOnly, armsOnly.turn);
  const { slide, trigger, change, magazine } = range;
  weapon.update({ slide, trigger, change, magazine, flash, away: range.away, head, aim: range.body.aim }, dt);

  // Голова смотрит на мишень и поворачивается, только если руки ушли далеко.
  // Пистолет опущен — смотрим вниз, на руки и стол.
  const aim = range.body.aim;
  const goal = { x: beyond(aim.x, 0.05), y: aim.y > 0 ? beyond(aim.y, 0.05) : (range.lowered ? 1.2 : 0.62) * beyond(aim.y, 0.08) };
  // Меняют магазин — смотрим на него.
  const { busy } = weapon.reload;
  goal.x += (aim.x - goal.x) * busy;
  goal.y += (WATCH - goal.y) * busy;
  const k = Math.min(1, dt / 0.15);
  look.x += (goal.x - look.x) * k;
  look.y += (goal.y - look.y) * k;
  eye.camera.rotation.set(look.y + nod.a, -look.x, 0);

  const aiming = reaches(aim);
  const onHands = busy > 0.3;
  const down = range.lowered || onHands;
  const { sights, mounts } = range.pistol;
  const way = gazing();
  const spot = way === 'optic' ? [0, sights.height, mounts.dot] : [0, 0, -sights.radius]; // место на прицеле, куда смотрят
  const onFront = ((way === 'front' || way === 'optic') && aiming) || down; // опустил — смотришь на руки
  const near = onHands ? gaze.copy(GRIP).applyMatrix4(weapon.gun.matrixWorld).distanceTo(head) : shooter.eyeToRearSight - spot[2];
  const converge = 1 / (onFront ? near : range.distance);
  const focus = way === 'split' && aiming ? 1 / near : converge; // глаза на мишени, а резкость на мушке
  if (onHands) { /* взгляд уже на рукоятке */ } else if (onFront) gaze.fromArray(pose.point(spot)).add(head);
  else gaze.set(range.plates ? aim.x * range.distance : 0, head.y, -range.distance);
  hung.update(range);
  if (hung.group.position.z !== -range.distance) hung.place(shooter.eyeHeight, range.distance); // едет
  hung.soften(eye.blurAt(range.distance));
  eye.render(scene, { focus, converge, at: gaze, fov: (down ? Math.max(settings.fov, 46) : settings.fov) * (eye.lift ? 0.68 : 1), eyes: settings.eyes, ghost: settings.ghost, cover: weapon.gun.visible ? weapon.cover : null }, dt);
  if (running) {
    const silent = sound.ctx && sound.ctx.state !== 'running';
    hud.status({
      pullIndex: settings.pull, eyes: settings.eyes, focus: way, device, captured,
      tip: silent && device === 'pad' ? t('hint.sound') : performance.now() < noTilt ? t('hint.tilt') : performance.now() < tipUntil && story() ? t(`hint.${story()}`) : '',
      lamp: range.pistol.fitted.light === 'none' ? null : settings.lamp,
    });
    if (settings.panel) fingerPanel.draw(range);
    teach(dt);
    const run = walk.update(dt);
    if (run) {
      endWalk(run);
      stop();
    }
  }
}

// Видеокарта готовит вещь, когда рисует её впервые, и на это уходит кадр-другой. Показываем ей
// вспышку, гильзу и стол с полом под заставкой, иначе запнутся первый выстрел и первая смена магазина.
function warmUp() {
  const { fov } = eye;
  eye.fov = 110;
  look.y = -0.4;
  range.slide.travel = 0.03; // видно патроны в окне затвора
  weapon.gun.visible = true;
  weapon.fire();
  flash = 1;
  casings.eject(new THREE.Vector3(0, head.y, -2));
  frame(0.001); // лежащая гильза
  casings.update(0.001);
  frame(0.001); // летящая, смазанная
  casings.clear();
  eye.fov = fov;
  look.y = 0;
  range.slide.travel = 0;
  flash = 0;
  weapon.gun.visible = false;
}

const pace = new Pace();
let previous = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - previous) / 1000));
  const ratio = window.app.frozen || document.hidden ? undefined : pace.next(now - previous, eye.renderer.getPixelRatio());
  previous = now;
  if (ratio) {
    eye.ratio = ratio;
    eye.resize();
  }
  if (!window.app.frozen) frame(dt);
  requestAnimationFrame(loop);
}

// Для отладки из консоли браузера: app.frozen = true, дальше кадры вручную — app.frame(0.01).
window.app = { range, eye, scene, settings, frame, setRunning, touch, tilt, lesson, walk, get weapon() { return weapon; }, sound, marks, pad, resistance, frozen: false };

hang();
showLight();
warmUp();
showSettings();
showResistance();
if (settings.resist) resistance.open(); // без вопросов: только если браузер помнит разрешение
sound.setVolume(settings.volume);
sound.setMuffs(settings.muffs);
hud.console();
requestAnimationFrame(loop);
