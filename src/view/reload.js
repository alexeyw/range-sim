import * as THREE from 'three';
import { HIT } from './sound.js';

// Смена магазина глазами стрелка: пистолет подносят к себе и кладут набок, левая рука забирает
// старый магазин, уносит его вниз и возвращается с полным. Когда что происходит, решает
// симуляция (pistol.reload): по тем же моментам играет звук.
//
// Позы кистей посчитаны в assets/grip.py, здесь только пути между ними. Все пути — в осях пистолета.
const POPPED = 0.022; // на столько магазин выталкивает сам, дальше его тянет рука, м
const CLEAR = 0.128; // магазин целиком вне рукоятки, м

// Где пистолет, пока меняют магазин: относительно головы, м и рад.
const WORK = { at: new THREE.Vector3(0.045, -0.165, -0.43), turn: new THREE.Euler(0.30, 0.16, -0.80, 'YXZ') };
const AWAY = new THREE.Vector3(-0.10, -0.30, 0.10); // куда уходит рука за новым магазином, м
const ELBOWS = { right: new THREE.Vector3(0.23, -0.47, 0.02), left: new THREE.Vector3(-0.24, -0.50, 0.02) };

const ramp = (t, from, to) => THREE.MathUtils.smootherstep(t, from, to);
const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();

export class Reload {
  constructor({ gun, hands, timing, works }) {
    this.gun = gun;
    this.well = new THREE.Vector3(...works.well).normalize(); // куда выходит магазин
    this.stop = works.stop;
    this.t = timing;
    this.magazine = gun.getObjectByName('MagazineGroup');
    this.rounds = ['Rounds', 'Bullets'].map((name) => gun.getObjectByName(name));
    this.levers = ['SlideStop', 'SlideStopRight'].map((name) => gun.getObjectByName(name)).filter(Boolean); // у куркового рычаг только слева
    this.left = hands.getObjectByName('LeftHand');
    const mark = (name) => hands.getObjectByName(name);
    this.joints = {
      right: { wrist: mark('RightWrist').position, elbow: mark('RightElbow').position },
      left: { wrist: mark('LeftWrist').position, elbow: mark('LeftElbow').position },
    };
    // Кисть под донцем вставленного магазина.
    const under = mark('LeftAtMagazine');
    this.under = { turn: under.quaternion.clone(), wrist: this.joints.left.wrist.clone().applyQuaternion(under.quaternion).add(under.position) };
    this.lever = 0;
    this.workTurn = q().setFromEuler(WORK.turn);
    // Что сейчас делают руки; pistol.js переносит это в формы кистей.
    this.shape = { open: 0, hold: 0, eject: 0, drop: 0 };
    this.busy = 0; // 0 — пистолет на линии, 1 — у груди, меняют магазин
    this.apart = 0; // левая рука не на рукоятке
  }

  // Ставит пистолет, левую кисть и магазин. aim — куда повёрнуты руки, magazine — патронов в пистолете.
  update({ change, head, aim, magazine, slide: { travel, locked } }, dt) {
    this.lever += ((locked ? 1 : 0) - this.lever) * Math.min(1, dt / 0.012);
    for (const lever of this.levers) this.#tilt(lever, 0.075 * this.lever);
    const { shape } = this;
    if (!change) {
      this.busy = this.apart = shape.open = shape.hold = shape.eject = shape.drop = 0;
      this.left.position.set(0, 0, 0);
      this.left.quaternion.identity();
      this.magazine.position.set(0, 0, 0);
      this.magazine.quaternion.identity();
      // За закрытым затвором патронов не видно, иначе они просвечивают в щель под ним.
      for (const r of this.rounds) r.visible = magazine > 1 && travel > 0.004;
      return;
    }
    const { time: t } = change;
    const { out, in: seated, slide } = this.t;
    const end = change.locked ? this.t.ready : this.t.readyClosed;
    const swap = (out + seated) / 2; // рука внизу, магазин сменился
    const hit = seated + HIT.in;
    const home = change.locked ? slide + 0.12 : seated + 0.5; // левая снова на рукоятке

    // Пистолет: к груди и обратно; новый магазин слегка подбрасывает его вверх.
    this.busy = ramp(t, 0, out - 0.08) * (1 - ramp(t, end - 0.45, end));
    const since = t - hit;
    const bump = since > 0 ? 0.007 * Math.exp(-15 * since) * Math.sin(38 * since) : 0;
    this.#place(head, aim, bump, t);

    // Магазин: сколько он вышел из рукоятки.
    const pop = POPPED * THREE.MathUtils.clamp((t - out - 0.02) / (HIT.out - 0.02), 0, 1) ** 2;
    const fallen = pop + (CLEAR - POPPED) * ramp(t, out + 0.15, out + 0.42);
    const pushed = THREE.MathUtils.clamp((t - (seated - 0.3)) / (hit - (seated - 0.3)), 0, 1);
    const rising = CLEAR * (1 - pushed ** 1.8);
    const old = t < swap;
    for (const r of this.rounds) r.visible = !old || change.rounds > 0;

    // Левая кисть: рукоятка → под донце → вниз за новым → под донце → рукоятка.
    const grip = { wrist: this.joints.left.wrist, turn: q() };
    const under = (s) => ({ wrist: v().copy(this.under.wrist).addScaledVector(this.well, s), turn: this.under.turn });
    const offset = v().copy(AWAY).applyQuaternion(q().copy(this.gun.quaternion).invert());
    const away = { wrist: under(CLEAR).wrist.add(offset), turn: this.under.turn };
    const around = v().copy(this.well).multiplyScalar(0.05).add(new THREE.Vector3(-0.045, 0, -0.01)); // обойти правую руку
    let hand;
    if (t < out + 0.15) hand = between(grip, under(POPPED), ramp(t, 0.12, out - 0.03), around);
    else if (old) hand = between(under(fallen), away, ramp(t, out + 0.3, swap));
    else if (t < seated - 0.3) hand = between(away, under(CLEAR), ramp(t, swap, seated - 0.32));
    else if (t < hit) hand = under(rising);
    else hand = between(under(0), grip, ramp(t, hit + 0.07, home), around);
    this.left.quaternion.copy(hand.turn);
    this.left.position.copy(hand.wrist).sub(v().copy(this.joints.left.wrist).applyQuaternion(hand.turn));

    // Магазин едет по шахте сам, а вне её — вместе с кистью.
    const inHand = t > out + 0.15 && t < hit;
    if (inHand) {
      const turn = q().copy(hand.turn).multiply(q().copy(this.under.turn).invert());
      this.magazine.quaternion.copy(turn);
      this.magazine.position.copy(hand.wrist).sub(v().copy(this.under.wrist).applyQuaternion(turn));
    } else {
      this.magazine.quaternion.identity();
      this.magazine.position.copy(this.well).multiplyScalar(t < hit ? pop : 0);
    }

    shape.hold = ramp(t, out + 0.08, out + 0.2) * (1 - ramp(t, seated - 0.2, seated - 0.06));
    shape.open = Math.max(0, ramp(t, 0.06, 0.26) * (1 - ramp(t, home - 0.26, home)) - shape.hold);
    shape.eject = ramp(t, out - 0.2, out - 0.04) * (1 - ramp(t, out + 0.16, out + 0.36));
    shape.drop = change.locked ? ramp(t, slide - 0.28, slide - 0.03) * (1 - ramp(t, slide + 0.08, slide + 0.28)) : 0;
    this.apart = ramp(t, 0.06, 0.3) * (1 - ramp(t, home - 0.2, home));
  }

  // Рычаг задержки качается вокруг оси у спуска: поднят — держит затвор.
  #tilt(lever, angle) {
    const [y, z] = this.stop;
    const c = Math.cos(angle), s = Math.sin(angle);
    lever.rotation.x = -angle;
    lever.position.set(0, y - (y * c + z * s), z - (z * c - y * s));
  }

  #place(head, aim, bump, t) {
    const { gun, busy } = this;
    const yaw = q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -aim.x);
    const at = v().copy(WORK.at).applyQuaternion(yaw).add(head);
    const turn = yaw.multiply(this.workTurn);
    // Руки живые: на месте пистолет не замирает.
    at.x += 0.0022 * Math.sin(2.3 * t) + 0.0008 * Math.sin(7.1 * t);
    at.y += 0.0030 * Math.sin(1.7 * t + 1) + 0.0007 * Math.sin(8.3 * t);
    turn.multiply(q().setFromEuler(new THREE.Euler(0.012 * Math.sin(2.9 * t), 0.008 * Math.sin(3.7 * t + 2), 0.016 * Math.sin(2.1 * t))));
    gun.position.lerp(at, busy);
    gun.quaternion.slerp(turn, busy);
    gun.position.addScaledVector(v().copy(this.well).applyQuaternion(gun.quaternion), -bump);
  }

  // Предплечье: у прицела идёт за отдачей (base), при смене магазина тянется к локтю стрелка.
  // Возвращает поправку в осях кисти; hand — чья кисть, side — 'left' или 'right'.
  forearm(side, hand, base, head, weight, out) {
    const { wrist, elbow } = this.joints[side];
    const p = v(), turn = q(), size = v();
    base.decompose(p, turn, size);
    p.copy(wrist).applyMatrix4(base);
    if (weight > 0) {
      const target = v().copy(ELBOWS[side]).add(head).applyMatrix4(new THREE.Matrix4().copy(hand.matrixWorld).invert());
      const rest = v().subVectors(elbow, wrist).normalize();
      turn.slerp(q().setFromUnitVectors(rest, target.sub(wrist).normalize()), weight);
      p.lerp(wrist, weight);
    }
    p.sub(v().copy(wrist).applyQuaternion(turn));
    return out.compose(p, turn, size.set(1, 1, 1));
  }
}

// Путь кисти: запястье по дуге с выносом side посередине, поворот — кратчайший.
function between(a, b, k, side) {
  const wrist = v().copy(a.wrist).lerp(b.wrist, k);
  if (side) wrist.addScaledVector(side, 4 * k * (1 - k));
  return { wrist, turn: q().copy(a.turn).slerp(b.turn, k) };
}
