"""Бесшовные фактуры тира. Каждая: цвет, рельеф, шероховатость. Цвета взяты с фото.
blender -b --factory-startup --python assets/surfaces.py"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bpy
import numpy as np

OUT = Path(__file__).resolve().parent / 'out' / 'surfaces'


def spectrum(n, slope, seed, low=1, high=None, stretch=(1, 1)):
    """Шум с заданным спектром; из-за преобразования Фурье он сам смыкается на краях. σ = 1."""
    rng = np.random.default_rng(seed)
    fy, fx = np.fft.fftfreq(n) * n, np.fft.rfftfreq(n) * n
    f = np.sqrt((fy[:, None] * stretch[0]) ** 2 + (fx[None] * stretch[1]) ** 2)
    amp = np.where(f >= low, np.maximum(f, 1e-6) ** -slope, 0)
    if high:
        amp = amp * np.exp(-((f / high) ** 2))
    x = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(n, n))) * amp, (n, n))
    return ((x - x.mean()) / x.std()).astype(np.float32)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def crystals(n, count, seed):
    """Мозаика случайных клеток: номер клетки и расстояние до границы, с замыканием краёв."""
    rng = np.random.default_rng(seed)
    k = int(np.sqrt(count))
    cell = n / k
    at = (np.stack(np.meshgrid(np.arange(k), np.arange(k), indexing='ij'), 2) + rng.random((k, k, 2))) * cell
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    iy, ix = (y // cell).astype(int), (x // cell).astype(int)
    d1 = np.full((n, n), 1e9, np.float32); d2 = d1.copy(); who = np.zeros((n, n), int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            jy, jx = iy + dy, ix + dx
            p = at[jy % k, jx % k]
            d = np.hypot(p[..., 0] + (jy // k) * n - y, p[..., 1] + (jx // k) * n - x)
            who = np.where(d < d1, (jy % k) * k + jx % k, who)
            d2 = np.where(d < d1, d1, np.minimum(d2, d))
            d1 = np.minimum(d1, d)
    return who, d2 - d1, rng.random((k * k, 3)).astype(np.float32)


def relief(h, tile):
    """Карта нормалей из высоты в метрах; tile — размер плитки в метрах."""
    size = tile / h.shape[0]
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * size)
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * size)
    n = np.stack([-gx, -gy, np.ones_like(h)], 2)
    return n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5


def save(name, data, srgb):
    n = data.shape[0]
    rgba = np.ones((n, n, 4), np.float32)
    data = np.clip(data, 0, 1)
    rgba[..., :3] = np.where(data < 0.0031308, data * 12.92, 1.055 * np.maximum(data, 1e-6) ** (1 / 2.4) - 0.055) if srgb else data
    img = bpy.data.images.new(name, n, n)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'JPEG'
    img.save(filepath=str(OUT / f'{name}.jpg'), quality=90)


def tint(base, *layers):
    c = np.ones(layers[0][0].shape + (3,), np.float32) * np.array(base, np.float32)
    for mask, color in layers:
        c = c + (np.array(color, np.float32) - c) * np.clip(mask, 0, 1)[..., None]
    return c


def scratches(n, count, length, seed, angle=None, spread=0.4):
    """Тонкие царапины и следы подошв."""
    rng = np.random.default_rng(seed)
    out = np.zeros((n, n), np.float32)
    for _ in range(count):
        a = rng.uniform(0, 2 * np.pi) if angle is None else angle + rng.normal(0, spread)
        k = int(rng.uniform(0.3, 1) * length)
        t = np.arange(k)
        bend = rng.normal(0, 0.6) / length
        x = rng.uniform(0, n) + np.cumsum(np.cos(a + bend * t))
        y = rng.uniform(0, n) + np.cumsum(np.sin(a + bend * t))
        out[y.astype(int) % n, x.astype(int) % n] = np.maximum(out[y.astype(int) % n, x.astype(int) % n], rng.uniform(0.2, 1) * np.sin(np.pi * (t + 1) / (k + 1)))
    return out


def soften(x, r):
    n = x.shape[0]
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.rfftfreq(n)[None] ** 2
    return np.fft.irfft2(np.fft.rfft2(x) * np.exp(-2 * (np.pi * r) ** 2 * f), (n, n)).astype(np.float32)


def plaster(n=2048):
    """Крашеная белым бетонная стена: потёки, грязь, сколы. Плитка 4 м."""
    big, mid, fine = spectrum(n, 1.6, 1, 1, 40), spectrum(n, 1.2, 2, 4, 200), spectrum(n, 0.6, 3, 80)
    drips = np.clip(spectrum(n, 1.1, 4, 6, 300, (6, 1)) - 1.0, 0, 2) * 0.5
    chips = step(2.75, 3.0, spectrum(n, 1.0, 5, 30, 420) + 0.35 * big)
    marks = soften(scratches(n, 90, 260, 6), 1.0) * 2
    color = tint((0.72, 0.715, 0.69), (0.06 + 0.022 * mid + 0.04 * big, (0.52, 0.50, 0.46)), (drips * 0.2, (0.44, 0.40, 0.34)), (marks * 0.5, (0.25, 0.25, 0.25)), (chips * 0.8, (0.30, 0.29, 0.27)))
    h = 0.00016 * mid + 0.00008 * fine - 0.0012 * chips
    return color, relief(h, 4), 0.62 + 0.03 * mid + 0.2 * chips


def concrete(n=2048):
    """Потолок: следы опалубки поперёк зала, раковины, подтёки. Плитка 4 м, доски по 0,5 м."""
    y = np.arange(n) / n * 8
    board = np.floor(y).astype(int)
    rng = np.random.default_rng(7)
    shade = rng.normal(0, 1, 8)[board][:, None]
    lip = np.exp(-(((y - np.round(y)) * n / 8 / 5) ** 2))[:, None]
    big, mid, fine = spectrum(n, 1.6, 11, 1, 40), spectrum(n, 1.1, 12, 5, 260, (4, 1)), spectrum(n, 0.5, 13, 90)
    holes = step(2.7, 3.0, spectrum(n, 0.4, 14, 60, 330))
    color = tint((0.40, 0.37, 0.32), (0.18 + 0.12 * shade + 0.16 * big + 0.12 * mid, (0.24, 0.22, 0.19)), (lip * (0.55 + 0.25 * big), (0.58, 0.55, 0.49)), (holes, (0.10, 0.09, 0.08)))
    h = 0.0010 * shade + 0.0006 * mid + 0.00015 * fine + 0.004 * lip * (0.6 + 0.3 * mid) - 0.004 * holes
    return color, relief(h, 4), 0.86 + 0.05 * mid


def floor(n=2048):
    """Тёмно-серый пол: ровная затёртая краска, тёмные следы подошв, светлая крошка, стыки. Плитка 4 м."""
    big, mid, fine = spectrum(n, 1.7, 21, 1, 30), spectrum(n, 1.0, 22, 6, 260), spectrum(n, 0.5, 23, 100)
    soles = np.clip(soften(scratches(n, 520, 60, 24), 2.0) * 6 + soften(scratches(n, 900, 26, 25), 1.0) * 2, 0, 1)
    worn = step(0.9, 2.6, spectrum(n, 1.4, 26, 2, 140, (1, 2.4)))
    pale = np.clip(soften(scratches(n, 130, 150, 28), 1.4) * 3, 0, 1)
    specks = step(2.75, 3.1, spectrum(n, 0.3, 27, 90, 520))
    x = (np.arange(n) / n * 2) % 1
    seam = np.exp(-((np.minimum(x, 1 - x) * n / 2 / 1.6) ** 2))[None, :] * np.clip(0.6 + 0.4 * mid, 0, 1)
    color = tint((0.088, 0.087, 0.090), (0.5 + 0.10 * big + 0.10 * mid + 0.05 * fine, (0.108, 0.106, 0.106)), (worn * 0.55, (0.050, 0.050, 0.053)),
                 (soles * 0.55, (0.040, 0.040, 0.042)), (pale * 0.35, (0.17, 0.168, 0.162)), (seam * 0.6, (0.035, 0.035, 0.036)), (specks * 0.9, (0.40, 0.39, 0.35)))
    h = 0.0003 * mid + 0.0001 * fine + 0.0010 * specks - 0.0010 * seam
    return color, relief(h, 4), 0.80 + 0.03 * mid - 0.10 * worn - 0.06 * soles


def zinc(n=1024):
    """Оцинкованная сталь: кристаллы цинка, лёгкие вмятины. Плитка 1 м."""
    who, border, rnd = crystals(n, 2600, 31)
    who2, _, rnd2 = crystals(n, 420, 32)
    big, mid = spectrum(n, 1.6, 33, 1, 20), spectrum(n, 1.0, 34, 6)
    v = 0.6 * rnd[who, 0] + 0.4 * rnd2[who2, 0]
    streak = np.clip(spectrum(n, 1.0, 35, 5, 300, (5, 1)) - 0.8, 0, 2) * 0.4
    color = tint((0.50, 0.52, 0.53), (v * 0.55, (0.36, 0.385, 0.40)), (0.12 + 0.1 * big, (0.42, 0.42, 0.40)), (streak * 0.6, (0.62, 0.62, 0.60)))
    h = 0.0011 * big + 0.00004 * mid + 0.00002 * rnd[who, 1]
    return color, relief(h, 1), 0.34 + 0.20 * v + 0.05 * mid + 0.15 * streak


def trap(n=1024):
    """Чёрный пулеулавливатель: свинцовая пыль, царапины, пробоины. Плитка 2 м."""
    big, mid, fine = spectrum(n, 1.5, 41, 1, 30), spectrum(n, 1.0, 42, 4), spectrum(n, 0.4, 43, 80)
    dust = np.clip(0.2 + 0.25 * mid + 0.2 * big, 0, 1)
    pocks = step(2.2, 2.6, spectrum(n, 0.5, 44, 30, 130))
    color = tint((0.020, 0.020, 0.021), (dust * 0.55, (0.060, 0.060, 0.062)), (pocks * 0.8, (0.17, 0.17, 0.17)), (soften(scratches(n, 260, 120, 45, 1.57, 0.3), 0.8) * 1.5, (0.12, 0.12, 0.12)))
    h = 0.0006 * mid + 0.0002 * fine - 0.0025 * pocks
    return color, relief(h, 2), 0.72 + 0.07 * mid


def acoustic(n=1024):
    """Серые звукопоглощающие панели: частые рёбра и отверстия. Плитка 0,4 м, 40 рёбер."""
    y, x = np.mgrid[0:n, 0:n] / n
    rib = 0.5 + 0.5 * np.cos(2 * np.pi * 40 * y)
    hole = step(0.34, 0.24, np.hypot(((y * 40 + 0.5) % 1) - 0.5, ((x * 40) % 1) - 0.5))
    big, fine = spectrum(n, 1.4, 51, 1, 30), spectrum(n, 0.5, 52, 60)
    color = tint((0.235, 0.250, 0.265), (0.15 + 0.06 * big + 0.03 * fine, (0.18, 0.19, 0.20)), (hole * 0.85, (0.03, 0.03, 0.032)), (0.12 * rib, (0.33, 0.345, 0.36)))
    return color, relief(0.0007 * rib - 0.0012 * hole, 0.4), 0.55 + 0.1 * (1 - rib)


def rubber(n=1024):
    """Резиновый коврик с круглыми пупырышками. Плитка 0,28 м, 8 рядов."""
    y, x = np.mgrid[0:n, 0:n] / n * 8
    d = np.hypot((y % 1) - 0.5, (x % 1) - 0.5)
    stud = step(0.40, 0.345, d)
    wear = spectrum(n, 1.3, 61, 2, 200)
    fine = spectrum(n, 0.4, 62, 100)
    dust = step(0.0, 0.10, d - 0.38) * step(0.60, 0.42, d) * (0.5 + 0.3 * wear)
    color = tint((0.017, 0.017, 0.018), (0.2 + 0.12 * wear, (0.040, 0.040, 0.040)), (dust * 0.3, (0.075, 0.072, 0.066)), (stud * step(0.8, 2.4, wear) * 0.25, (0.060, 0.059, 0.057)))
    return color, relief(0.0011 * stud + 0.00002 * fine, 0.28), 0.62 - 0.10 * stud + 0.05 * wear


def polymer(n=1024):
    """Полимер рамки: мелкая шагрень. Плитка 40 мм."""
    bump, fine, big = spectrum(n, 0.3, 71, 40, 110), spectrum(n, 0.2, 72, 150), spectrum(n, 1.5, 73, 1, 14)
    pebble = step(-0.6, 1.2, bump)
    rub = np.clip(soften(scratches(n, 60, 160, 74), 0.7), 0, 1)
    color = tint((0.030, 0.0305, 0.032), (0.25 + 0.12 * big, (0.036, 0.036, 0.037)), (rub * 0.5, (0.075, 0.075, 0.076)))
    return color, relief(0.000030 * pebble + 0.000004 * fine, 0.04), 0.60 - 0.10 * pebble + 0.04 * big - 0.1 * rub


def slide(n=1024):
    """Затвор: матовое чёрное покрытие с потёртостями. Плитка 40 мм."""
    fine, mid, big = spectrum(n, 0.1, 81, 200), spectrum(n, 0.8, 82, 20), spectrum(n, 1.6, 83, 1, 12)
    rub = np.clip(soften(scratches(n, 130, 240, 84, 0.0, 0.35), 0.6) * 1.6 + soften(scratches(n, 40, 500, 85, 0.0, 0.1), 0.6), 0, 1)
    color = tint((0.024, 0.0245, 0.026), (0.2 + 0.12 * big, (0.030, 0.030, 0.032)), (rub * 0.15, (0.08, 0.08, 0.085)))
    return color, relief(0.0000022 * fine + 0.000001 * mid - 0.000001 * rub, 0.04), 0.46 + 0.012 * mid + 0.015 * big - 0.03 * rub


ALL = (plaster, concrete, floor, zinc, trap, acoustic, rubber, polymer, slide)

if __name__ == '__main__':
    chosen = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ALL = [f for f in ALL if not chosen or f.__name__ in chosen]
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with ThreadPoolExecutor(4) as pool:
        for make, (color, normal, rough) in zip(ALL, pool.map(lambda f: f(), ALL)):
            save(f'{make.__name__}_color', color, True)
            save(f'{make.__name__}_normal', normal, False)
            r = np.broadcast_to(rough, color.shape[:2])[..., None]
            save(f'{make.__name__}_rough', np.concatenate([np.ones_like(r), r, np.zeros_like(r)], 2), False)
            print(make.__name__, color.mean((0, 1)).round(3), 'шероховатость', round(float(rough.mean()), 2))
