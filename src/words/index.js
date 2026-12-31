// Тексты игры. Новый язык: положи рядом файл с теми же ключами, что в ru.js, и впиши его сюда;
// test/words.test.js проверит, что ничего не забыто.
import de from './de.js';
import en from './en.js';
import es from './es.js';
import fr from './fr.js';
import hi from './hi.js';
import it from './it.js';
import ru from './ru.js';
import zh from './zh.js';

export const LANGUAGES = {
  en: { name: 'English', locale: 'en', words: en },
  es: { name: 'Español', locale: 'es', words: es },
  fr: { name: 'Français', locale: 'fr', words: fr },
  de: { name: 'Deutsch', locale: 'de', words: de },
  it: { name: 'Italiano', locale: 'it', words: it },
  ru: { name: 'Русский', locale: 'ru', words: ru },
  zh: { name: '简体中文', locale: 'zh-CN', words: zh },
  hi: { name: 'हिन्दी', locale: 'hi', words: hi },
};

let words, locale, plural;
export function speak(code) {
  ({ words, locale } = LANGUAGES[code]);
  plural = new Intl.PluralRules(locale);
}
speak('en');

// Первый из языков браузера, на котором игра говорит; иначе английский.
export const preferred = (wanted) => wanted.map((tag) => tag.split('-')[0]).find((code) => code in LANGUAGES) ?? 'en';

// Кнопки контроллера в текстах названы как у Xbox. На DualSense на тех же местах другие знаки, а крестик
// и вовсе стоит там, где у Xbox A.
const SONY = { RT: 'R2', LT: 'L2', A: '✕', B: '◯', X: '▢', Y: '△', Menu: 'Options', View: 'Create' };
const BUTTON = /(^|[^\p{L}])(RT|LT|Menu|View|[ABXY])(?!\p{L})/gu;
let sony = false;
export const nameButtons = (dualSense) => { sony = dualSense; };
export const button = (name) => (sony ? SONY[name] : name);

// Текст по ключу. {имя} заменяется значением; форму слова при числе выбирает n.
export function t(key, values = {}) {
  let text = words[key] ?? key;
  if (typeof text === 'object') text = text[plural.select(values.n)] ?? text.other;
  if (sony && /(^|\.)pad(\.|$)/.test(key)) text = text.replace(BUTTON, (_, before, name) => before + button(name));
  return text.replace(/\{(\w+)\}/g, (_, name) => (typeof values[name] === 'number' ? number(values[name]) : values[name]));
}

export const number = (v, digits = 0, options) => v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, ...options });
export const percent = (v) => number(v, 0, { style: 'percent' });
const unit = (v, name, digits, options) => number(v, digits, { style: 'unit', unit: name, ...options });

// Единицы. Внутри игра считает в метрах, килограммах и ньютонах, а показывает то, что привычно игроку.
// YARD — сколько метров в единице, которой меряют дистанцию.
export const YARD = { metric: 1, imperial: 0.9144 };
let imperial = false;
export const measure = (units) => { imperial = units === 'imperial'; };
export const yard = () => (imperial ? YARD.imperial : YARD.metric);
// Ярды и фунты нужны в США. Узнаём их по часовому поясу: английский (США) стоит в браузерах по всему миру.
const USA = /^(US\/.+|Pacific\/Honolulu|America\/(New_York|Detroit|Chicago|Menominee|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Indianapolis|Louisville|(Indiana|Kentucky|North_Dakota)\/.+))$/;
export const customary = (zone) => (USA.test(zone) ? 'imperial' : 'metric');

export const showDistance = (v) => unit(imperial ? v / YARD.imperial : v, imperial ? 'yard' : 'meter', 0, { maximumFractionDigits: 1 });
// digits — знаков для миллиметров; дюйм крупнее, ему нужен ещё один.
export const showSize = (v, digits = 0) => (imperial ? unit(v / 0.0254, 'inch', digits + 1) : unit(v * 1000, 'millimeter', digits));
export const showMass = (v) => (imperial ? unit(v / 0.0283495, 'ounce', 1) : unit(v * 1000, 'gram'));
export const showForce = (v) => (imperial ? unit(v / 4.44822, 'pound', 1) : t('unit.N', { value: number(v) }));
export const seconds = (v, least, most = least) => t('unit.s', { value: number(v, least, { maximumFractionDigits: most }) });
