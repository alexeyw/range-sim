// Пишет текст в элемент; [Shift] в тексте становится нарисованной клавишей.
const shown = new WeakMap();

export function write(element, text) {
  if (shown.get(element) === text) return;
  shown.set(element, text);
  const parts = text.split(/(\[[^\]]+\])/).filter(Boolean);
  element.replaceChildren(...parts.map((s) => (s.startsWith('[') ? Object.assign(document.createElement('kbd'), { textContent: s.slice(1, -1) }) : s)));
}
