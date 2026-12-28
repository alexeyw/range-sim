// Где находится пистолет. Одна формула и для картинки, и для полёта пули:
// то, что видно в прицеле, и есть то, куда уйдёт выстрел.
//
// Оси: x вправо, y вверх, −z к мишени. Глаз — начало координат.
// Начало координат пистолета — середина верхнего края прорези целика.

// Поворот: рысканье вправо, тангаж вверх, крен. Матрица 3×3 по строкам.
export function rotation(yaw, pitch, roll = 0) {
  const cy = Math.cos(-yaw), sy = Math.sin(-yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return [
    cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
    cp * sr, cp * cr, -sp,
    -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp,
  ];
}

export function multiply(a, b) {
  const m = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      m[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return m;
}

export function apply(m, [x, y, z]) {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

// arm — поворот рук вокруг глаза, wrist — поворот пистолета в запястье. Глаз смотрит вдоль линии
// прицеливания: у коллиматора она на sights.height выше штатной, и пистолет держат ниже.
export function gunPose({ arm, wrist, roll = 0, back = 0 }, pistol, eyeToRear) {
  const [wx, wy, wz] = pistol.body.wrist;
  const armTurn = rotation(arm.x, arm.y);
  const pivot = apply(armTurn, [wx, wy - (pistol.sights.height ?? 0), wz - eyeToRear + back]);
  const turn = multiply(armTurn, rotation(wrist.x, wrist.y, roll));
  const point = ([x, y, z]) => {
    const p = apply(turn, [x - wx, y - wy, z - wz]);
    return [p[0] + pivot[0], p[1] + pivot[1], p[2] + pivot[2]];
  };
  return { turn, armTurn, pivot, point };
}
