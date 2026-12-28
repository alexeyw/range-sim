"""Тела через поле расстояний: складываем простые формы, вычитаем пазы, получаем сетку.

Все размеры здесь в миллиметрах, оси как в игре: x вправо, y вверх, −z к мишени.
Поле отрицательно внутри тела. Скругления получаются сами: rounded() и smooth-операции.
"""
import numpy as np
import openvdb


class Grid:
    """Объём, в узлах которого считается поле."""

    def __init__(self, low, high, step):
        self.low, self.step = np.array(low, float), step
        self.shape = [int(np.ceil((h - l) / step)) + 1 for l, h in zip(low, high)]
        axis = [np.float32(l + np.arange(n) * step) for l, n in zip(low, self.shape)]
        self.x = axis[0][:, None, None]
        self.y = axis[1][None, :, None]
        self.z = axis[2][None, None, :]

    def sample(self, field, points):
        """Значение поля в произвольных точках (трилинейно)."""
        p = (np.asarray(points) - self.low) / self.step
        p = np.clip(p, 0, np.array(self.shape) - 1.001)
        i = p.astype(int)
        f = p - i
        out = 0
        for c in np.ndindex(2, 2, 2):
            w = np.prod([f[:, a] if c[a] else 1 - f[:, a] for a in range(3)], axis=0)
            out = out + w * field[i[:, 0] + c[0], i[:, 1] + c[1], i[:, 2] + c[2]]
        return out

    def normals(self, field, points, reach=None):
        h = reach or self.step * 0.75
        g = np.stack([self.sample(field, points + d) - self.sample(field, points - d) for d in np.eye(3) * h], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def mesh(self, field):
        """Точки, треугольники и гладкие нормали поверхности поля."""
        band = 3 * self.step
        grid = openvdb.FloatGrid(band)
        grid.copyFromArray(np.clip(field, -band, band).astype(np.float32), tolerance=0)
        points, triangles, quads = grid.convertToPolygons(isovalue=0, adaptivity=0)
        points = points * self.step + self.low
        faces = np.concatenate([triangles, quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]) if len(quads) else triangles
        return points, faces


def box(x, y, z, x0, x1, y0, y1, z0, z1, r=0.0):
    d = [np.abs(a - (lo + hi) / 2) - (hi - lo) / 2 + r for a, lo, hi in ((x, x0, x1), (y, y0, y1), (z, z0, z1))]
    outside = np.sqrt(sum(np.maximum(v, 0) ** 2 for v in d))
    return outside + np.minimum(np.maximum(np.maximum(d[0], d[1]), d[2]), 0) - r


def cylinder(a, b, along, r, lo, hi, round=0.0):
    """Цилиндр: a, b — координаты поперёк оси, along — вдоль неё."""
    d = np.sqrt(a * a + b * b) - r + round
    e = np.abs(along - (lo + hi) / 2) - (hi - lo) / 2 + round
    return np.minimum(np.maximum(d, e), 0) + np.sqrt(np.maximum(d, 0) ** 2 + np.maximum(e, 0) ** 2) - round


def capsule(x, y, z, a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d @ d), 0, 1)
    return np.sqrt((x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2) - r


def polygon(u, v, points):
    """Точное расстояние до контура на плоскости."""
    p = np.array(points, float)
    best = np.full(np.broadcast(u, v).shape, 1e9, np.float32)
    inside = np.zeros(best.shape, bool)
    for a, b in zip(p, np.roll(p, -1, 0)):
        d = b - a
        t = np.clip(((u - a[0]) * d[0] + (v - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
        best = np.minimum(best, (u - a[0] - t * d[0]) ** 2 + (v - a[1] - t * d[1]) ** 2)
        if a[1] != b[1]:
            inside ^= ((a[1] > v) != (b[1] > v)) & (u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0])
    return np.sqrt(best) * np.where(inside, -1, 1)


def spline(points, steps=8):
    """Замкнутая плавная кривая через точки. Точка с третьим числом 0 остаётся углом."""
    p = [np.array(q[:2], float) for q in points]
    corner = [len(q) > 2 for q in points]
    out = []
    n = len(p)
    for i in range(n):
        a, b = p[i], p[(i + 1) % n]
        ta = (b - a) if corner[i] else (b - p[i - 1]) / 2
        tb = (b - a) if corner[(i + 1) % n] else (p[(i + 2) % n] - a) / 2
        if corner[i] and corner[(i + 1) % n]:
            out.append(a)
            continue
        for s in np.arange(steps) / steps:
            out.append((2 * s**3 - 3 * s**2 + 1) * a + (s**3 - 2 * s**2 + s) * ta + (3 * s**2 - 2 * s**3) * b + (s**3 - s**2) * tb)
    return out


def rounded(d1, d2, r):
    """Пересечение двух полей с ребром радиуса r: контур, вытянутый на толщину."""
    a, b = d1 + r, d2 + r
    return np.minimum(np.maximum(a, b), 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) - r


def join(a, b, k=0.0):
    if not k:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def cut(a, b, k=0.0):
    return -join(-a, b, k)
