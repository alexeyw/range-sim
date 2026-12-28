// Патрон 9×19 с пулей 124 грана. Все числа — типовые значения [допущение].
export const fmj124 = {
  id: 'fmj124',
  mass: 0.00804,
  diameter: 0.00901,
  muzzleVelocity: 360, // из ствола 114 мм
  perBarrel: 400, // м/с на метр ствола: длиннее ствол — быстрее пуля
  testBarrel: 0.114,
  velocitySpread: 4,
  dragCoefficient: 0.35,
};
