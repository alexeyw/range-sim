"""Кисти в хвате: скелет, решение позы по касаниям и сгибание сетки.

Исходная рука — «GEO-body_male_realistic» из Human Base Meshes (Blender Studio, CC0).
Пальцы не расставлены вручную: решатель сгибает суставы, пока подушечки не лягут на
рукоятку и спуск, а кости и ладонь не выйдут из металла. Всё в миллиметрах, оси игры.
"""
import numpy as np

FINGERS = ('index', 'middle', 'ring', 'pinky')
# Суставы левой руки модели, метры Blender: сняты по кольцам сетки и сдвинуты в середину пальца.
REST = {
    'wrist': (0.3725, -0.0628, 0.8820),
    'elbow': (0.2698, 0.0053, 1.1300),
    'thumb': [(0.3738, -0.0869, 0.8617), (0.3672, -0.1320, 0.8420), (0.3683, -0.1526, 0.8251), (0.3662, -0.1735, 0.8045)],
    'index': [(0.4048, -0.1102, 0.8187), (0.4191, -0.1450, 0.7863), (0.4209, -0.1573, 0.7655), (0.4158, -0.1643, 0.7420)],
    'middle': [(0.4092, -0.0925, 0.8100), (0.4291, -0.1212, 0.7742), (0.4325, -0.1338, 0.7466), (0.4313, -0.1402, 0.7180)],
    'ring': [(0.4054, -0.0766, 0.8053), (0.4307, -0.0966, 0.7647), (0.4294, -0.1037, 0.7388), (0.4225, -0.1132, 0.7142)],
    'pinky': [(0.4008, -0.0654, 0.8070), (0.4177, -0.0641, 0.7706), (0.4237, -0.0631, 0.7455), (0.4225, -0.0603, 0.7225)],
}
RADII = {'thumb': (12.5, 11.0, 8.6, 7.0), 'index': (12.0, 10.0, 8.4, 7.2), 'middle': (11.5, 9.0, 7.2, 6.2), 'ring': (11.0, 8.6, 6.7, 6.0), 'pinky': (10.5, 7.8, 6.1, 5.2)}


def game(p):
    p = np.asarray(p, float) * 1000
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def unit(v):
    return v / np.linalg.norm(v)


def turn(axis, angle):
    x, y, z = axis
    c, s = np.cos(angle), np.sin(angle)
    k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


class Hand:
    """side = −1 левая, +1 правая (зеркальная копия левой)."""

    def __init__(self, side):
        self.side = side
        flip = np.array([-side, 1, 1.0])  # модель левой руки стоит на +x, в игре левая на −x
        self.flip = np.array([1.0 if side < 0 else -1.0, 1, 1])
        at = lambda p: game(p) * self.flip
        self.wrist, self.elbow = at(REST['wrist']), at(REST['elbow'])
        self.chain = {f: np.array([at(p) for p in REST[f]]) for f in ('thumb', *FINGERS)}
        c = self.chain
        self.forward = unit(c['middle'][0] - self.wrist)
        across = c['index'][0] - c['pinky'][0]
        self.across = unit(across - self.forward * (across @ self.forward))
        normal = np.cross(self.across, self.forward)
        palm_side = c['middle'][2] - c['middle'][0]
        self.normal = normal * np.sign(normal @ (palm_side - self.forward * (palm_side @ self.forward)))
        # Кости: имя, родитель, сустав, оси сгибания.
        self.bones, self.parent, self.joint, self.axes = ['palm'], [-1], [self.wrist], [[]]
        for f in ('thumb', *FINGERS):
            p = c[f]
            for k in range(3):
                d = unit(p[k + 1] - p[k])
                if f == 'thumb':
                    # Большой палец сгибается поперёк ладони.
                    bend = unit(np.cross(d, unit(self.normal * 0.55 - self.across)))
                else:
                    bend = unit(np.cross(d, self.normal))
                side_axis = unit(np.cross(bend, d))
                self.bones.append(f + str(k))
                self.parent.append(0 if k == 0 else len(self.bones) - 2)
                self.joint.append(p[k])
                self.axes.append([bend, side_axis, d])
        self.joint = np.array(self.joint)
        # Шары внутри руки: ими решатель чувствует касания.
        balls = []
        def rod(bone, a, b, ra, rb, n, tag):
            for t in np.linspace(0, 1, n):
                balls.append((bone, a + (b - a) * t, ra + (rb - ra) * t, tag))
        for f in ('thumb', *FINGERS):
            i = self.bones.index(f + '0')
            for k in range(3):
                r = RADII[f]
                end = c[f][k + 1] - (unit(c[f][3] - c[f][2]) * r[3] * 0.85 if k == 2 else 0)
                rod(i + k, c[f][k], end, r[k], r[k + 1], 4, (f, k))
            if f != 'thumb':
                rod(0, self.wrist + (c[f][0] - self.wrist) * 0.3, c[f][0], 11.5, RADII[f][0], 4, ('palm', f))
        # Перепонка между большим и указательным: на ней сидит хвост рамки.
        a, b = c['thumb'][1], c['index'][0]
        back = unit(self.wrist - (a + b) / 2)
        for t in (0.35, 0.5, 0.65):
            balls.append((0, a + (b - a) * t + back * 3, 6.5, ('web', 0)))
        self.ball_bone = np.array([b[0] for b in balls])
        self.ball_at = np.array([b[1] for b in balls])
        self.ball_r = np.array([b[2] for b in balls])
        self.ball_tag = [b[3] for b in balls]
        # Параметры: поворот и сдвиг кисти, затем углы.
        self.names = ['rx', 'ry', 'rz', 'tx', 'ty', 'tz', 'thumb0a', 'thumb0b', 'thumb0c', 'thumb1a', 'thumb2a']
        for f in FINGERS:
            self.names += [f + '0a', f + '0b', f + '1a', f + '2a']

    def index(self, name):
        return self.names.index(name)

    def frames(self, q):
        """Матрицы костей 3×4 из позы покоя в позу хвата."""
        v = dict(zip(self.names, q))
        w = np.array(q[:3])
        a = np.linalg.norm(w)
        root = turn(w / a, a) if a > 1e-9 else np.eye(3)
        base = getattr(self, 'base', np.eye(3))
        R = [root @ base]
        t = [np.array(q[3:6]) - R[0] @ self.wrist]
        for i in range(1, len(self.bones)):
            name = self.bones[i]
            local = np.eye(3)
            for axis, letter in zip(self.axes[i], 'abc'):
                angle = v.get(name + letter)
                if angle:
                    local = turn(axis, angle) @ local
            p, j = self.parent[i], self.joint[i]
            R.append(R[p] @ local)
            t.append(R[p] @ j + t[p] - R[-1] @ j)
        return np.array(R), np.array(t)

    def move(self, q, bone, points):
        R, t = self.frames(q)
        return np.einsum('nij,nj->ni', R[bone], points) + t[bone]

    def balls(self, q):
        return self.move(q, self.ball_bone, self.ball_at)

    def pick(self, finger, k=None):
        return np.array([i for i, tag in enumerate(self.ball_tag) if tag[0] == finger and (k is None or tag[1] in np.atleast_1d(k))])


def solve(hand, q, residual, free=None, steps=60, stride=0.12):
    """Левенберг — Марквардт с численной производной. Шаг короткий: пальцы не перескакивают сквозь металл."""
    q = np.array(q, float)
    free = np.arange(len(q)) if free is None else np.array(free)
    h = np.where(free < 6, np.where(free < 3, 1e-4, 1e-2), 1e-4)
    r = residual(q)
    cost, damp = r @ r, 1e-2
    for _ in range(steps):
        J = np.empty((len(r), len(free)))
        for c, (i, e) in enumerate(zip(free, h)):
            p = q.copy()
            p[i] += e
            J[:, c] = (residual(p) - r) / e
        A, g = J.T @ J, J.T @ r
        better = False
        for _ in range(6):
            step = np.linalg.solve(A + damp * np.diag(np.diag(A) + 1e-6), -g)
            step /= max(1, np.abs(step / np.where((free >= 3) & (free < 6), 30, 1)).max() / stride)
            p = q.copy()
            p[free] += step
            r2 = residual(p)
            if r2 @ r2 < cost:
                better = True
                break
            damp *= 4
        if not better:
            break
        done = cost - r2 @ r2 < 1e-6 * cost
        q, r, cost, damp = p, r2, r2 @ r2, max(damp / 3, 1e-7)
        if done:
            break
    return q, cost


def turns(axis, angles):
    """Повороты вокруг одной оси на много углов сразу."""
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    s, c = np.sin(angles)[:, None, None], np.cos(angles)[:, None, None]
    return np.eye(3) + s * k + (1 - c) * (k @ k)


def close(hand, q, finger, cost, spans, rounds=3):
    """Перебирает сгибы одного пальца: cost получает точки шаров (N, шары, 3) и углы (N, 4)."""
    R, t = hand.frames(q)
    first = hand.bones.index(finger + '0')
    balls = hand.pick(finger)
    spans = [np.array(s, float) for s in spans]
    best = None
    for _ in range(rounds):
        axes = [np.linspace(*s, n) for s, n in zip(spans, (13, 5, 13, 9))]
        a = np.stack([g.ravel() for g in np.meshgrid(*axes, indexing='ij')], 1)
        x = hand.axes[first]
        turn0 = R[0] @ turns(x[1], a[:, 1]) @ turns(x[0], a[:, 0])
        turn1 = turn0 @ turns(hand.axes[first + 1][0], a[:, 2])
        turn2 = turn1 @ turns(hand.axes[first + 2][0], a[:, 3])
        j = hand.joint[first:first + 3]
        c0 = R[0] @ j[0] + t[0]
        c1 = c0 + turn0 @ (j[1] - j[0])
        c2 = c1 + turn1 @ (j[2] - j[1])
        p = np.empty((len(a), len(balls), 3))
        for m, i in enumerate(balls):
            k = hand.ball_bone[i] - first
            p[:, m] = (c0, c1, c2)[k] + (turn0, turn1, turn2)[k] @ (hand.ball_at[i] - j[k])
        score = cost(p, a)
        win = a[score.argmin()]
        best = win
        spans = [np.array([max(s[0], w - (s[1] - s[0]) / 7), min(s[1], w + (s[1] - s[0]) / 7)]) for s, w in zip(spans, win)]
    for letter, v in zip(('0a', '0b', '1a', '2a'), best):
        q[hand.index(finger + letter)] = v
    return q, float(score.min())


# ——— Сгибание сетки ———
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def weights(hand, points, finger_of):
    """Доли костей для каждой точки. finger_of — номер пальца или −1 для ладони и предплечья."""
    n = len(points)
    W = np.zeros((n, len(hand.bones)))
    def along(chain, p):
        """Положение вдоль ломаной пальца: 0 у основания, целые числа — суставы."""
        best, where = np.full(len(p), 1e9), np.zeros(len(p))
        for k in range(3):
            a, d = chain[k], chain[k + 1] - chain[k]
            t = (p - a) @ d / (d @ d)
            low = -np.inf if k == 0 else 0
            t = np.clip(t, low, 1 if k < 2 else np.inf)
            gap = np.linalg.norm(p - a - np.clip(t, 0, 1)[:, None] * d, axis=1)
            near = gap < best
            best[near], where[near] = gap[near], t[near] + k
        return where, best
    for f, name in enumerate(('thumb', *FINGERS)):
        mine = finger_of == f
        chain = hand.chain[name]
        s, _ = along(chain, points[mine])
        lengths = np.linalg.norm(np.diff(chain, axis=0), axis=1)
        first = hand.bones.index(name + '0')
        soft = 7.5 if name != 'thumb' else 9
        def bend(joint):  # 0 до сустава, 1 после; переход шириной soft мм в каждую сторону
            left = soft / lengths[joint - 1]
            right = soft / lengths[joint]
            return smooth(joint - left, joint + right, s)
        b1, b2 = bend(1), bend(2)
        root = smooth(-0.32, 0.30, s) if name != 'thumb' else np.ones(len(s))
        w = np.stack([root * (1 - b1), b1 * (1 - b2), b2], 1)
        rows = np.where(mine)[0]
        W[rows[:, None], [first, first + 1, first + 2]] = w
        W[rows, 0] = 1 - root
    # Ладонь: пальцы тянут за собой только кожу у костяшек, большой — своё возвышение.
    rest = np.where(finger_of < 0)[0]
    p = points[rest]
    pull = np.zeros((len(p), 5))
    for f, name in enumerate(FINGERS):
        chain = hand.chain[name]
        d = unit(chain[1] - chain[0])
        s = (p - chain[0]) @ d
        off = np.linalg.norm(p - chain[0] - s[:, None] * d, axis=1)
        pull[:, f + 1] = smooth(-12, 13, s) * smooth(24, 9, off)
    a, b = hand.chain['thumb'][0], hand.chain['thumb'][1]
    d = b - a
    t = np.clip((p - a) @ d / (d @ d), 0, 1.0)
    off = np.linalg.norm(p - a - t[:, None] * d, axis=1)
    pull[:, 0] = smooth(33, 13, off) * smooth(-0.15, 0.55, (p - a) @ d / (d @ d))
    total = pull.sum(1, keepdims=True)
    pull /= np.maximum(total, 1)
    for f, name in enumerate(('thumb', *FINGERS)):
        W[rest, hand.bones.index(name + '0')] = pull[:, f]
    W[rest, 0] = 1 - pull.sum(1)
    return W / W.sum(1, keepdims=True)


def mush(points, average, rounds):
    for _ in range(rounds):
        points = points * 0.4 + average(points) * 0.6
    return points


def settle(rest, posed, faces, average, rounds=14):
    """Кожа без разрывов: сглаживаем согнутую сетку и возвращаем на неё рельеф из позы покоя."""
    def frames(p):
        quad = np.array([f[:3] for f in faces])
        n = np.cross(p[quad[:, 1]] - p[quad[:, 0]], p[quad[:, 2]] - p[quad[:, 0]])
        normal = np.stack([sum(np.bincount(quad[:, c], n[:, k], len(p)) for c in range(3)) for k in range(3)], 1)
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
        tangent = p[partner] - p
        tangent -= normal * (tangent * normal).sum(1, keepdims=True)
        tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-9)
        return np.stack([tangent, np.cross(normal, tangent), normal], 2)
    partner = np.arange(len(rest))
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            partner[a] = b
    base, bent = mush(rest, average, rounds), mush(posed, average, rounds)
    local = np.einsum('nji,nj->ni', frames(base), rest - base)
    return bent + np.einsum('nij,nj->ni', frames(bent), local)


def skin(R, t, W, points, normals=None):
    """Сгибание двойными кватернионами: суставы не сплющиваются."""
    def quaternion(m):
        w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
        x = np.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2
        y = np.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2
        z = np.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2
        k = np.argmax([w, x, y, z])
        if k == 0: q = [w, (m[2, 1] - m[1, 2]) / 4 / w, (m[0, 2] - m[2, 0]) / 4 / w, (m[1, 0] - m[0, 1]) / 4 / w]
        elif k == 1: q = [(m[2, 1] - m[1, 2]) / 4 / x, x, (m[0, 1] + m[1, 0]) / 4 / x, (m[0, 2] + m[2, 0]) / 4 / x]
        elif k == 2: q = [(m[0, 2] - m[2, 0]) / 4 / y, (m[0, 1] + m[1, 0]) / 4 / y, y, (m[1, 2] + m[2, 1]) / 4 / y]
        else: q = [(m[1, 0] - m[0, 1]) / 4 / z, (m[0, 2] + m[2, 0]) / 4 / z, (m[1, 2] + m[2, 1]) / 4 / z, z]
        return np.array(q)
    def times(a, b):
        w1, x1, y1, z1 = np.moveaxis(a, -1, 0)
        w2, x2, y2, z2 = np.moveaxis(b, -1, 0)
        return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], -1)
    real = np.array([quaternion(m) for m in R])
    real *= np.where(real @ real[0] < 0, -1, 1)[:, None]
    dual = 0.5 * times(np.concatenate([np.zeros((len(t), 1)), t], 1), real)
    a, b = W @ real, W @ dual
    size = np.linalg.norm(a, axis=1, keepdims=True)
    a, b = a / size, b / size
    conj = a * [1, -1, -1, -1]
    def rotate(v):
        return times(times(a, np.concatenate([np.zeros((len(v), 1)), v], 1)), conj)[:, 1:]
    out = rotate(points) + 2 * times(b, conj)[:, 1:]
    return out if normals is None else (out, rotate(normals))
