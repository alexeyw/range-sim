// Падающие пластины: стальные круги на петле у нижнего края.
//
// Пуля отдаёт пластине весь свой импульс. Чем выше над петлёй попал, тем больше закрутка:
// в середину и выше пластина падает сразу, у самой петли только качнётся.
const GRAVITY = 9.81;
const FLAT = Math.PI / 2;

export class Plates {
  constructor(target) {
    this.p = target;
    this.mass = Math.PI * target.radius ** 2 * target.thickness * target.density;
    this.inertia = 1.25 * this.mass * target.radius ** 2; // диск вокруг касательной
    this.stand();
  }

  // Ряд поднят.
  stand() {
    this.items = this.p.plates.map((at) => ({ ...at, tilt: 0, spin: 0, down: false, falling: false }));
    this.emptyFor = 0;
  }

  get left() {
    return this.items.filter((plate) => !plate.falling).length;
  }

  // Номер стоящей пластины, которую заденет пуля, или −1.
  at(x, y, bullet) {
    return this.items.findIndex((plate) => !plate.falling && Math.hypot(x - plate.x, y - plate.y) <= this.p.radius + bullet / 2);
  }

  // Возвращает true, если пластина упадёт.
  hit(index, y, momentum) {
    const plate = this.items[index];
    const arm = Math.max(0, y - (plate.y - this.p.radius));
    const energy = (momentum * arm) ** 2 / (2 * this.inertia) - this.p.latch;
    if (energy <= 0) {
      plate.spin = 0.9; // качнулась и встала обратно
      return false;
    }
    plate.falling = true;
    plate.spin = Math.sqrt((2 * energy) / this.inertia);
    return true;
  }

  // Возвращает события: 'down' — пластина легла, 'raised' — ряд поднялся.
  step(dt) {
    const events = [];
    for (const plate of this.items) {
      if (plate.down) continue;
      const pull = (this.mass * GRAVITY * this.p.radius) / this.inertia;
      plate.spin += dt * (plate.falling ? pull * Math.sin(plate.tilt) : -60 * plate.tilt - 9);
      plate.tilt += plate.spin * dt;
      if (!plate.falling && plate.tilt <= 0) plate.tilt = plate.spin = 0;
      if (plate.tilt >= FLAT) {
        plate.tilt = FLAT;
        plate.spin = 0;
        plate.down = true;
        events.push('down');
      }
    }
    if (this.items.every((plate) => plate.down)) {
      this.emptyFor += dt;
      if (this.emptyFor >= this.p.raiseAfter) {
        this.stand();
        events.push('raised');
      }
    }
    return events;
  }
}
