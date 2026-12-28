import { fullsize } from './fullsize.js';

// Короткий затвор: рамка и рукоятка от полноразмерного, затвор и ствол на 12 мм короче.
// [паспорт] — данные производителя пистолета таких размеров
export const shortslide = {
  ...fullsize,
  id: 'shortslide',
  sights: { ...fullsize.sights, radius: 0.153 }, // [паспорт]
  body: {
    ...fullsize.body,
    barrelLength: 0.102, // [паспорт]
    slideLength: 0.174, // [паспорт]
    overallLength: 0.189, // [паспорт]
    massLoaded: 0.86, // [паспорт]
    muzzleZ: -0.162,
  },
  parts: { slide: [0.405, -0.016, -0.075], frame: [0.165, -0.055, -0.048], magazine: [0.29, -0.085, 0] }, // [допущение]
};
