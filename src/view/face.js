// Рисует мишени на холсте: и для листа в тире, и для экрана справа вверху.
// scale — точек на метр, точка прицеливания — в начале координат, y на холсте вниз.
const INK = '#17171a';

const FACES = {
  rings(ctx, target, scale, numerals) {
    const { paper, tenDiameter, ringStep, innerTenDiameter, blackDiameter, whiteTen, lineWidth, numeralHeight, numeralWeight = 400 } = target;
    const outer = (value) => (tenDiameter + (10 - value) * ringStep) / 2;
    const disc = (r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, r * scale, 0, 2 * Math.PI);
      ctx.fill();
    };
    ctx.fillStyle = paper.color;
    ctx.fillRect((-paper.width / 2) * scale, (-paper.height / 2 - paper.lift) * scale, paper.width * scale, paper.height * scale);
    disc(blackDiameter / 2, INK);
    const inBlack = (r) => r < blackDiameter / 2 - 1e-6;
    ctx.lineWidth = Math.max(0.6, lineWidth * scale);
    const ring = (r) => {
      ctx.strokeStyle = inBlack(r) ? paper.color : INK;
      ctx.beginPath();
      ctx.arc(0, 0, r * scale, 0, 2 * Math.PI);
      ctx.stroke();
    };
    for (let value = 1; value <= 10; value++) ring(outer(value));
    if (whiteTen) disc(tenDiameter / 2, paper.color);
    if (innerTenDiameter) ring(innerTenDiameter / 2);
    if (!numerals) return;

    ctx.font = `${numeralWeight} ${numeralHeight * 1.38 * scale}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let value = 1; value <= 9; value++) {
      const r = outer(value) - ringStep / 4;
      ctx.fillStyle = inBlack(r) ? paper.color : INK;
      for (const [x, y] of [[r, 0], [-r, 0], [0, r], [0, -r]]) ctx.fillText(String(value), x * scale, y * scale);
    }
    if (target.title) heading(ctx, target, scale);
  },

  zones(ctx, { paper, zones, border }, scale, numerals) {
    const outline = (shape, grow = 0) => {
      ctx.beginPath();
      for (const [x, y] of shape) ctx.lineTo((x + Math.sign(x) * grow) * scale, -(y + Math.sign(y - paper.lift) * grow) * scale);
      ctx.closePath();
    };
    ctx.fillStyle = paper.color;
    outline(zones.at(-1).shape, border);
    ctx.fill();
    // Зоны не напечатаны, а продавлены: вблизи видно, с рубежа почти нет.
    ctx.strokeStyle = 'rgba(70,48,28,0.55)';
    ctx.lineWidth = Math.max(0.7, 0.0011 * scale);
    ctx.setLineDash([0.007 * scale, 0.004 * scale]);
    for (const { shape } of zones) {
      outline(shape);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (!numerals) return;
    ctx.fillStyle = 'rgba(70,48,28,0.6)';
    ctx.font = `600 ${0.018 * scale}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { name, shape } of zones) {
      const low = Math.min(...shape.map(([, y]) => y));
      ctx.fillText(name, 0, -(low + 0.02) * scale);
    }
  },

  plates(ctx, { plates, radius }, scale, numerals, down) {
    const low = plates[0].y - radius;
    ctx.fillStyle = '#4a4d52';
    ctx.fillRect((plates[0].x - 0.14) * scale, -low * scale, (plates.at(-1).x - plates[0].x + 0.28) * scale, 0.05 * scale);
    plates.forEach(({ x, y }, i) => {
      ctx.fillStyle = down?.[i] ? '#6a6d73' : '#d8a922';
      ctx.beginPath();
      if (down?.[i]) ctx.rect((x - radius) * scale, -(low + 0.014) * scale, 2 * radius * scale, 0.014 * scale);
      else ctx.arc(x * scale, -y * scale, radius * scale, 0, 2 * Math.PI);
      ctx.fill();
    });
  },
};

// Шапка тренировочного листа: название по центру и рамка для записей справа.
function heading(ctx, { paper, title }, scale) {
  const top = -(paper.lift + paper.height / 2);
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  title.forEach(([line, wide], i) => {
    ctx.font = `900 ${0.0286 * scale}px "Arial Narrow", "Helvetica Neue", Impact, sans-serif`;
    const width = wide * scale;
    ctx.save();
    ctx.translate(0, (top + 0.036 + i * 0.026) * scale);
    ctx.scale(width / ctx.measureText(line).width, 1);
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
  const box = { x: 0.107, y: top + 0.012, w: 0.069, h: 0.075 };
  ctx.lineWidth = 0.0009 * scale;
  const line = (x0, y0, x1, y1) => {
    ctx.beginPath();
    ctx.moveTo(x0 * scale, y0 * scale);
    ctx.lineTo(x1 * scale, y1 * scale);
    ctx.stroke();
  };
  ctx.strokeRect(box.x * scale, box.y * scale, box.w * scale, box.h * scale);
  const split = box.y + 0.031;
  line(box.x, split, box.x + box.w, split);
  line(box.x + box.w / 2, split, box.x + box.w / 2, box.y + box.h);
  ctx.font = `400 ${0.0068 * scale}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'left';
  ['DATE:', 'NAME:'].forEach((word, i) => {
    const y = box.y + 0.012 + i * 0.013;
    ctx.fillText(word, (box.x + 0.004) * scale, y * scale);
    line(box.x + [0.026, 0.028][i], y + 0.0012, box.x + box.w - 0.003, y + 0.0012);
  });
  ctx.textAlign = 'center';
  ['LANE', 'TARGET'].forEach((word, i) => ctx.fillText(word, (box.x + box.w * (0.25 + 0.5 * i)) * scale, (box.y + box.h - 0.005) * scale));
  ctx.restore();
}

// numerals — рисовать ли мелкие надписи; down — какие пластины лежат.
export function drawFace(ctx, target, scale, { numerals = true, down } = {}) {
  FACES[target.kind](ctx, target, scale, numerals, down);
}
