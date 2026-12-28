"""Тир по фотографиям: дорожка у левой стены. Метры, оси игры, глаз стрелка в (0; 1,55; 0)."""
import numpy as np

from kit import Kit, spin

LEFT, RIGHT, BACK, TRAP = -1.15, 5.6, 3.2, -27.6
CEILING, LOW = 3.05, 2.78  # потолок ступенькой: дальняя часть ниже
STEP = -11.6
WIRE = 2.27
WHITE, GREY, BLACK, YELLOW = (0.80, 0.79, 0.75), (0.30, 0.31, 0.32), (0.022, 0.022, 0.024), (0.72, 0.50, 0.03)
SILVER, STEEL = (0.52, 0.53, 0.53), (0.16, 0.16, 0.165)


def shell(k):
    """Пол, стены, потолок."""
    cuts = [BACK, -1, -5, -9, -13, -17, -21, -25, TRAP]
    for a, b in zip(cuts, cuts[1:]):
        near = 1.0 if b > -14 else 0.75
        k.quad('floor', (LEFT, 0, a), (RIGHT - LEFT, 0, 0), (0, 0, b - a), density=near, shift=(LEFT / 4, -a / 4))
    for a, b in ((-1.0, -5), (-5, STEP)):
        k.quad('concrete', (LEFT, CEILING, b), (RIGHT - LEFT, 0, 0), (0, 0, a - b), density=0.7, shift=(0, b / 4))
    for a, b in ((STEP, -16), (-16, -21), (-21, TRAP)):
        k.quad('concrete', (LEFT, LOW, b), (RIGHT - LEFT, 0, 0), (0, 0, a - b), (0.92, 0.92, 0.95), 0.7, (0.3, b / 4))
    k.quad('concrete', (LEFT, LOW, STEP), (RIGHT - LEFT, 0, 0), (0, CEILING - LOW, 0), density=0.6)
    # Подвесной потолок над стрелком.
    k.quad('plain', (LEFT, 2.72, -1.0), (RIGHT - LEFT, 0, 0), (0, 0, BACK + 1.0), (0.72, 0.72, 0.70), 0.5)
    k.quad('plain', (RIGHT, 2.72, -1.0), (LEFT - RIGHT, 0, 0), (0, CEILING - 2.72, 0), (0.6, 0.6, 0.58), 0.4)
    # Левая стена.
    for a, b in ((BACK, -1), (-1, -5), (-5, -6.36)):
        k.quad('plaster', (LEFT, 0, a), (0, 0, b - a), (0, CEILING, 0), density=1.0, shift=(-a / 4, 0))
    k.box('plain', (LEFT - 0.04, 0, -6.40), (LEFT - 0.03, CEILING, -6.36), BLACK, 'lbtnf', 0.3)
    k.quad('plaster', (LEFT, 0, -6.40), (0, 0, -3.1), (0, CEILING, 0), (0.93, 0.93, 0.93), 1.0, (0.35, 0.1))
    k.box('plaster', (LEFT, 1.86, -10.3), (LEFT + 0.42, CEILING, -9.5), skip='lt')
    k.quad('plaster', (LEFT, 0, -9.5), (0.12, 0, 0), (0, 1.86, 0), density=0.6)
    for a, b in ((-9.5, -14), (-14, -20), (-20, TRAP)):
        shade = 0.9 if b > -15 else 0.72
        k.quad('plaster', (LEFT + 0.12, 0, a), (0, 0, b - a), (0, CEILING, 0), (shade,) * 3, 0.8, (-a / 4 + 0.4, 0))
    # Правая стена и задняя за спиной.
    for a, b in ((TRAP, -20), (-20, -14), (-14, -8), (-8, -2), (-2, BACK)):
        k.quad('plaster', (RIGHT, 0, a), (0, 0, b - a), (0, CEILING, 0), (0.9, 0.9, 0.9), 0.5, (a / 4, 0.3))
    k.quad('plaster', (RIGHT, 0, BACK), (LEFT - RIGHT, 0, 0), (0, 2.72, 0), density=0.4)
    # Плинтус, полка вдоль стены, петли двери.
    k.box('plain', (LEFT, 1.13, -6.3), (LEFT + 0.055, 1.17, BACK), (0.66, 0.64, 0.58), 'ln', 0.8)
    k.box('plain', (LEFT, 1.10, -6.3), (LEFT + 0.02, 1.13, BACK), (0.50, 0.48, 0.43), 'lnt', 0.6)
    for y in (0.35, 0.8, 1.25, 1.7, 2.15):
        k.box('plain', (LEFT, y, -6.415), (LEFT + 0.018, y + 0.10, -6.345), (0.36, 0.35, 0.33), 'l', 0.6)
    for a, b in ((BACK, -6.36), (-6.40, -9.5)):
        k.box('plain', (LEFT, 0, b), (LEFT + 0.015, 0.07, a), (0.20, 0.20, 0.20), 'lbnf', 0.5)


def panels(k):
    """Звукопоглощающие щиты в два ряда."""
    def panel(y0, y1, z0, z1, x=LEFT, side=1, tint=(1, 1, 1)):
        depth = 0.055 * side
        lo, hi = sorted((x, x + depth))
        face = ((x + depth, y0, z1), (0, 0, z0 - z1)) if side > 0 else ((x + depth, y0, z0), (0, 0, z1 - z0))
        k.quad('acoustic', face[0], face[1], (0, y1 - y0, 0), tint, 0.9)
        k.box('plain', (lo, y0, z0), (hi, y1, z1), (0.34, 0.35, 0.36), 'lr', 0.8)
        for edge in (y0, y1 - 0.022):  # алюминиевая кайма
            k.box('metal', (hi if side > 0 else lo - 0.004, edge, z0), (hi + 0.004 if side > 0 else lo, edge + 0.022, z1), SILVER, 'nf' + ('l' if side > 0 else 'r'), 0.5)
        for edge in (z0, z1 - 0.022):
            k.box('metal', (hi if side > 0 else lo - 0.005, y0, edge), (hi + 0.005 if side > 0 else lo, y1, edge + 0.022), SILVER, 'tb' + ('l' if side > 0 else 'r'), 0.5)

    for z0, z1 in ((-6.2, -3.62), (-3.58, -1.0), (-0.96, 1.6)):
        panel(1.93, 2.86, z0, z1, tint=(1, 1, 1.02))
        panel(0.06, 0.84, z0, z1, tint=(0.95, 0.96, 0.98))
    for z0, z1 in ((-7.2, -4.62), (-4.58, -2.0), (-1.96, 0.6)):
        panel(1.93, 2.86, z0, z1, RIGHT, -1)
        panel(0.06, 0.84, z0, z1, RIGHT, -1)


def patch(k, o, u, v, tint, angle):
    """Заплатка из клейкой ленты: чуть повёрнута и чуть приподнята."""
    o, u, v = (np.asarray(x, float) for x in (o, u, v))
    n = np.cross(u, v)
    r = spin(n, angle)
    k.quad('metal' if tint in (SILVER, GREY) else 'plain', o + n / np.linalg.norm(n) * 0.0015, r @ u, r @ v, tint, 1.4)


def louvre(k, x, y, z, w, d, frame=(0.45, 0.43, 0.38)):
    """Решётка на нижней грани короба."""
    k.quad('plain', (x, y - 0.002, z), (w, 0, 0), (0, 0, d), (0.02, 0.02, 0.02), 0.6)
    for a, b in (((x - 0.03, z - 0.03), (x + w + 0.03, z)), ((x - 0.03, z + d), (x + w + 0.03, z + d + 0.03)), ((x - 0.03, z), (x, z + d)), ((x + w, z), (x + w + 0.03, z + d))):
        k.box('metal', (a[0], y - 0.012, a[1]), (b[0], y, b[1]), frame, 't', 0.8)
    n = int(d / 0.024)
    for i in range(n):
        old = k.at, k.turn
        k.local((x + w / 2, y - 0.006, z + (i + 0.5) * d / n), spin((1, 0, 0), 0.6))
        k.box('metal', (-w / 2, -0.0008, -0.011), (w / 2, 0.0008, 0.011), frame, 'lr', 0.35)
        k.at, k.turn = old


def duct(k, z0, z1, y0, y1, tint, seed, x0=LEFT + 0.2, x1=RIGHT, joint=1.25, density=1.1, patches=9):
    """Вентиляционный короб поперёк зала: фланцы, рёбра жёсткости, подвесы, заплатки."""
    rng = np.random.default_rng(seed)
    x = x0
    n = 0
    while x < x1 - 0.01:
        end = min(x + joint, x1)
        k.box('zinc', (x, y0, z0), (end, y1, z1), tuple(np.array(tint) * rng.uniform(0.93, 1.05)), ('l' if n else '') + 'r', density)
        for m in (0.34, 0.67):  # выштампованные рёбра
            at = x + (end - x) * m
            k.box('zinc', (at - 0.006, y0 - 0.004, z0), (at + 0.006, y1, z1 + 0.004), tint, 'tf', 0.5)
        if end < x1 - 0.02:
            k.box('metal', (end - 0.016, y0 - 0.026, z0 - 0.026), (end + 0.016, y1 + 0.02, z1 + 0.026), (0.60, 0.61, 0.61), 't', 0.7)
            k.rod('metal', (end + 0.03, y0 - 0.06, z1 + 0.034), (end + 0.03, CEILING, z1 + 0.034), 0.005, 6, SILVER)
            k.box('metal', (end - 0.02, y0 - 0.066, z0 - 0.06), (end + 0.05, y0 - 0.028, z1 + 0.06), (0.42, 0.43, 0.43), '', 0.6)
            for s in (0.12, 0.3, 0.5, 0.7, 0.88):  # болты фланца
                k.lathe('metal', [(0.007, 0), (0.007, 0.006), (0, 0.006)], (end, y0 + (y1 - y0) * s, z1 + 0.026), 6, 'z', (0.3, 0.3, 0.3), 0.3, False)
        x, n = end, n + 1
    for _ in range(patches):
        w, h = rng.uniform(0.05, 0.10), rng.uniform(0.05, 0.10)
        px, py = rng.uniform(x0 + 0.1, x1 - 0.3), rng.uniform(y0 + 0.05, y1 - 0.14)
        patch(k, (px, py, z1), (w, 0, 0), (0, h, 0), [SILVER, GREY, (0.42, 0.43, 0.43), GREY, (0.62, 0.61, 0.58)][rng.integers(5)], rng.normal(0, 0.35))
    for _ in range(patches // 2):
        w, h = rng.uniform(0.05, 0.09), rng.uniform(0.05, 0.09)
        patch(k, (rng.uniform(x0 + 0.1, x1 - 0.3), y0, rng.uniform(z0 + 0.1, z1 - 0.15)), (w, 0, 0), (0, 0, h), [SILVER, GREY][rng.integers(2)], rng.normal(0, 0.3))


def ducts(k):
    duct(k, -2.45, -1.70, 2.50, 3.0, (0.98, 0.93, 0.84), 3, patches=3)
    louvre(k, -0.70, 2.50, -2.25, 0.62, 0.34)
    louvre(k, 1.10, 2.50, -2.25, 0.62, 0.34)
    louvre(k, 3.10, 2.50, -2.25, 0.62, 0.34)
    duct(k, -4.70, -3.95, 2.36, 2.94, (1, 1, 1), 4, patches=11)
    patch(k, (-0.10, 2.62, -3.95), (0.085, 0, 0), (0, 0.16, 0), YELLOW, 0.02)
    patch(k, (1.45, 2.36, -4.35), (0.09, 0, 0), (0, 0, 0.05), YELLOW, 0.1)
    louvre(k, 0.18, 2.36, -4.45, 0.30, 0.22, SILVER)
    louvre(k, 2.60, 2.36, -4.45, 0.30, 0.22, SILVER)
    duct(k, -11.45, -10.75, 2.40, 2.76, (1.05, 1.05, 1.05), 5, x0=LEFT + 0.42, joint=1.5, patches=16)
    louvre(k, 0.10, 2.40, -11.25, 0.4, 0.2, SILVER)
    louvre(k, 2.40, 2.40, -11.25, 0.4, 0.2, SILVER)
    duct(k, -19.6, -19.0, 2.36, 2.68, (0.8, 0.8, 0.8), 6, x0=LEFT + 0.12, joint=1.6, density=0.6, patches=8)


def flood(k, x, y, z, pitch=0.42):
    """Чёрный прожектор с рёбрами: светит вдоль дорожки, к стрелку обращён спиной."""
    k.local((x, y, z), spin((1, 0, 0), -pitch))
    k.box('plain', (-0.17, -0.055, -0.05), (0.17, 0.055, 0.0), BLACK, 'f', 1.0)
    k.quad('lamp', (0.155, -0.045, -0.051), (-0.31, 0, 0), (0, 0.09, 0), (1, 0.97, 0.9), 0.2)
    for i in range(15):
        at = -0.155 + i * 0.022
        k.box('plain', (at - 0.002, -0.05, 0.0), (at + 0.002, 0.05, 0.035), BLACK, 'f', 0.5)
    k.box('plain', (-0.05, 0.055, -0.03), (0.05, 0.10, 0.0), BLACK, '', 0.6)
    k.local()


# Прожектора: место, наклон и мощность.
FLOODS = [(1.30, 2.27, -4.55, 0.36, 170), (3.9, 2.27, -4.55, 0.40, 130), (0.45, 2.32, -11.6, 0.34, 62), (2.9, 2.32, -11.6, 0.34, 100), (1.2, 2.28, -19.75, 0.40, 120)]
LAMPS = [(x, 2.72, z) for z in (-0.55, 0.65, 1.9) for x in (-0.55, 0.65, 1.95, 3.3, 4.6)]


def lights(k):
    for x, y, z, pitch, _ in FLOODS:
        flood(k, x, y, z, pitch)
    for x, y, z in LAMPS:
        k.lathe('metal', [(0.075, 0.0), (0.098, -0.006), (0.106, 0.0)], (x, y, z), 28, tint=(0.75, 0.75, 0.75), density=0.6)
        k.lathe('lamp', [(0.0, -0.002), (0.075, -0.002)], (x, y, z), 28, tint=(1, 0.98, 0.94), density=0.2)
    # Плитки подвесного потолка.
    for x in np.arange(LEFT + 0.55, RIGHT, 0.6):
        k.box('plain', (x - 0.012, 2.716, -1.0), (x + 0.012, 2.72, BACK), (0.62, 0.62, 0.60), 'tnflr', 0.4)
    for z in np.arange(-0.85, BACK, 0.6):
        k.box('plain', (LEFT, 2.7165, z - 0.012), (RIGHT, 2.72, z + 0.012), (0.62, 0.62, 0.60), 'tnflr', 0.4)


def trap(k):
    """Пулеулавливатель: ребристая чёрная стенка с отогнутым верхом."""
    k.quad('trap', (LEFT, 0, TRAP), (RIGHT - LEFT, 0, 0), (0, LOW, 0), density=0.8, shift=(0, 0))
    step = 0.31
    rng = np.random.default_rng(8)
    for i, x in enumerate(np.arange(LEFT + 0.16, RIGHT - 0.1, step)):
        deep = 0.115 + rng.uniform(-0.008, 0.008)
        top = 2.02 + rng.uniform(-0.01, 0.01)
        t = (rng.uniform(1.3, 2.4),) * 3
        k.box('trap', (x - 0.028, 0, TRAP), (x + 0.028, top, TRAP + deep), t, 'bft', 0.8)
        k.quad('trap', (x - 0.028, top, TRAP + deep), (0.056, 0, 0), (0.05, 0.16, -deep), t, 0.8)
        k.quad('trap', (x + 0.03, 0.0, TRAP + 0.02), (step - 0.06, 0, 0.022), (0, top, 0), (rng.uniform(0.45, 1.3),) * 3, 0.8)
        k.quad('trap', (x + 0.02, top + 0.16, TRAP + 0.012), (step - 0.03, 0, 0), (0, LOW - top - 0.16, 0), (0.8, 0.8, 0.8), 0.5)
    k.box('trap', (LEFT, 2.10, TRAP + 0.06), (RIGHT, 2.135, TRAP + 0.10), (2.2, 2.2, 2.2), 'lr', 0.6)
    # Крошка и свинцовая пыль у подножия.
    for _ in range(140):
        x, z = rng.uniform(LEFT + 0.2, RIGHT - 0.2), TRAP + 0.1 + abs(rng.normal(0, 0.5))
        s = rng.uniform(0.008, 0.03)
        k.local((x, 0, z), spin((0, 1, 0), rng.uniform(0, 3)))
        k.box('trap', (-s, 0, -s * 0.7), (s, s * 0.6, s * 0.7), (rng.uniform(1, 5),) * 3, 'b', 0.6)
    k.local()


def steel_targets(k):
    """Жёлтые стальные мишени на чёрных станинах у дальней стены."""
    rng = np.random.default_rng(12)

    def hits(x, y, reach, count):
        # Следы попаданий: краска сбита до свинца.
        for _ in range(count):
            a, r = rng.uniform(0, 2 * np.pi), reach * rng.uniform(0, 1) ** 0.6
            k.lathe('plain', [(rng.uniform(0.006, 0.017), 0), (0, 0)], (x + r * np.cos(a), y + r * np.sin(a), 0.0126), 7, 'z', (rng.uniform(0.10, 0.24),) * 3, 0.5, False)

    def stand(x, z, s=1.0, plates=1):
        k.local((x, 0, z))
        k.box('plain', (-0.16 * s, 0, -0.12), (0.16 * s, 0.018, 0.12), STEEL, 'b', 0.8)
        k.box('plain', (-0.02, 0.018, -0.02), (0.02, 0.44 * s, 0.0), STEEL, 'b', 0.8)
        if plates == 1:
            k.lathe('plain', [(0.0, 0.0), (0.13 * s, 0.0), (0.13 * s, 0.012), (0, 0.012)][::1], (0, 0.50 * s, 0.0), 24, 'z', YELLOW, 1.0, False)
            k.box('plain', (-0.05 * s, 0.10, 0.0), (0.05 * s, 0.40 * s, 0.011), YELLOW, 'f', 0.9)
            hits(0, 0.50 * s, 0.105 * s, 16)
            hits(0, 0.30 * s, 0.035, 4)
        else:
            k.box('plain', (-0.05, 0.12, 0.0), (0.05, 0.62, 0.012), GREY, 'f', 0.8)
            for dx, y in ((-0.12, 0.50), (0.12, 0.36)):
                k.lathe('plain', [(0.0, 0.0), (0.065, 0.0), (0.065, 0.012), (0, 0.012)], (dx, y, 0.0), 20, 'z', YELLOW, 1.0, False)
                hits(dx, y, 0.045, 5)
        k.local()

    stand(1.05, -25.6, plates=2)
    stand(2.05, -24.6)
    stand(3.15, -24.0, 1.05)
    stand(4.4, -25.2, plates=2)
    for x, z, w in ((0.35, -23.4, 0.12), (1.3, -24.1, 0.10), (2.3, -22.9, 0.14), (3.8, -23.2, 0.10)):
        k.local((x, 0, z), spin((0, 1, 0), x * 2))
        k.box('plain', (-w, 0, -0.06), (w, 0.05, 0.06), (0.20, 0.20, 0.21), 'b', 0.7)
        k.box('plain', (-w * 0.3, 0.05, -0.02), (w * 0.3, 0.11, 0.0), (0.14, 0.14, 0.15), 'b', 0.7)
    k.local()


def shields(k):
    """Белые противорикошетные щиты под потолком справа, все в отметинах."""
    rng = np.random.default_rng(12)
    for i, z in enumerate((-13.2, -14.7, -16.2, -17.7)):
        x0 = 1.75 - 0.12 * i
        k.local((0, LOW - 0.02, z), spin((1, 0, 0), 0.62))
        k.box('plaster', (x0, -0.46, -0.012), (RIGHT, 0, 0.012), (1.15, 1.14, 1.10), 't', 0.9)
        for _ in range(26):
            s = rng.uniform(0.006, 0.02)
            k.quad('plain', (rng.uniform(x0 + 0.05, RIGHT - 0.1), rng.uniform(-0.43, -0.04), 0.0128), (s, 0, 0), (0, s, 0), (0.12, 0.12, 0.12), 0.3)
        k.local()
    k.box('plain', (1.35, LOW - 0.16, -18.0), (1.45, LOW, -12.9), (0.62, 0.62, 0.60), 't', 0.7)
    k.local((0.62, LOW, -21.0), spin((1, 0, 0), 0.2))
    k.box('plaster', (-0.18, -0.34, -0.01), (0.18, 0, 0.01), (1.0, 1.0, 1.0), 't', 0.9)
    k.local()


def lane(k):
    """Место стрелка: стол с ковриком, бочки, стальная рама со стеклом, соседние дорожки."""
    for i in range(3):
        x0, x1 = LEFT + i * 1.85 + (0.02 if i else 0), LEFT + (i + 1) * 1.85 - 0.12
        if i == 0:
            x1 = 0.575
        k.quad('rubber', (x0, 0.982, -0.40), (x1 - x0, 0, 0), (0, 0, -0.45), density=1.6 if i == 0 else 0.6)
        k.box('plain', (x0, 0.93, -0.86), (x1, 0.98, -0.39), (0.05, 0.05, 0.052), '', 1.0 if i == 0 else 0.5)
        k.box('plain', (x0, 0.978, -0.862), (x1, 0.986, -0.85), (0.07, 0.07, 0.07), 'b', 1.0)
        for x in (x0 + 0.06, x1 - 0.10):
            k.box('plain', (x, 0, -0.80), (x + 0.04, 0.93, -0.76), STEEL, 'bt', 0.4)
            k.box('plain', (x, 0, -0.48), (x + 0.04, 0.93, -0.44), STEEL, 'bt', 0.4)
        # Рама с отметинами и стекло.
        x = x1 + 0.02 if i == 0 else x1 + 0.01
        k.box('plain', (x, 0, -0.92), (x + 0.075, 2.72, -0.845), (0.045, 0.046, 0.05), 'b', 1.0)
        k.box('plain', (x + 0.015, 0.40, -0.845), (x + 0.055, 0.44, 0.35), (0.045, 0.046, 0.05), '', 0.6)
        k.box('plain', (x + 0.015, 2.10, -0.845), (x + 0.055, 2.14, 0.35), (0.045, 0.046, 0.05), '', 0.6)
        k.box('plain', (x + 0.005, 0, 0.35), (x + 0.065, 2.14, 0.41), (0.045, 0.046, 0.05), 'b', 0.6)
        k.quad('glass', (x + 0.035, 0.44, 0.35), (0, 0, -1.195), (0, 1.66, 0), (1, 1, 1), 0.02)
        if i:
            continue
        # Бочки перед столом.
        for bx, bz in ((-0.72, -1.30), (0.18, -1.32)):
            wall = [(0.28, 0), (0.285, 0.03), (0.285, 0.27), (0.296, 0.285), (0.296, 0.30), (0.285, 0.315), (0.285, 0.58), (0.296, 0.595), (0.296, 0.61), (0.285, 0.625), (0.285, 0.86), (0.278, 0.885), (0.268, 0.89), (0.262, 0.875), (0.0, 0.872)]
            k.lathe('plain', wall, (bx, 0, bz), 48, tint=(0.016, 0.0165, 0.018), density=1.0)
            k.lathe('plain', [(0.035, 0), (0.035, 0.018), (0.028, 0.022), (0, 0.022)], (bx + 0.13, 0.872, bz + 0.10), 20, tint=(0.05, 0.05, 0.055), density=0.8)
        k.quad('plain', (-0.66, 0.8903, -1.045), (0.05, 0, 0), (0, 0, -0.012), (0.06, 0.18, 0.62), 1.0)
    # Полосы на полу: белая разметка дорожек, жёлто-чёрная у стола.
    k.quad('plain', (0.95, 0.002, -4.4), (0.05, 0, 0), (0.0, 0, -0.62), (0.66, 0.65, 0.61), 1.0)
    for d in (5, 7, 10, 15, 25):
        k.quad('plain', (LEFT + 0.14, 0.002, -d + 0.02), (0.22, 0, 0), (0, 0, -0.04), (0.60, 0.59, 0.55), 1.0)
        k.quad('plain', (1.35, 0.002, -d + 0.02), (0.22, 0, 0), (0, 0, -0.04), (0.60, 0.59, 0.55), 1.0)
    n = 26
    for i in range(n):
        x = LEFT + 0.03 + i * 0.07
        k.quad('plain', (x, 0.002, -0.30), (0.07, 0, 0), (0.0, 0, -0.06), YELLOW if i % 2 else BLACK, 1.0)


def props(k):
    """Вещи на столе: открытый кейс, запасной магазин, коробка патронов, лоток."""
    top = 0.984
    k.local((-0.74, top, -0.62), spin((0, 1, 0), 0.12))
    k.box('plain', (-0.17, 0, -0.13), (0.17, 0.045, 0.13), (0.035, 0.035, 0.037), 'bt', 1.6)
    k.quad('plain', (-0.16, 0.034, 0.12), (0.32, 0, 0), (0, 0, -0.24), (0.020, 0.020, 0.021), 1.8)
    for z in (-0.125, 0.12):
        k.box('plain', (-0.17, 0.034, z), (0.17, 0.045, z + 0.01), (0.035, 0.035, 0.037), 'b', 1.0)
    for i in range(12):  # «яичный» поролон
        for j in range(8):
            k.lathe('plain', [(0.0115, 0), (0.008, 0.007), (0, 0.009)], (-0.146 + i * 0.0265, 0.034, -0.10 + j * 0.0275), 8, tint=(0.024, 0.024, 0.025), density=0.8)
    k.local((-0.74, top + 0.045, -0.755), spin((0, 1, 0), 0.12) @ spin((1, 0, 0), -0.38))
    k.box('plain', (-0.17, 0, -0.018), (0.17, 0.26, 0.0), (0.035, 0.035, 0.037), '', 1.4)
    k.quad('plain', (-0.155, 0.015, 0.0006), (0.31, 0, 0), (0, 0.23, 0), (0.022, 0.022, 0.023), 1.4)
    # Магазин лежит на боку.
    k.local((-0.30, top + 0.0115, -0.58), spin((0, 1, 0), 0.5))
    k.box('plain', (-0.060, -0.011, -0.016), (0.052, 0.011, 0.016), (0.030, 0.030, 0.032), '', 2.0)
    k.box('plain', (0.052, -0.0125, -0.019), (0.061, 0.0125, 0.019), (0.022, 0.022, 0.024), '', 2.0)
    # Коробка на 50 патронов и лоток.
    k.local((-0.36, top, -0.735), spin((0, 1, 0), -0.18))
    k.box('plain', (-0.060, 0, -0.033), (0.060, 0.031, 0.033), (0.035, 0.115, 0.36), 'b', 2.0)
    k.quad('plain', (-0.050, 0.0313, 0.018), (0.070, 0, 0), (0, 0, -0.030), (0.62, 0.62, 0.60), 2.0)
    k.quad('plain', (-0.045, 0.006, 0.0333), (0.062, 0, 0), (0, 0.018, 0), (0.62, 0.62, 0.60), 2.0)
    k.local((-0.16, top, -0.74), spin((0, 1, 0), 0.08))
    k.box('plain', (-0.063, 0, -0.033), (0.063, 0.017, 0.033), (0.40, 0.40, 0.38), 'b', 1.6)
    rng = np.random.default_rng(4)
    for i in range(10):
        for j in range(5):
            at = (-0.0545 + i * 0.0121, 0.0172, -0.0242 + j * 0.0121)
            if j > 2 or rng.random() < 0.25:
                k.lathe('plain', [(0.0, 0.0002), (0.0052, 0.0002)][::-1], at, 10, tint=(0.03, 0.03, 0.03), density=0.6)
                continue
            k.lathe('brass', [(0.0050, 0), (0.0050, 0.0010), (0.0043, 0.0014), (0.0049, 0.0022), (0.0049, 0.006)][::1], (at[0], at[1] - 0.0045, at[2]), 12, tint=(1, 1, 1), density=0.6)
            k.lathe('brass', [(0.0049, 0), (0.0046, 0.0004), (0.0024, 0.0004), (0.0022, 0.0002), (0, 0.0002)], (at[0], at[1] + 0.0015, at[2]), 12, tint=(1, 1, 1), density=0.6)
    k.local()


def wires(k):
    """Тонкие тросы кареток."""
    for x in (-0.11, 0.11, 1.58, 1.80, 3.30, 3.52):
        k.rod('wire', (x, WIRE, 0.6), (x, WIRE - 0.02, -13.6), 0.0011, 5, STEEL, 0.02)
        k.rod('wire', (x, WIRE - 0.02, -13.6), (x, WIRE, TRAP + 0.1), 0.0011, 5, STEEL, 0.02)


def build():
    k = Kit(3)
    for part in (shell, panels, ducts, lights, trap, steel_targets, shields, lane, props, wires):
        part(k)
        k.local()
    return k
