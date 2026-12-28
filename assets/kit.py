"""Сборка зала из простых граней: у каждой грани две развёртки — под фактуру и под запечённый свет."""
import bpy
import numpy as np

# Размер плитки фактуры в метрах.
TILES = {'plaster': 4, 'concrete': 4, 'floor': 4, 'zinc': 1, 'trap': 2, 'acoustic': 0.4, 'rubber': 0.28}


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def spin(axis, angle):
    a, c, s = unit(axis), np.cos(angle), np.sin(angle)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


class Kit:
    def __init__(self, seed=1):
        self.rng = np.random.default_rng(seed)
        self.sheets = []  # вершины, грани, материал, цвет, uv, лист света, плотность
        self.turn, self.at = np.eye(3), np.zeros(3)

    def local(self, at=(0, 0, 0), turn=None):
        self.at, self.turn = np.asarray(at, float), np.eye(3) if turn is None else turn
        return self

    def sheet(self, mat, points, faces, uv, chart, tint, density, smooth=False):
        points = np.asarray(points, float) @ self.turn.T + self.at
        self.sheets.append((points, faces, mat, tint, np.asarray(uv, float), np.asarray(chart, float), density, smooth))

    def quad(self, mat, o, u, v, tint=(1, 1, 1), density=1.0, shift=None):
        """Прямоугольник: угол o, стороны u и v; лицо смотрит вдоль u × v."""
        o, u, v = (np.asarray(x, float) for x in (o, u, v))
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        p = [o, o + u, o + u + v, o + v]
        flat = np.array([[0, 0], [lu, 0], [lu, lv], [0, lv]])
        tile = TILES.get(mat, 1)
        shift = self.rng.random(2) if shift is None else np.asarray(shift, float)
        self.sheet(mat, p, [[0, 1, 2, 3]], flat / tile + shift, flat, tint, density)

    def box(self, mat, lo, hi, tint=(1, 1, 1), skip='', density=1.0):
        """Ящик. skip — какие грани не строить: l r b t n f (лево, право, низ, верх, ближняя, дальняя)."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        w, h, d = x1 - x0, y1 - y0, z1 - z0
        sides = {
            'l': ((x0, y0, z0), (0, 0, d), (0, h, 0)), 'r': ((x1, y0, z1), (0, 0, -d), (0, h, 0)),
            'b': ((x0, y0, z0), (w, 0, 0), (0, 0, d)), 't': ((x0, y1, z1), (w, 0, 0), (0, 0, -d)),
            'n': ((x0, y0, z1), (w, 0, 0), (0, h, 0)), 'f': ((x1, y0, z0), (-w, 0, 0), (0, h, 0)),
        }
        for side, (o, u, v) in sides.items():
            if side not in skip:
                self.quad(mat, o, u, v, tint, density)

    def lathe(self, mat, profile, centre, segments=24, axis='y', tint=(1, 1, 1), density=1.0, smooth=True):
        """Тело вращения по профилю [(радиус, высота)…]; снаружи — слева по ходу профиля снизу вверх."""
        prof = np.asarray(profile, float)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
        a = np.linspace(0, 2 * np.pi, segments + 1)
        ring = lambda r, y: np.stack([r * np.sin(a), np.full_like(a, y), r * np.cos(a)], 1)
        turn = {'y': np.eye(3), 'x': np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.0]]), 'z': np.array([[1.0, 0, 0], [0, 0, -1], [0, 1, 0]])}[axis]
        p = np.concatenate([ring(r, y) for r, y in prof]) @ turn.T + np.asarray(centre, float)
        n = segments + 1
        faces, wide = [], prof[:, 0].max() * 2 * np.pi
        flat = np.stack([np.tile(a / (2 * np.pi) * wide, len(prof)), np.repeat(run, n)], 1)
        for i in range(len(prof) - 1):
            for k in range(segments):
                f = [i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k]
                if prof[i, 0] < 1e-9:
                    f = [f[0], f[2], f[3]]
                elif prof[i + 1, 0] < 1e-9:
                    f = f[:3]
                faces.append(f)
        self.sheet(mat, p, faces, flat / TILES.get(mat, 1) + self.rng.random(2), flat, tint, density, smooth)

    def rod(self, mat, a, b, r, segments=8, tint=(1, 1, 1), density=0.5):
        """Круглый пруток между двумя точками."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        y = unit(b - a)
        x = unit(np.cross(y, (0.3, 0.1, 1.0) if abs(y[2]) < 0.9 else (1.0, 0.2, 0)))
        old = self.turn, self.at
        self.turn, self.at = old[0] @ np.stack([x, y, np.cross(x, y)], 1), old[0] @ a + old[1]
        self.lathe(mat, [(r, 0), (r, np.linalg.norm(b - a))], (0, 0, 0), segments, tint=tint, density=density)
        self.turn, self.at = old

    # ——— Раскладка листов света ———
    def pack(self, size, gap=3):
        """Укладывает листы полками в квадрат size; возвращает масштаб (точек на метр) и места."""
        dims = np.array([np.ptp(c, axis=0) * d for *_, c, d, _ in self.sheets])
        turned = dims[:, 1] > dims[:, 0]
        wide = np.where(turned[:, None], dims[:, ::-1], dims)

        def place(scale):
            px = np.ceil(wide * scale) + 1 + 2 * gap
            if px.max() > size:
                return None
            spot = np.zeros((len(px), 2))
            x = y = shelf = 0
            for i in np.lexsort((-px[:, 0], -px[:, 1])):
                if x + px[i, 0] > size:
                    x, y, shelf = 0, y + shelf, 0
                if y + px[i, 1] > size:
                    return None
                spot[i] = (x, y)
                x += px[i, 0]
                shelf = max(shelf, px[i, 1])
            return spot

        low, high = 1.0, 4000.0
        for _ in range(26):
            mid = (low + high) / 2
            low, high = (mid, high) if place(mid) is not None else (low, mid)
        return low, place(low), turned, gap

    def build(self, name, size):
        scale, spots, turned, gap = self.pack(size)
        mats = sorted({s[2] for s in self.sheets})
        verts, faces, which, uv0, uv1, colour, soft = [], [], [], [], [], [], []
        base = 0
        for i, (p, f, mat, tint, uv, chart, density, smooth) in enumerate(self.sheets):
            verts.append(p)
            c = (chart - chart.min(0)) * density * scale
            c = c[:, ::-1] * (1, -1) + (0, np.ptp(chart, axis=0)[0] * density * scale) if turned[i] else c
            c = (c + spots[i] + gap + 0.5) / size
            for face in f:
                faces.append([base + k for k in face])
                which.append(mats.index(mat)); soft.append(smooth)
                uv0.extend(uv[face]); uv1.extend(c[face]); colour.extend([(*tint, 1)] * len(face))
            base += len(p)
        p = np.concatenate(verts)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], faces)
        mesh.polygons.foreach_set('material_index', which)
        mesh.polygons.foreach_set('use_smooth', soft)
        for label, data in (('UVMap', uv0), ('Light', uv1)):
            mesh.uv_layers.new(name=label).data.foreach_set('uv', np.asarray(data, np.float32).ravel())
        mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.asarray(colour, np.float32).ravel())
        mesh.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj, mats, scale
