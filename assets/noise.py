"""Шум в пространстве: одинаковый при каждом запуске, без случайных чисел из системы."""
import numpy as np


def _hash(i, j, k, seed):
    h = (i.astype(np.int64) * 374761393 + j.astype(np.int64) * 668265263 + k.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 13)) & 0xFFFFFF).astype(np.float32) / 0xFFFFFF


def value(p, seed=0):
    """Плавный шум 0…1 с клеткой в единицу."""
    i = np.floor(p).astype(np.int64)
    f = (p - i).astype(np.float32)
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for c in np.ndindex(2, 2, 2):
        w = np.prod([f[..., a] if c[a] else 1 - f[..., a] for a in range(3)], axis=0)
        out = out + w * _hash(i[..., 0] + c[0], i[..., 1] + c[1], i[..., 2] + c[2], seed)
    return out


def fractal(p, octaves=4, seed=0, gain=0.5):
    total, amp, out = 0, 1.0, 0
    for o in range(octaves):
        out = out + amp * value(p * 2.03**o + 17.3 * o, seed + o)
        total += amp
        amp *= gain
    return out / total


def cells(p, seed=0):
    """Расстояния до двух ближайших случайных точек: разность даёт бороздки между клетками."""
    i = np.floor(p).astype(np.int64)
    f1 = np.full(p.shape[:-1], 9.0, np.float32)
    f2 = f1.copy()
    for c in np.ndindex(3, 3, 3):
        q = i + np.array(c) - 1
        at = np.stack([_hash(q[..., 0], q[..., 1], q[..., 2], seed + s) for s in (1, 2, 3)], -1) + q
        d = np.sqrt(((p - at) ** 2).sum(-1)).astype(np.float32)
        f2 = np.where(d < f1, f1, np.minimum(f2, d))
        f1 = np.minimum(f1, d)
    return f1, f2
