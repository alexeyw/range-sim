// Картинка прицела в момент выстрела: как глаз видел мушку в прорези целика или точку в окне коллиматора.
// Размеры настоящие, в миллиметрах на расстоянии целика. Мушка дальше него, поэтому кажется уже.
const MM = 1000;
const COLORS = { light: '#ddd8c9', rear: '#16181b', front: '#454b53', paint: '#efeee6', fiber: '#ff4326', body: '#24272c', glass: '#a9b8b4', tape: '#3b3d3f', dot: '#f3200c' };

// Что куда нарисовать. shot.seen — сдвиг верха мушки от середины прорези, shot.sight — точки от середины окна.
export function sightPicture({ dot, seen, sight }, sights, eyeToRear) {
  if (dot) {
    const { width, height } = sights.window;
    const x = sight.x * MM, y = sight.y * MM, w = width * MM, h = height * MM;
    return { window: { w, h }, dot: Math.abs(x) < w / 2 && Math.abs(y) < h / 2 ? { x, y } : null };
  }
  const shrink = eyeToRear / (eyeToRear + sights.radius);
  return {
    notch: { w: sights.notchWidth * MM, depth: sights.notchDepth * MM },
    front: { x: seen.x * MM, y: seen.y * MM, w: sights.frontWidth * MM * shrink },
    shrink,
  };
}

const n = (v) => Number(v.toFixed(3));
const rect = (x, y, w, h, color, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${color}"${more}/>`;
const disc = (x, y, r, color, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}"${more}/>`;

// Метки на прицеле. Места и размеры — как у моделей: assets/striker.py и assets/hammerfired.py.
const MARKS = {
  outline: { front: [2, 1.15], rear: ({ w, depth }) => {
    const a = w / 2 + 0.6, b = w / 2 + 1.45;
    return `<path fill="${COLORS.paint}" d="M${n(-b)} .35V${n(depth + 1.45)}H${n(b)}V.35H${n(a)}V${n(depth + 0.6)}H${n(-a)}V.35z"/>`;
  } },
  dots: { front: [1.75, 0.95], rear: () => disc(-4.3, 1.95, 0.95, COLORS.paint) + disc(4.3, 1.95, 0.95, COLORS.paint) },
  fiber: { front: [1.35, 0.75], rear: () => '' },
};

// Рисунок целиком. close — только прорезь и без меток на целике: на маленькой картинке важен просвет
// по бокам мушки, а метки его забивают. Ось y у SVG смотрит вниз.
export function drawPicture(shot, sights, eyeToRear, { close = false, title = '' } = {}) {
  const p = sightPicture(shot, sights, eyeToRear);
  const svg = (box, inside) => `<svg class="sight" viewBox="${box}" role="img"><title>${title}</title>${inside}</svg>`;
  if (shot.dot) {
    const { w, h } = p.window, r = 5.5;
    const pane = `M${-w / 2} ${h / 2}V${-h / 2 + r}q0-${r} ${r}-${r}H${w / 2 - r}q${r} 0 ${r} ${r}V${h / 2}z`;
    return svg('-20 -10 40 20', rect(-20, -10, 40, 20, COLORS.light)
      + `<path fill="${sights.covered ? COLORS.tape : COLORS.glass}" stroke="${COLORS.body}" stroke-width="2.4" d="${pane}"/>` + rect(-15, h / 2, 30, 4, COLORS.body)
      + (p.dot ? disc(p.dot.x, -p.dot.y, 2, COLORS.dot, ' opacity=".25"') + disc(p.dot.x, -p.dot.y, 1.1, COLORS.dot) : ''));
  }
  const { notch, front, shrink } = p;
  const kind = sights.kind === 'fiber' ? 'fiber' : sights.marks;
  const [down, r] = MARKS[kind].front;
  // Целик ближе к глазу и закрывает мушку, если она ушла за край прорези.
  const rear = `<path fill="${COLORS.rear}" d="M-9 0H${n(-notch.w / 2)}V${n(notch.depth)}H${n(notch.w / 2)}V0H9V9H-9z"/>`;
  return svg(close ? '-3.6 -0.9 7.2 3.6' : '-6.8 -2 13.6 6.8', rect(-9, -4, 18, 12, COLORS.light)
    + rect(front.x - front.w / 2, -front.y, front.w, 9, COLORS.front)
    + disc(front.x, -front.y + down * shrink, r * shrink, kind === 'fiber' ? COLORS.fiber : COLORS.paint)
    + rear + (close ? '' : MARKS[kind].rear(notch)));
}
