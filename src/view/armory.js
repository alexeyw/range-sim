import { loadPistol } from './assets.js';
import { buildPistol, makeFinishes } from './pistol.js';

// Пистолеты в тире. Модель загружается, когда пистолет берут впервые, дальше хранится готовой.
export class Armory {
  constructor(scene, assets) {
    this.scene = scene;
    this.kit = { ...assets, finishes: makeFinishes(assets) };
    this.weapons = new Map();
    this.weapon = null;
  }

  async take(pistol) {
    const { id, model = id } = pistol; // автоматический выглядит как полноразмерный, и модель у них одна
    if (!this.weapons.has(model)) {
      const weapon = buildPistol(pistol, await loadPistol(pistol), this.kit);
      this.weapons.set(model, weapon);
      this.scene.add(weapon.gun, weapon.arms);
      weapon.gun.visible = false;
    }
    const next = this.weapons.get(model);
    if (this.weapon && this.weapon !== next) this.weapon.gun.visible = false;
    this.weapon = next;
    next.fit(pistol);
    return next;
  }
}
