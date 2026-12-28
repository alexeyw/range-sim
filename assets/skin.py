"""Кожа: цвет, рельеф и блеск считаются из точки на руке, картинок со стороны нет.
blender -b --factory-startup --python assets/skin.py -- [размер] [hand|arm]"""
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import arm_mesh
from hands import FINGERS, Hand, game, smooth, unit
from noise import cells, fractal

OUT = HERE / 'out' / 'skin'


def raster(uv, tri, values, size):
    """Раскладывает значения из вершин треугольников по точкам текстуры."""
    out = np.zeros((size, size, values.shape[2]), np.float32)
    mask = np.zeros((size, size), bool)
    p = uv[tri] * size - 0.5
    lo = np.maximum(np.floor(p.min(1)).astype(int) - 1, 0)
    hi = np.minimum(np.ceil(p.max(1)).astype(int) + 2, size)
    for t in range(len(tri)):
        (x0, y0), (x1, y1) = lo[t], hi[t]
        a, b, c = p[t]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        y, x = np.mgrid[y0:y1, x0:x1]
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
        w = 1 - u - v
        inside = (u > -0.02) & (v > -0.02) & (w > -0.02)
        out[y[inside], x[inside]] = np.stack([u[inside], v[inside], w[inside]], 1) @ values[t]
        mask[y[inside], x[inside]] = True
    return out, mask


def bleed(img, mask, rounds=10):
    """Продолжает цвет за край острова, чтобы на швах не было полос."""
    img, mask = img.copy(), mask.copy()
    for _ in range(rounds):
        total, count = np.zeros_like(img), np.zeros(mask.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            m = np.roll(mask, (dy, dx), (0, 1))
            total += np.roll(img, (dy, dx), (0, 1)) * m[..., None]
            count += m
        new = ~mask & (count > 0)
        img[new] = total[new] / count[new][:, None]
        mask |= new
    return img


def paint(points, normals, finger, hand, texel, dorsal):
    """Цвет (линейный), высота в мм и шероховатость для точек кожи."""
    n = len(points)
    palm = normals @ hand.normal  # 1 — ладонная сторона, −1 — тыльная
    fore = smooth(0, 60, (points - hand.wrist) @ unit(hand.elbow - hand.wrist))
    inner = smooth(-0.25, 0.45, palm) * (1 - fore)
    crease, knuckle, nail, edge, moon, tip = (np.zeros(n, np.float32) for _ in range(6))
    wobble = fractal(points / 6, 3, 50) - 0.5
    for f, name in enumerate(('thumb', *FINGERS)):
        mine = finger == f
        chain = hand.chain[name]
        for k in (1, 2):
            # Складки над и под суставом.
            d = unit(unit(chain[k] - chain[k - 1]) + unit(chain[k + 1] - chain[k]))
            along = (points - chain[k]) @ d + wobble * 2.2
            near = np.linalg.norm(points - chain[k], axis=1) < 16
            under = normals @ -dorsal[name]
            top, low = smooth(0.15, 0.65, -under), smooth(0.05, 0.6, under)
            here = mine & near
            for at, wide, deep in ((0, 0.55, 1.0), (-2.6, 0.5, 0.8), (2.4, 0.5, 0.8), (-5.0, 0.55, 0.5), (4.6, 0.5, 0.45), (-1.2, 0.3, 0.4), (1.1, 0.3, 0.4)):
                crease += here * top * deep * np.exp(-(((along - at) / wide) ** 2)) * (0.6 + 0.8 * fractal(points / 3, 2, 60))
            for at, deep in ((-0.6, 1.0), (1.3, 0.7)):
                crease += here * low * deep * np.exp(-(((along - at) / 0.42) ** 2))
            knuckle += here * top * np.exp(-((along / 6.5) ** 2))
        # Ноготь: овал на тыльной стороне последней фаланги.
        d = unit(chain[3] - chain[2])
        back = unit(dorsal[name] - d * (dorsal[name] @ d))
        bend = np.cross(d, back)
        length = np.linalg.norm(chain[3] - chain[2])
        s = (points - chain[2]) @ d
        side = (points - chain[2]) @ bend
        wide = {'thumb': 7.3, 'index': 5.6, 'middle': 5.9, 'ring': 5.6, 'pinky': 4.6}[name]
        a, b = length * 0.50, length * 0.97
        x = side / wide
        t = (s - a) / (b - a)
        inside = mine & ((points - chain[2]) @ back > 1.0)  # по месту, а не по наклону: у края ногтя он скачет
        body = smooth(1.04, 0.94, np.abs(x)) * smooth(-0.10, 0.02, t - 0.24 * x * x) * smooth(0.99, 0.94, t + 0.26 * x * x)
        nail = np.maximum(nail, inside * body)
        edge = np.maximum(edge, inside * body * smooth(0.85, 0.90, t + 0.26 * x * x))
        moon = np.maximum(moon, inside * body * smooth(0.24, 0.14, t + 0.10 * x * x) * smooth(0.75, 0.5, np.abs(x)))
        rim = np.maximum(np.abs(x) - 0.97, 0) ** 2 * 90 + np.maximum(-0.02 - (t - 0.24 * x * x), 0) ** 2 * 260
        crease += mine * (normals @ back > 0.1) * (1 - body) * np.exp(-rim * 6) * smooth(-0.2, 0, t) * smooth(0.92, 0.6, t) * smooth(1.35, 1.0, np.abs(x)) * 0.9
        tip = np.maximum(tip, mine * smooth(0.2, 1.0, t))
    # Костяшки у основания пальцев.
    for name in FINGERS:
        away = np.linalg.norm(points - (hand.chain[name][0] - hand.normal * 8), axis=1)
        knuckle += 0.7 * np.exp(-((away / 9.5) ** 2)) * smooth(0.1, -0.5, palm)
    # Складки запястья.
    along = (points - hand.wrist) @ unit(hand.elbow - hand.wrist) + wobble * 4
    for at, deep in ((-9, 0.8), (-3, 0.6), (4, 0.35)):
        crease += deep * np.exp(-(((along - at) / 0.7) ** 2)) * smooth(0.2, 0.7, palm)

    # Микрорельеф: ромбики кожи, вытянутые поперёк пальцев и руки, и мелкие поры.
    warped = points + 0.35 * np.stack([fractal(points / 1.7, 2, s) - 0.5 for s in (71, 72, 73)], 1)
    f1, f2 = cells(warped / 1.05, 5)
    g1, g2 = cells(warped / 0.42, 9) if texel < 0.16 else (f1, f2)
    lines = smooth(0.16, 0.0, f2 - f1)
    fine = smooth(0.2, 0.0, g2 - g1)
    # На ладони вместо ромбиков папиллярные линии.
    ridge = 0.5 + 0.5 * np.sin((points @ unit(np.array([0.35, 1.0, 0.25])) + 5 * fractal(points / 9, 2, 80)) * 2 * np.pi / 0.62)
    grain = fractal(points / 0.8, 2, 90) - 0.5
    skin_h = -(0.040 * lines + 0.016 * fine) * (1 - inner) - 0.018 * ridge * inner + 0.02 * grain
    height = skin_h * (1 - nail) - 0.20 * np.clip(crease, 0, 1.4) * (1 - nail) + 0.10 * nail
    height += nail * 0.004 * np.sin(points @ hand.across * 9)

    mottle = fractal(points / 11, 4, 20) - 0.5
    spots = fractal(points / 2.6, 3, 30) - 0.5
    outer = np.array([0.420, 0.245, 0.160])
    pad = np.array([0.500, 0.290, 0.205])
    color = outer + (pad - outer) * inner[:, None]
    color = color * (1 + 0.34 * mottle + 0.16 * spots)[:, None]
    flush = np.clip(0.55 * knuckle + 0.55 * tip + 0.35 * np.maximum(mottle, 0) * 2, 0, 0.9)[:, None]
    color = color * (1 + flush * (np.array([1.04, 0.76, 0.70]) - 1))
    # Вены просвечивают на тыльной стороне и на предплечье.
    vein = smooth(0.07, 0.0, np.abs(fractal(points / 26, 2, 40) - 0.5)) * smooth(0.2, -0.4, palm) * smooth(-8, 10, (points - hand.chain['middle'][0]) @ -hand.forward)
    color = color * (1 - 0.045 * vein[:, None] * np.array([1.15, 0.8, 0.45]))
    freckle, _ = cells(points / 7.5, 33)
    color = color * (1 - 0.30 * (smooth(0.10, 0.05, freckle) * (1 - inner))[:, None] * np.array([0.7, 1.0, 1.1]))
    color = color * (1 - 0.13 * lines * (1 - inner) - 0.05 * fine)[:, None]
    color = color * (1 - np.clip(crease, 0, 1.2)[:, None] * np.array([0.22, 0.36, 0.40]) * (1 - nail[:, None]))
    plate = np.array([0.560, 0.330, 0.255]) * (1 + 0.1 * mottle)[:, None]
    plate = plate + (np.array([0.66, 0.50, 0.42]) - plate) * (0.45 * moon)[:, None]
    plate = plate + (np.array([0.62, 0.47, 0.38]) - plate) * (0.7 * edge)[:, None]
    color = color + (plate - color) * nail[:, None]
    rough = 0.56 + 0.07 * inner + 0.10 * (fractal(points / 5, 3, 25) - 0.5) + 0.10 * lines * (1 - inner) - 0.06 * knuckle
    rough = rough + (0.30 - rough) * nail
    return np.clip(color, 0.01, 0.95), height, np.clip(rough, 0.2, 0.9)


def hairs(color, mask, position, dorsal, toward, count, seed, texel):
    """Редкие волоски на тыльной стороне предплечья."""
    rng = np.random.default_rng(seed)
    ys, xs = np.where(mask & (dorsal > 0.15))
    size = color.shape[0]
    pick = rng.choice(len(ys), count)
    gy, gx = np.gradient(position @ toward)
    for y, x in zip(ys[pick].astype(float), xs[pick].astype(float)):
        turn = rng.normal(0, 0.35)
        dark = rng.uniform(0.12, 0.34)
        steps = int(rng.uniform(3.5, 8) / texel)
        for k in range(steps):
            i, j = int(y), int(x)
            if not (0 <= i < size and 0 <= j < size) or not mask[i, j]:
                break
            color[i, j] *= 1 - dark * np.sin(np.pi * (k + 1) / (steps + 1)) * np.array([0.8, 0.95, 1.0])
            v = np.array([gy[i, j], gx[i, j]])
            v = v / max(np.linalg.norm(v), 1e-9)
            c, s = np.cos(turn), np.sin(turn)
            y, x = y + v[0] * c - v[1] * s, x + v[0] * s + v[1] * c
            turn += rng.normal(0, 0.03)


def save(name, data, srgb):
    size = data.shape[0]
    rgba = np.ones((size, size, 4), np.float32)
    rgba[..., :3] = np.where(data < 0.0031308, data * 12.92, 1.055 * np.maximum(data, 1e-6) ** (1 / 2.4) - 0.055) if srgb else data
    img = bpy.data.images.new(name, size, size, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'JPEG'
    img.save(filepath=str(OUT / f'{name}.jpg'), quality=93)
    bpy.data.images.remove(img)


def shrink(img):
    return (img[::2, ::2] + img[1::2, ::2] + img[::2, 1::2] + img[1::2, 1::2]) / 4


def shrink_mask(mask, rounds):
    for _ in range(rounds):
        mask = mask & np.roll(mask, 1, 0) & np.roll(mask, -1, 0) & np.roll(mask, 1, 1) & np.roll(mask, -1, 1)
    return mask


def backs(hand, points, normals, uv_of, finger):
    """Куда смотрит тыльная сторона каждого пальца: средняя нормаль его тыльного острова развёртки."""
    out = {}
    x, y = uv_of[:, 0] - 2, uv_of[:, 1] - 2
    island = (y - 0.445 > (x - 0.5) * 0.9) & (x > 0) & (x < 0.56) & (y > 0.39) & (y < 1)
    for f, name in enumerate(('thumb', *FINGERS)):
        c = hand.chain[name]
        beyond = (points - c[2]) @ unit(c[3] - c[2]) > 4
        out[name] = unit(normals[island & (finger == f) & beyond].mean(0))
    return out


def main(size, only=None):
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh, finger = arm_mesh.load()
    mesh.calc_loop_triangles()
    hand = Hand(-1)
    v = np.empty(len(mesh.vertices) * 3); mesh.vertices.foreach_get('co', v)
    v = game(v.reshape(-1, 3)) * hand.flip
    nrm = np.empty(len(mesh.vertices) * 3); mesh.vertices.foreach_get('normal', nrm)
    nrm = game(nrm.reshape(-1, 3)) / 1000 * hand.flip
    uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    tri = np.empty(len(mesh.loop_triangles) * 3, int); mesh.loop_triangles.foreach_get('loops', tri); tri = tri.reshape(-1, 3)
    of = np.empty(len(mesh.loops), int); mesh.loops.foreach_get('vertex_index', of)
    label = np.eye(6)[finger + 1]
    values = np.concatenate([v, nrm, label], 1)
    uv_of = np.zeros((len(v), 2)); uv_of[of] = uv
    dorsal = backs(hand, v, nrm, uv_of, finger)
    for name, tile, scale in (('hand', (2, 2), 1), ('arm', (3, 2), 2)):
        if only and name != only:
            continue
        started = time.time()
        res = size // scale
        mine = tri[(np.floor(uv[tri].mean(1)) == tile).all(1)]
        data, mask = raster(uv - tile, mine, values[of[mine]], res)
        p, n = data[mask][:, :3], data[mask][:, 3:6]
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        texel = 420.0 / res
        label_at = data[mask][:, 6:].argmax(1) - 1
        with ThreadPoolExecutor(3) as pool:
            chunks = np.array_split(np.arange(len(p)), 56)
            done = list(pool.map(lambda i: paint(p[i], n[i], label_at[i], hand, texel, dorsal), chunks))
        color, height, rough = (np.concatenate(x) for x in zip(*done))
        full = lambda x: (lambda a: (a.__setitem__(mask, x), a)[1])(np.zeros((res, res, x.shape[1]), np.float32))
        position = bleed(full(p), mask)
        c = full(color)
        if name == 'arm':
            hairs(c, mask, position, full((n @ -hand.normal)[:, None])[..., 0], unit(hand.wrist - hand.elbow), 2600, 3, texel)
        h = bleed(full(height[:, None]), mask)[..., 0]
        hv, hu = np.gradient(h)
        pv, pu = np.gradient(position, axis=(0, 1))
        lu, lv = np.linalg.norm(pu, axis=2), np.linalg.norm(pv, axis=2)
        core = shrink_mask(mask, 3)
        flat = ~core | (lu < 1e-3) | (lv < 1e-3) | (lu > 6 * texel) | (lv > 6 * texel)
        slope = np.stack([-hu / np.maximum(lu, 1e-3), -hv / np.maximum(lv, 1e-3), np.ones_like(h)], 2)
        slope[flat] = (0, 0, 1)
        slope /= np.linalg.norm(slope, axis=2, keepdims=True)
        save(f'{name}_normal', bleed(slope, core, 14) * 0.5 + 0.5, False)
        c, r = bleed(c, mask, 14), bleed(full(rough[:, None]), mask, 14)
        orm = np.concatenate([np.ones_like(r), r, np.zeros_like(r)], 2)
        save(f'{name}_color', shrink(c) if res > 2048 else c, True)
        save(f'{name}_rough', shrink(shrink(orm)) if res > 2048 else shrink(orm), False)
        print(name, res, 'заполнено', round(mask.mean(), 2), round(time.time() - started, 1), 'с')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    main(int(args[0]) if args else 4096, args[1] if len(args) > 1 else None)
