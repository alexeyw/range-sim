// Мишени. Размеры в метрах, начало координат — точка, в которую целятся.
//
// kind: rings — кольца с очками, zones — зоны картонной мишени, plates — падающие пластины.

// ISSF 25 м: правила ISSF 6.3.4.5, zielsport.at/fileadmin/Sport/Sparten/Scheiben-FP.pdf
export const issf25 = {
  id: 'issf25',
  kind: 'rings',
  paper: { width: 0.55, height: 0.55, lift: 0, color: '#e8e3d3' },
  tenDiameter: 0.05,
  ringStep: 0.05, // прибавка диаметра на каждое следующее кольцо
  innerTenDiameter: 0.025,
  blackDiameter: 0.2,
  lineWidth: 0.0004,
  numeralHeight: 0.01, // подписаны кольца 1–9, десятка без цифры
};

// Тренировочный круг на листе A2, перерисован с фото: отношение сторон 1 : 1,42 и диаметр пробоин;
// линейкой её никто не мерил, поэтому шаг колец может гулять на миллиметр-другой [оценка по фото].
export const training = {
  id: 'training',
  kind: 'rings',
  paper: { width: 0.42, height: 0.594, lift: 0.04, color: '#e6e8ea' }, // лист висит выше центра колец
  tenDiameter: 0.0365,
  ringStep: 0.0365,
  blackDiameter: 0.146,
  whiteTen: true, // десятка — белый круг посреди чёрного
  lineWidth: 0.001,
  numeralHeight: 0.0125,
  numeralWeight: 600,
  title: [['TRAINING TARGET', 0.124], ['PISTOL, 10 RINGS', 0.13]], // строка и её ширина
};

// Картонная мишень IPSC Classic: вытянутый восьмиугольник с зонами A, C и D, перфорацию зон с рубежа
// почти не видно. Контур и зона A — oploguns.com/en/blog/ipsc-target-dimensions-scoring-zones-poppers
// и airsoftshottimer.com/en/posts/uspsa-ipsc-target-dimensions. Верх зоны C там не назван [допущение].
// Очки — minor: 9 мм набирает major только с патроном мощнее обычного.
const AIM = 0.2; // точка прицеливания ниже верхнего края зачётного поля: середина зоны A
const octagon = (...corners) => {
  const half = corners.map(([x, y]) => [x / 100, AIM - y / 100]);
  return [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
};
export const ipsc = {
  id: 'ipsc',
  kind: 'zones',
  paper: { width: 0.46, height: 0.58, lift: AIM - 0.285, color: '#a9825a' },
  border: 0.005, // незачётная кромка
  zones: [
    { name: 'A', value: 5, shape: octagon([2.5, 2.5], [7.5, 19], [7.5, 27.5], [2.5, 35]) },
    { name: 'C', value: 3, shape: octagon([5, 0], [15, 19], [15, 33.5], [5, 45]) },
    { name: 'D', value: 1, shape: octagon([7.5, 0], [22.5, 19], [22.5, 38], [7.5, 57]) },
  ],
};

// Ряд падающих пластин. Диаметр и ближайшая дистанция — правила IPSC: круглые 20–30 см, до железа
// не ближе 7 м. Пластина стоит на петле; низкое попадание её только качнёт.
const SPACING = 0.27, PLATES = 6;
export const plates = {
  id: 'plates',
  kind: 'plates',
  nearest: 7,
  plates: Array.from({ length: PLATES }, (_, i) => ({ x: (i - (PLATES - 1) / 2) * SPACING, y: -0.3 })),
  radius: 0.1,
  thickness: 0.01,
  density: 7850,
  latch: 0.15, // Дж: столько съедает защёлка, пока пластина сходит с места [допущение]
  raiseAfter: 3, // с: упали все — ряд поднимается сам
};

export const targets = { issf25, training, ipsc, plates };
