import { fullsize } from './fullsize.js';

// Курковый: курок, самовзвод, алюминиевая рамка.
//   [таблица]   — таблица размеров с сайта любителей, из вторых рук
//   [обзор]     — обзоры и карточки магазинов: самовзвод около 12 фунтов, со взведённым курком 4–5,5
//   [допущение] — подобрано на глаз
export const hammerfired = {
  id: 'hammerfired',
  hands: 'hands-hammerfired', // models/hands-hammerfired.glb
  capacity: 15, // [таблица]

  sights: {
    radius: 0.155, // [таблица]
    frontWidth: 0.0032, // [допущение]
    notchWidth: 0.0034, // [допущение]
    notchDepth: 0.0026, // [допущение]
    marks: 'dots', // три белые точки
    heightOverBore: 0.0165, // [допущение]
    zeroDistance: 25, // [допущение]
  },

  body: {
    barrelLength: 0.125, // [таблица]
    slideLength: 0.197, // [допущение]
    slideWidth: 0.028, // [допущение]
    overallLength: 0.217, // [таблица]
    heightWithMag: 0.137, // [таблица]
    massLoaded: 1.15, // 0,975 с пустым магазином [таблица] и 15 патронов
    wrist: [0, -0.076, 0.088], // ствол над рукой выше, чем у пистолетов с ударником [допущение]
    muzzleZ: -0.172, // [допущение]
  },

  parts: { slide: [0.46, -0.0165, -0.078], frame: [0.42, -0.06, -0.045], magazine: [0.27, -0.09, 0.006] }, // [допущение]

  // Под коллиматор и дульное устройство у него нет ни площадки, ни резьбы, под фонарь — планки.
  slots: { sight: ['stock'], muzzle: ['none'], light: ['none'], trigger: ['stock', 'sport'] },
  mounts: { dot: -0.045, light: -0.15 }, // места на случай, если обвес появится
  // Как в assets/hammerfired.py. cocked — насколько повёрнут взведённый курок, рад [допущение].
  works: { well: [0, -1, 0.27], stop: [-0.0365, -0.0548], cocked: 0.95 },

  // Курок взведён: крючок стоит сзади, ход короткий. [обзор, доли хода — допущение]
  trigger: {
    breakForce: 21, wallForce: 7, startForce: 3, overtravelForce: 5,
    restAt: 0.0062, wallAt: 0.0098, breakAt: 0.0112, fullTravel: 0.0128, resetAt: 0.0078, wallShare: 0.5,
  },
  // Курок спущен: палец отводит его сам. [обзор, доли хода — допущение]
  doubleAction: {
    breakForce: 53, wallForce: 44, startForce: 16, overtravelForce: 5,
    wallAt: 0.0092, breakAt: 0.0112, fullTravel: 0.0128, resetAt: 0.0078, wallShare: 0.72,
  },
  sportTrigger: { breakForce: 15, wallForce: 5, startForce: 2 }, // [допущение]
  sportDoubleAction: { breakForce: 36, wallForce: 30, startForce: 11 }, // мягкая боевая пружина [допущение]

  lockTime: 0.0055, // курку лететь дольше, чем ударнику [допущение]
  recoil: { slideTravel: 0.046, spread: fullsize.recoil.spread },
  reload: fullsize.reload,
  spread: 0.00055, // [допущение]
};
