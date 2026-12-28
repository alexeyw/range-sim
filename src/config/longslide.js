import { fullsize } from './fullsize.js';

// Длинный затвор: рамка полноразмерного, затвор и ствол на 21 мм длиннее, спуск чуть легче.
// [паспорт] — данные производителя пистолета таких размеров
export const longslide = {
  ...fullsize,
  id: 'longslide',
  // По паспорту 191 мм, но столько не помещается перед целиком, который у нас стоит в 12 мм от
  // среза затвора: мушку сдвинули назад на 3 мм.
  sights: { ...fullsize.sights, radius: 0.188 },
  body: {
    ...fullsize.body,
    barrelLength: 0.135, // [паспорт]
    slideLength: 0.207, // [паспорт]
    overallLength: 0.222, // [паспорт]
    massLoaded: 0.98, // [паспорт]
    muzzleZ: -0.195,
  },
  trigger: { ...fullsize.trigger, breakForce: 24 }, // [паспорт]
  parts: { ...fullsize.parts, slide: [0.525, -0.016, -0.0915] }, // [допущение]
};
