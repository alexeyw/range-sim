import { gear } from '../config/gear.js';
import { fullsize } from '../config/fullsize.js';

// Собирает пистолет с обвесом в одно описание, с которым работает симуляция.
//
// Подброс. Толчок идёт по оси ствола, а держат пистолет ниже и сзади: у запястья. Угловая скорость
// после выстрела — это импульс на плечо, делённый на момент инерции всего, что качается в запястье.
// Подброс полноразмерного без обвеса проверен живым стрелком, остальные считаются от него.
const HANDS = 0.008; // кг·м²: сами кисти [допущение]
const ARMS = 2.2; // кг: сколько массы рук принимает толчок назад [допущение]

function inertia({ parts, body }) {
  const [, wy, wz] = body.wrist;
  return Object.values(parts).reduce((sum, [mass, y, z]) => sum + mass * ((y - wy) ** 2 + (z - wz) ** 2), HANDS);
}
const mass = ({ parts }) => Object.values(parts).reduce((sum, [m]) => sum + m, 0);
const lever = ({ body, sights }) => -sights.heightOverBore - body.wrist[1];

// Что пистолет принимает, а чего на нём не бывает; незнакомое заменяется первым вариантом.
export function fitting(pistol, chosen = {}) {
  return Object.fromEntries(Object.entries(pistol.slots).map(([slot, options]) => [slot, options.includes(chosen[slot]) ? chosen[slot] : options[0]]));
}

export function assemble(pistol, chosen) {
  const fitted = fitting(pistol, chosen);
  const item = (slot) => gear[slot][fitted[slot]];
  const { muzzleZ } = pistol.body;
  const at = { sight: pistol.mounts.dot, muzzle: muzzleZ, light: pistol.mounts.light };
  const parts = { ...pistol.parts };
  for (const [slot, z] of Object.entries(at)) {
    const { part } = item(slot);
    if (part) parts[slot] = [part[0], part[1], part[2] + z];
  }
  const sport = fitted.trigger === 'sport';
  const built = {
    ...pistol,
    fitted,
    parts,
    // height — линия прицеливания над штатной: через коллиматор смотрят выше.
    sights: { kind: 'iron', height: 0, ...pistol.sights, ...item('sight').sights },
    body: { ...pistol.body, massLoaded: mass({ parts }), flashZ: muzzleZ - (item('muzzle').length ?? 0) },
    trigger: sport ? { ...pistol.trigger, ...pistol.sportTrigger } : pistol.trigger,
    doubleAction: pistol.doubleAction && (sport ? { ...pistol.doubleAction, ...pistol.sportDoubleAction } : pistol.doubleAction),
  };
  const reference = fullsize;
  const heavier = inertia(built) / inertia(reference);
  const gas = item('muzzle').gas ?? 1;
  const kick = (lever(pistol) / lever(reference)) * gas / heavier;
  const { recoil } = reference;
  built.recoil = {
    ...recoil,
    ...pistol.recoil,
    muzzleRise: recoil.muzzleRise * kick,
    muzzleSide: recoil.muzzleSide / heavier,
    back: (recoil.back * (mass(reference) + ARMS)) / (mass(built) + ARMS),
    closeDip: recoil.closeDip / heavier,
  };
  // Тяжёлый перед труднее раскачать: и дрожи, и отдаче. По этой доле медленнее и возврат.
  built.load = heavier;
  // Насколько высоко подскочит ствол по сравнению с полноразмерным без обвеса.
  built.rise = kick * Math.sqrt(heavier);
  return built;
}
