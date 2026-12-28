"""Хват двумя руками: цели для решателя и сами позы.

Куда ложатся пальцы, записано в файле пистолета (striker.py, hammerfired.py), раздел «Хват».
"""
import numpy as np

import striker
from hands import FINGERS, Hand, close, solve, unit
from sdf import Grid


gun = striker  # какой пистолет в руках, см. use()


def use(module):
    global gun
    gun = module


def gun_field(step=1.0):
    """Один общий объём пистолета с запасом вокруг: по нему решатель меряет касания."""
    space = Grid((-60, -175, -215), (60, 25, 85), step)
    original, well, total = gun.Grid, gun.WELL, None
    # Для касаний рукоятка сплошная: пустая шахта сбила бы расстояния внутри неё.
    gun.Grid, gun.WELL = lambda low, high, _: space, gun.SOLID_WELL
    try:
        for name in gun.HELD:
            _, d = gun.PARTS[name][0]()
            d = np.broadcast_to(d, space.shape)
            total = d if total is None else np.minimum(total, d)
            if name in gun.TWINS:
                total = np.minimum(total, d[::-1])
    finally:
        gun.Grid, gun.WELL = original, well
    return space, np.asarray(total, np.float32)


def frame_of(forward, across):
    f = unit(np.array(forward, float))
    a = np.array(across, float)
    a = unit(a - f * (a @ f))
    return np.stack([f, a, np.cross(f, a)], 1)


def aim(hand, forward, thumbward):
    """Начальный поворот кисти: куда смотрят костяшки и куда — сторона большого пальца."""
    hand.base = frame_of(forward, thumbward) @ frame_of(hand.forward, hand.across).T


NATURAL = {'index': (0.5, 0.0, 0.5, 0.2), 'middle': (1.0, 0.0, 1.2, 0.5), 'ring': (1.0, 0.0, 1.2, 0.5), 'pinky': (1.0, 0.0, 1.15, 0.5)}


def prior(hand, q, natural, stiff):
    out = []
    for f in FINGERS:
        for letter, rest, s in zip(('0a', '0b', '1a', '2a'), natural[f], (0.5, 0.45 if f == 'index' else 0.16, 0.5, 0.35)):
            out.append((q[hand.index(f + letter)] - rest) / s)
    limits = []
    for f in FINGERS:
        for letter, lo, hi in (('0a', -0.35, 1.6), ('0b', -0.4, 0.4), ('1a', 0.0, 1.85), ('2a', -0.1, 1.2)):
            v = q[hand.index(f + letter)]
            limits.append(max(0, v - hi) * 12 + min(0, v - lo) * 12)
    for name, lo, hi in (('thumb0a', -0.7, 0.7), ('thumb0b', -0.8, 0.8), ('thumb0c', -0.7, 0.7), ('thumb1a', -0.35, 0.9), ('thumb2a', -0.45, 1.1)):
        v = q[hand.index(name)]
        limits.append(max(0, v - hi) * 12 + min(0, v - lo) * 12)
        out.append(v / 0.8)
    return np.concatenate([np.array(out) * stiff, limits])


def apart(hand, p, press=1.0):
    """Соседние пальцы одной руки не проходят друг сквозь друга."""
    out = []
    names = ('thumb', *FINGERS)
    for a, b in zip(FINGERS, FINGERS[1:]):
        i, j = hand.pick(a), hand.pick(b)
        d = np.linalg.norm(p[i][:, None] - p[j][None], axis=2) - hand.ball_r[i][:, None] - hand.ball_r[j][None] + 1.5
        out.append(np.minimum(d, 0).ravel() * 0.35)
    i, j = hand.pick('thumb', (1, 2)), np.concatenate([hand.pick('index', (0, 1)), hand.pick('middle')])
    d = np.linalg.norm(p[i][:, None] - p[j][None], axis=2) - hand.ball_r[i][:, None] - hand.ball_r[j][None]
    out.append(np.minimum(d, 0).ravel() * 0.35)
    return np.concatenate(out)


OPEN = ((-0.1, 1.55), (-0.38, 0.38), (0.0, 1.8), (0.0, 1.1))


def wrap(hand, q, finger, room, mid, weight, placed=(), natural=0.7):
    """Сгибает палец до касания. room — расстояние до всего твёрдого, mid — где быть средней фаланге."""
    ids = hand.pick(finger)
    r = hand.ball_r[ids]
    last = np.array([hand.ball_tag[i][1] for i in ids])
    def cost(p, a):
        gap = room(p.reshape(-1, 3)).reshape(p.shape[:2]) - r
        for other, radii in placed:
            d = np.linalg.norm(p[:, :, None] - other[None, None], axis=3) - radii - r[:, None] + 1.5
            gap = np.minimum(gap, d.min(2))
        bad = (np.minimum(gap + 0.6, 0) ** 2).sum(1) * 2
        touch = (np.clip(gap, 0, 14)[:, last > 0] ** 2).sum(1) * 0.06
        place = (((p[:, last == 1].mean(1) - mid) * weight) ** 2).sum(1)
        # Кончик сгибается примерно вполовину меньше среднего сустава: так устроены сухожилия.
        tendon = ((a[:, 3] - 0.5 * a[:, 2]) / 0.35) ** 2 * natural
        return bad + touch + place + tendon + (a[:, 1] / 0.15) ** 2 * 0.3
    return close(hand, q, finger, cost, OPEN)


def thumb(hand, q, room, tip, middle):
    """Ставит большой палец: пробует несколько начал и берёт лучшее."""
    free = [hand.index(n) for n in ('thumb0a', 'thumb0b', 'thumb0c', 'thumb1a', 'thumb2a')]
    ids = hand.pick('thumb')
    r = hand.ball_r[ids]
    def goals(v):
        p = hand.balls(v)[ids]
        gap = room(p) - r
        return np.concatenate([np.minimum(gap + 0.5, 0) * 2, (p[-1] - tip) * 0.35, (p[7] - middle) * 0.25, v[free] * (0.5, 0.5, 0.8, 1.0, 1.4),
                               [min(0, v[free[3]] + 0.25) * 12, min(0, v[free[4]] + 0.3) * 12]])
    best = None
    for a in (-0.5, 0.0, 0.5):
        for b in (-0.5, 0.0, 0.5):
            start = q.copy()
            start[free] = (a, b, 0, 0.1, 0.1)
            got = solve(hand, start, goals, free, steps=30)
            best = got if best is None or got[1] < best[1] else best
    return best


def grip(space, field):
    """Возвращает руки и позы: палец на спуске, спуск дожат, палец вдоль рамки."""
    sdf = lambda p: space.sample(field, p)
    shift, front_strap = gun.SHIFT, gun.front_strap
    at = lambda *p: np.array(p, float) + shift  # точка, снятая на пистолете с ударником, у этого пистолета
    right = Hand(+1)
    aim(right, (0.16, -0.12, -0.98), (0.05, 0.95, -0.3))
    q = np.zeros(len(right.names))
    q[3:6] = at(14, -66, 82)
    for f in FINGERS:  # начинаем с раскрытой ладони и закрываем её на рукоятке
        q[right.index(f + '0a')], q[right.index(f + '1a')] = 0.1, 0.15

    pads = gun.PADS
    contact = np.concatenate([right.pick(f, (1, 2)) for f in pads])
    holding = np.concatenate([right.pick('palm')[[5, 6, 9, 10, 13, 14]]])

    def pad(hand, p, finger):
        return p[hand.pick(finger, 2)[-1]]

    soft = np.where([t[0] in ('palm', 'thumb') for t in right.ball_tag], 2.0, 0.6)
    web = right.pick('web')

    def right_palm(q):
        p = right.balls(q)
        gap = sdf(p) - right.ball_r
        knuckles = right.move(q, np.zeros(4, int), np.array([right.chain[f][0] for f in FINGERS]))
        want = np.array([(28, -52, -10), (32, -69, -11), (32, -86, -7), (29, -101, 0)]) + shift
        # Мякоть ладони проминается: пара миллиметров внутрь допустима.
        return np.concatenate([np.minimum(gap + soft, 0) * 1.5, gap[holding] * 0.06, (p[web[1]] - at(0, -50.5, 9)) * (0.35, 0.6, 0.35), (q[3:6] - at(18, -72, 78)) * 0.04, q[:3] * 1.0, ((knuckles - want) * (0.06, 0.12, 0.16)).ravel()])

    def right_goals(q, trigger_at):
        p = right.balls(q)
        gap = sdf(p) - right.ball_r
        out = [np.minimum(gap + soft, 0) * 1.5, gap[contact] * 0.25, gap[holding] * 0.05]
        for f, y in pads.items():
            mid = p[right.pick(f, 1)].mean(0)
            out.append((mid - (3, y, front_strap(y) - 9)) * (0.12, 0.35, 0.12))
        out.append((q - palm)[:6] * (6, 6, 6, 0.25, 0.25, 0.25))
        out.append((pad(right, p, 'index') - trigger_at) * 0.9)
        # Палец идёт вровень со спуском, а не сверху через край рамки.
        out.append([(p[right.pick('index', 1)[0]][1] - level) * 0.35, (p[right.pick('index', 2)[0]][1] - level + 1) * 0.35])
        out.append((p[right.pick('thumb', 2)[-1]] - at(-24.5, -36, -42)) * 0.3)
        out.append((p[right.pick('thumb', 1)[-1]] - at(-27, -38, -14)) * 0.2)
        out.append(prior(right, q, NATURAL, 0.6))
        out.append(apart(right, p))
        return np.concatenate(out)

    # Лицо крючка: в покое и после поворота на полный ход вокруг оси.
    py, pz = gun.PIN
    face = np.array(gun.FACE)
    level = py + face[0]  # на этой высоте палец подходит к крючку
    def on_trigger(angle):
        c, s = np.cos(angle), np.sin(angle)
        y, z = face
        return np.array([0.5, py + y * c + z * s, pz - y * s + z * c])
    q, _ = solve(right, q, right_palm, range(6))
    print('ладонь', q[:6].round(2), 'костяшки', right.move(q, np.zeros(4, int), np.array([right.chain[f][0] for f in FINGERS])).round(0).tolist())
    palm = q.copy()
    placed = []
    for f, y in pads.items():
        q, c = wrap(right, q, f, sdf, np.array([3, y, front_strap(y) - 9]), (0.12, 0.35, 0.12), placed)
        i = right.pick(f)
        placed.append((right.balls(q)[i], right.ball_r[i]))
        print('правая', f, round(c, 1))
    def reach(q, at):
        i = right.pick('index')
        def cost(p, a):
            gap = sdf(p.reshape(-1, 3)).reshape(p.shape[:2]) - right.ball_r[i]
            return (np.minimum(gap + 0.6, 0) ** 2).sum(1) * 2 + ((p[:, -1] - at) ** 2).sum(1) * 0.8 + (a[:, 1] / 0.4) ** 2 + ((p[:, 4, 1] - level) * 0.25) ** 2
        return close(right, q.copy(), 'index', cost, OPEN)[0]
    q = reach(q, on_trigger(0))
    q, c = thumb(right, q, sdf, at(-24.5, -36, -42), at(-27, -38, -14))
    print('правый большой', round(float(c), 1))
    q, cost = solve(right, q, lambda v: right_goals(v, on_trigger(0)), steps=100)
    finger = [right.index('index' + s) for s in ('0a', '0b', '1a', '2a')]
    pulled, cost2 = solve(right, reach(q, on_trigger(12.5 / 24)), lambda v: right_goals(v, on_trigger(12.5 / 24)), finger)

    def straight(v):
        p = right.balls(v)
        gap = (sdf(p) - right.ball_r)[right.pick('index')]
        return np.concatenate([np.minimum(gap, 0) * 2, (p[right.pick('index', 2)[-1]] - at(20.5, -40, -88)) * 0.4, (v[finger] - (0.1, 0, -0.30, -0.22)) * (0.4, 0.8, 9, 9)])  # модель руки с расслабленным пальцем: прямой он при минусе
    s = q.copy()
    s[finger] = (0.2, 0, -0.2, -0.1)
    safe, cost3 = solve(right, s, straight, finger)

    left = Hand(-1)
    aim(left, (0.30, -0.42, -0.86), (-0.1, 0.80, -0.55))
    other = right.balls(q)
    l = np.zeros(len(left.names))
    l[:3], l[3:6] = (0.28, 0.14, -0.04), at(-52, -99, 33)
    natural = {f: (0.95, 0.0, 0.95, 0.45) for f in FINGERS}
    for f in FINGERS:
        l[left.index(f + '0a')], l[left.index(f + '1a')] = 0.1, 0.15
    lower = gun.SUPPORT
    touching = np.concatenate([left.pick(f, (1, 2)) for f in FINGERS])

    def left_goals(v):
        p = left.balls(v)
        gap = sdf(p) - left.ball_r
        hands = (np.linalg.norm(p[:, None] - other[None], axis=2) - right.ball_r[None]).min(1) - left.ball_r
        near = np.minimum(gap, hands)
        out = [np.minimum(gap + 0.8, 0) * 1.2, np.minimum(hands + 1.6, 0) * 0.8, near[touching] * 0.2]
        for f, y in lower.items():
            mid = p[left.pick(f, 1)].mean(0)
            out.append((mid - (-3, y, front_strap(y) - 26)) * (0.08, 0.3, 0.1))
        out.append((v - base)[:6] * (6, 6, 6, 0.2, 0.2, 0.2))
        palm = left.pick('palm')[[1, 2, 5, 6]]
        out.append(near[palm] * 0.12)
        out.append((p[left.pick('thumb', 2)[-1]] - at(-22.5, -46, -86)) * 0.3)
        out.append((p[left.pick('thumb', 1)[-1]] - at(-26, -52, -52)) * 0.25)
        out.append(prior(left, v, natural, 0.6))
        out.append(apart(left, p))
        return np.concatenate(out)
    def left_palm(v):
        p = left.balls(v)
        near = np.minimum(sdf(p), (np.linalg.norm(p[:, None] - other[None], axis=2) - right.ball_r[None]).min(1)) - left.ball_r
        return np.concatenate([np.minimum(near, 0) * 1.5, near[left.pick('palm')[[1, 2, 5, 6]]] * 0.12, (v[3:6] - at(-50, -99, 33)) * 0.12, (v[:3] - (0.28, 0.14, -0.04)) * 6])
    l, _ = solve(left, l, left_palm, range(6))
    base = l.copy()
    print('левая ладонь', l[:6].round(2))
    solid = lambda p: np.minimum(sdf(p), np.concatenate([(np.linalg.norm(c[:, None] - other[None], axis=2) - right.ball_r[None]).min(1) for c in np.array_split(p, 40)]) + 1.2)
    placed = []
    for f, y in lower.items():
        l, c = wrap(left, l, f, solid, np.array([-3, y, front_strap(y) - 26]), (0.08, 0.3, 0.08), placed)
        i = left.pick(f)
        placed.append((left.balls(l)[i], left.ball_r[i]))
        print('левая', f, round(c, 1))
    l, c = thumb(left, l, solid, at(-22.5, -46, -86), at(-26, -52, -52))
    print('левый большой', round(float(c), 1))
    l, cost4 = solve(left, l, left_goals, steps=100)
    print('невязки:', *(round(float(c), 1) for c in (cost, cost2, cost3, cost4)))
    return right, dict(rest=q, pulled=pulled, safe=safe), left, l


# Магазин в шахте: ось наклонена вместе с рукояткой, донце внизу.
def magazine_axes():
    """Вверх по магазину, вперёд от него и середина донца."""
    k = gun.MAGAZINE['lean']
    return unit(np.array((0, 1, -k))), unit(np.array((0, -k, -1.0))), np.array(gun.MAGAZINE['butt'])


def magazine_field(step=1.0):
    space = Grid((-60, -200, -90), (90, 0, 90), step)
    shape = gun.MAGAZINE
    lean = space.z + space.y * shape['lean'] + shape['offset']
    x, y = space.x, space.y
    body = gun.box(x, y, lean, *shape['body'], 1.6)
    plate = gun.box(x, y, lean, *shape['plate'], 1.6)
    return space, np.minimum(body, plate).astype(np.float32)


def thumbs(space, field, right, rest):
    """Большой палец правой: на кнопке магазина и на задержке затвора."""
    sdf = lambda p: space.sample(field, p)
    out = {}
    for name, tip, middle in (('eject', *gun.EJECT), ('drop', *gun.DROP)):
        out[name], c = thumb(right, rest.copy(), sdf, tip, middle)
        print('большой:', name, round(float(c), 1))
    return out


def reload(space, field, right, rest, left, held):
    """Левая рука у магазина: hold держит его, open подаёт ладонью под донце.

    Обе позы посчитаны там, где магазин стоит в шахте, и возвращаются с ладонью из хвата:
    в игре кисть переносится целиком, меняются только пальцы.
    """
    sdf = lambda p: space.sample(field, p)
    UP, AHEAD, BUTT = magazine_axes()
    room, solid = magazine_field()
    mag = lambda p: np.where(np.all((p > room.low + 1) & (p < room.low + (np.array(room.shape) - 2) * room.step), -1), room.sample(solid, p.reshape(-1, 3)).reshape(p.shape[:-1]), 40.0)
    other = right.balls(rest)
    mine = getattr(left, 'base')
    a = np.radians(42)
    aim(left, np.cos(a) * UP + np.sin(a) * AHEAD, (-1.0, 0, 0))
    q = np.zeros(len(left.names))
    q[3:6] = BUTT - 50 * UP + 30 * AHEAD + (22, 0, 0)
    for f in FINGERS:
        q[left.index(f + '0a')], q[left.index(f + '1a')] = 0.3, 0.2
    palm_balls = np.concatenate([left.pick('palm'), left.pick('thumb', 0)])
    at = lambda v, points: left.move(v, np.zeros(len(points), int), np.array(points))
    knuckles = [left.chain[f][0] for f in ('index', 'middle')]

    def palm(v):
        p = left.balls(v)
        r = left.ball_r
        gap = mag(p) - r
        hands = (np.linalg.norm(p[palm_balls][:, None] - other[None], axis=2) - right.ball_r[None]).min(1) - r[palm_balls]
        k = at(v, knuckles)
        index = k[0] - (BUTT + 24 * UP + 32 * AHEAD)
        return np.concatenate([np.minimum(gap[palm_balls], 0) * 2, np.minimum(hands, 0), [np.sort(gap[palm_balls])[:3].sum() * 0.2],
                               index * (0.3, 0.05, 0.05), v[:3] * 5])

    q, c = solve(left, q, palm, range(6))
    print('ладонь под донцем', q[:6].round(2), round(float(c), 1))
    face = lambda side, up, ahead=0.0: BUTT + up * UP + ahead * AHEAD + np.array((side, 0, 0))

    hold, placed = q.copy(), []
    i = left.pick('index')
    def along(p, a):
        gap = mag(p) - left.ball_r[i]
        return (np.minimum(gap + 0.6, 0) ** 2).sum(1) * 2 + (np.clip(gap, 0, 20)[:, 4:] ** 2).sum(1) * 0.12 + (p[:, 4:, 0] ** 2).mean(1) * 0.12 + (a[:, 1] / 0.3) ** 2
    hold, c = close(left, hold, 'index', along, OPEN)
    print('указательный по магазину', round(c, 1))
    placed.append((left.balls(hold)[i], left.ball_r[i]))
    for f, up in (('middle', 46), ('ring', 27), ('pinky', 10)):
        hold, c = wrap(left, hold, f, mag, face(18, up, 6), (0.1, 0.1, 0.05), placed, natural=0.4)
        j = left.pick(f)
        placed.append((left.balls(hold)[j], left.ball_r[j]))
        print('держит', f, round(c, 1))
    hold, c = thumb(left, hold, mag, face(-18, 50, 2), face(-21, 28, 8))
    print('большой на магазине', round(float(c), 1))

    # Раскрытая ладонь под донцем: пальцы уходят перед правой рукой и ничего не задевают.
    opened = q.copy()
    for f, angles in zip(FINGERS, ((0.12, -0.10, 0.22, 0.12), (0.10, -0.02, 0.26, 0.15), (0.14, 0.05, 0.32, 0.18), (0.22, 0.14, 0.38, 0.2))):
        for letter, v in zip(('0a', '0b', '1a', '2a'), angles):
            opened[left.index(f + letter)] = v
    p = left.balls(opened)
    clear = (np.linalg.norm(p[:, None] - other[None], axis=2) - right.ball_r[None]).min(1) - left.ball_r
    print('раскрытая рука у вставленного магазина: до правой', round(float(clear.min()), 1), left.ball_tag[int(clear.argmin())], 'до пистолета', round(float((sdf(p) - left.ball_r).min()), 1))

    there = left.frames(q)
    left.base = mine
    here = left.frames(held)
    turn = there[0][0] @ here[0][0].T
    shift = there[1][0] - turn @ here[1][0]
    back = lambda v: np.concatenate([held[:6], v[6:]])
    return dict(hold=back(hold), open=back(opened)), (turn, shift), (room, solid)


def report(space, field, hand, q, title):
    p = hand.balls(q)
    gap = space.sample(field, p) - hand.ball_r
    print(title, 'глубже всего в пистолете', round(float(gap.min()), 1), 'мм', hand.ball_tag[int(gap.argmin())])
    for name in ('thumb', *FINGERS):
        i = hand.pick(name, 2)[-1]
        print(f'  {name:6} кончик {p[i].round(0)} зазор {gap[i]:.1f}  углы', *(f'{q[k]*57.3:.0f}' for k, n in enumerate(hand.names) if n.startswith(name)))
