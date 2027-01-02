// Переводы: одни и те же ключи, подстановки и формы числа во всех языках.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gear } from '../src/config/gear.js';
import { pistols } from '../src/config/pistols.js';
import { levels } from '../src/config/shooter.js';
import { targets } from '../src/config/targets.js';
import { CAUSES, direction } from '../src/sim/analysis.js';
import { STEPS } from '../src/view/lesson.js';
import { button, customary, LANGUAGES, measure, nameButtons, percent, preferred, seconds, showDistance, showForce, showMass, showSize, speak, t, YARD } from '../src/words/index.js';

const all = Object.entries(LANGUAGES);
const russian = LANGUAGES.ru.words;
const forms = (text) => (typeof text === 'object' ? Object.values(text) : [text]);
const slots = (text) => [...new Set(forms(text).flatMap((s) => s.match(/\{\w+\}/g) ?? []))].sort();
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('в каждом языке те же ключи, что в русском', () => {
  for (const [code, { words }] of all) assert.deepEqual(Object.keys(words).sort(), Object.keys(russian).sort(), code);
});

test('подстановки в переводе не потеряны и не выдуманы', () => {
  for (const [code, { words }] of all) for (const key of Object.keys(russian)) assert.deepEqual(slots(words[key]), slots(russian[key]), `${code} ${key}`);
});

test('пустых строк нет, кириллица только в русском', () => {
  for (const [code, { words }] of all) {
    for (const [key, text] of Object.entries(words)) {
      for (const s of forms(text)) {
        assert.ok(s.trim(), `${code} ${key}`);
        if (code !== 'ru') assert.doesNotMatch(s, /[А-Яа-яЁё]/, `${code} ${key}`);
      }
    }
  }
});

test('формы числа есть для каждого количества до 100', () => {
  for (const [code, { words, locale }] of all) {
    const rules = new Intl.PluralRules(locale);
    for (const [key, text] of Object.entries(words)) {
      if (typeof text !== 'object') continue;
      for (let n = 0; n <= 100; n++) assert.ok(text[rules.select(n)], `${code} ${key}: нет формы для ${n}`);
    }
  }
});

test('каждый ключ нужен, и каждый нужный есть', () => {
  const files = ['src/main.js', 'src/words/index.js', ...['src/view', 'src/sim'].flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).map((f) => `${d}/${f}`))];
  const code = files.map(read).join('\n');
  const used = new Set([...read('index.html').matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]));
  for (const key of used) assert.ok(key in russian, `в index.html лишний ключ ${key}`);
  const add = (group, ids) => ids.forEach((id) => { assert.ok(`${group}.${id}` in russian, `нет ${group}.${id}`); used.add(`${group}.${id}`); });
  for (const [slot, list] of Object.entries(gear)) add(slot, Object.keys(list));
  add('pistol', Object.keys(pistols));
  add('target', Object.keys(targets));
  add('level', Object.keys(levels));
  add('cause', CAUSES);
  add('to', [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [-1, -1], [1, 1], [1, -1]].map(([x, y]) => direction(x, y)));
  add('hall', ['1', '0.25', '0.03']);
  add('units', Object.keys(YARD));
  add('focus', ['front', 'target', 'split', 'optic']);
  add('eyes', ['one', 'right', 'left']);
  add('hint.eyes', ['front', 'target', 'split']);
  for (const thing of ['pistol', 'target']) add(`hint.alike.${thing}`, ['left', 'right']);
  add('hint.cover', ['target', 'optic', 'one']);
  add('stage', [...read('src/view/finger.js').match(/STAGES = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]));
  for (const device of ['mouse', 'pad', 'touch']) add(`hint.${device}`, ['lowered', 'empty', 'first']);
  for (const device of ['mouse', 'pad']) add(`hint.${device}`, ['idle', 'iron']);
  add('lesson', STEPS);
  for (const step of ['aim', 'press', 'breath', 'done']) add(`lesson.${step}`, ['mouse', 'pad', 'touch']);
  add('lesson.aim', ['tilt']);
  add('lesson.sights', ['iron', 'dot']);
  add('lesson.result', ['text']);
  add('lesson.skip', ['mouse', 'pad']);
  add('walk.again', ['front', 'target', 'split']);
  add('walk.way', ['front', 'target', 'split', 'optic', 'mixed']);
  add('resist', ['chrome', 'mouse', 'failed']);
  add('open.one', ['word']);
  add('open.two', ['word']);
  for (const key of Object.keys(russian)) assert.ok(used.has(key) || code.includes(`'${key}'`), `ключ ${key} никто не берёт`);
});

// У DualSense крестик стоит на месте A: назови игра кнопку «X», игрок нажмёт не то.
test('с DualSense кнопки названы его знаками, и только в текстах про контроллер', () => {
  const pads = Object.keys(russian).filter((key) => /(^|\.)pad(\.|$)/.test(key));
  for (const [code] of all) {
    speak(code);
    nameButtons(false);
    const before = Object.fromEntries(Object.keys(russian).map((key) => [key, t(key, { n: 1 })]));
    nameButtons(true);
    for (const key of Object.keys(russian)) {
      const text = t(key, { n: 1 });
      if (!pads.includes(key)) assert.equal(text, before[key], `${code} ${key}`);
      else assert.doesNotMatch(text, /(^|[^\p{L}])(RT|LT|Menu|View|[ABXY])(?!\p{L})/u, `${code} ${key}`);
    }
    assert.match(t('hint.pad.first'), /R2.*L2.*▢.*△.*◯.*Options/s, code);
    assert.equal(t('hint.pad.iron').match(/\[([^\]]+)\]/g).join(), '[Options],[▢],[✕]', code);
    assert.ok(t('pad.offer').includes('Xbox'));
  }
  assert.equal(button('X'), '▢');
  nameButtons(false);
  assert.equal(button('X'), 'X');
  speak('en');
});

test('язык браузера: первый знакомый, иначе английский', () => {
  assert.equal(preferred(['pt-BR', 'es-CL', 'en']), 'es');
  assert.equal(preferred(['zh-TW']), 'zh');
  assert.equal(preferred(['pt-BR']), 'en');
  assert.equal(preferred([]), 'en');
});

test('числа, единицы и склонения по правилам языка', () => {
  const plain = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
  speak('ru');
  assert.deepEqual([1, 3, 17, 21].map((n) => t('rounds', { n })), ['патрон', 'патрона', 'патронов', 'патрон']);
  assert.equal(plain(t('shots', { n: 2, distance: showDistance(10) })), '2 выстрела на 10 м');
  assert.equal(plain(showSize(0.0123, 1)), '12,3 мм');
  assert.equal(plain(percent(0.93)), '93 %');
  assert.equal(seconds(0.12, 1, 2), '0,12 с');
  assert.equal(seconds(0.2, 1, 2), '0,2 с');
  speak('en');
  assert.equal(t('shots', { n: 1, distance: showDistance(10) }), '1 shot at 10 m');
  assert.equal(percent(0.93), '93%');
  speak('zh');
  assert.equal(t('shots', { n: 5, distance: showDistance(10) }), '10米，共 5 发');
});

test('ярды, фунты, унции и дюймы', () => {
  const all = () => [showDistance(10 * YARD.imperial), showDistance(10), showForce(26), showMass(0.795), showSize(0.0123), showSize(0.0123, 1)].map((s) => s.replace(/\s/g, ' '));
  speak('en');
  assert.deepEqual(all(), ['9.1 m', '10 m', '26 N', '795 g', '12 mm', '12.3 mm']);
  measure('imperial');
  assert.deepEqual(all(), ['10 yd', '10.9 yd', '5.8 lb', '28.0 oz', '0.5 in', '0.48 in']);
  measure('metric');
});

test('единицы до выбора игрока — по часовому поясу', () => {
  for (const zone of ['America/New_York', 'America/Los_Angeles', 'America/Indiana/Knox', 'US/Pacific', 'Pacific/Honolulu']) assert.equal(customary(zone), 'imperial', zone);
  for (const zone of ['America/Toronto', 'America/Mexico_City', 'America/Argentina/Salta', 'Europe/Madrid', 'UTC', undefined]) assert.equal(customary(zone), 'metric', zone);
});

// Клавиши игра узнаёт по месту, а в справке они названы буквой. Совпадает это, только пока буква стоит
// на одном месте в QWERTY, QWERTZ и AZERTY: на французской клавиатуре на месте Q нарисована A.
test('буквенные клавиши одни и те же во всех раскладках и все названы в справке', () => {
  const letters = [...read('src/main.js').matchAll(/^  Key([A-Z]):/gm)].map((m) => m[1]);
  assert.ok(letters.length >= 4, `нашлись ${letters}`);
  const page = read('index.html');
  for (const letter of letters) {
    assert.doesNotMatch(letter, /[QWAZYM]/, `клавиша ${letter} гуляет по раскладкам`);
    assert.ok(page.includes(`<kbd>${letter}</kbd>`), `в справке нет клавиши ${letter}`);
  }
});
