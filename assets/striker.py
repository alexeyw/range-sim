"""Пистолеты с ударником — полноразмерный, с коротким и с длинным затвором: сетки деталей из полей расстояний.

Боковой профиль рамки снят с выпрямленного фото пистолета с коротким затвором: рамка и рукоятка у них общие,
у полноразмерного на 12 мм длиннее затвор и передняя часть рамки, у третьего рамка от него, а затвор длиннее
ещё на 21 мм. Габариты — из src/config/fullsize.js, shortslide.js и longslide.js.
Координаты в мм от верха прорези целика; ствол смотрит в −z.
"""
import numpy as np
from sdf import Grid, box, capsule, cut, cylinder, join, polygon, rounded, spline

FRONT, REAR = -174.0, 12.0      # торцы затвора
NOSE = -174.0                   # от чего отсчитан перёд рамки
RADIUS = 165.0                  # прицельная линия
VARIANTS = {'fullsize': (-174.0, -174.0, 165.0), 'shortslide': (-162.0, -162.0, 153.0), 'longslide': (-195.0, -174.0, 188.0)}
TOP, SPLIT = -4.6, -28.0        # верх затвора и стык с рамкой; штатная мушка невысокая, около 4,5 мм
HALF = 12.75                    # половина ширины затвора
BORE = -16.0                    # ось ствола
BUTT = -134.0                   # низ рукоятки без пятки магазина
PIN = (-39.2, -76.0)            # ось спускового крючка: y, z


def choose(name):
    global FRONT, NOSE, RADIUS
    FRONT, NOSE, RADIUS = VARIANTS[name]


def slide(step=0.22):
    g = Grid((-14, -30, FRONT - 2), (14, -2.5, REAR + 2), step)
    x, y, z = g.x, g.y, g.z
    section = polygon(x[..., 0], y[..., 0], [
        (-HALF, SPLIT), (HALF, SPLIT), (HALF, TOP - 2.6), (HALF - 3.4, TOP), (-HALF + 3.4, TOP), (-HALF, TOP - 2.6)])[..., None]
    length = np.abs(z - (FRONT + REAR) / 2) - (REAR - FRONT) / 2
    body = rounded(section, length, 0.45)
    # Нос пятого поколения сужается и скруглён спереди.
    nose = z - FRONT
    slope = np.maximum(0, 7 - nose)
    body = np.maximum(body, np.abs(x) - (HALF - 0.035 * slope**2))
    body = np.maximum(body, y - (TOP - 0.05 * slope**2))
    # Канал ствола, окно выброса, гнездо возвратной пружины.
    body = cut(body, cylinder(x, y - BORE, z, 7.35, FRONT - 5, -62))
    body = cut(body, cylinder(x, y - SPLIT + 1.5, z, 4.6, FRONT - 5, -80))
    port = box(x, y, z, -7.6, 20, TOP - 11.2, 5, -97, -62, 2.2)
    body = cut(body, port, 0.3)
    body = cut(body, box(x, y, z, 6, 20, TOP - 9.4, TOP - 2, -70, -60, 0.6), 0.3)
    # Насечки: по семь с каждой стороны спереди и сзади.
    for start, pitch in ((FRONT + 8.2, 5.1), (-33.5, 5.5)):
        for i in range(7):
            mid = start + i * pitch - 0.05 * (y - SPLIT)
            groove = np.maximum(np.maximum(np.abs(z - mid) - 0.5, HALF - 0.65 - np.abs(x)), y - (TOP - 1.6))
            body = cut(body, groove, 0.25)
    # Паз вокруг задней крышки и углубление под выбрасыватель.
    plate = rounded(polygon(x[..., 0], y[..., 0], [(-7.4, -40), (7.4, -40), (7.4, TOP - 3.4), (5.6, TOP - 2.2), (-5.6, TOP - 2.2), (-7.4, TOP - 3.4)])[..., None], REAR - 1.2 - z, 0.0)
    body = cut(body, plate, 0.2)
    body = cut(body, box(x, y, z, HALF - 1.1, 20, TOP - 10.2, TOP - 4.6, -68, -48.5, 0.5), 0.2)
    return g, body


def backplate(step=0.18):
    g = Grid((-9, -31, 7), (9, -5, 14), step)
    x, y, z = g.x, g.y, g.z
    face = polygon(x[..., 0], y[..., 0], [(-7.1, SPLIT + 0.2), (7.1, SPLIT + 0.2), (7.1, TOP - 3.6), (5.4, TOP - 2.5), (-5.4, TOP - 2.5), (-7.1, TOP - 3.6)])[..., None]
    d = rounded(face, np.abs(z - 10) - (REAR - 0.25 - 10), 0.35)
    # Окошко ударника и две прорези снизу, как на настоящей крышке.
    d = cut(d, box(x, y, z, -2.1, 2.1, -20.4, -14.2, REAR - 1.0, 20, 0.3), 0.15)
    d = join(d, box(x, y, z, -1.5, 1.5, -19.6, -15.0, 9, REAR - 0.6, 0.2))
    for s in (-1, 1):
        d = cut(d, box(x, y, z, s * 4.6 - 0.8, s * 4.6 + 0.8, -26.6, -23.4, REAR - 0.9, 20, 0.2), 0.15)
    return g, d


def extractor(step=0.18):
    g = Grid((10, -18, -70), (14, -7.5, -47), step)
    x, y, z = g.x, g.y, g.z
    d = box(x, y, z, 8, HALF + 0.1, TOP - 9.6, TOP - 5.2, -67.4, -50.6, 0.5)
    d = cut(d, box(x, y, z, 12.1, 20, -30, 0, -64.6, -63.8, 0.1), 0.1)
    return g, d


# Контур рукоятки с хвостом под перепонку большого пальца (z, y).
GRIP = [(-60, -30, 0), (12, -30, 0), (17, -31), (27, -33.2), (26.6, -35.6), (15, -39), (4.5, -44.5), (0.4, -51), (0.6, -57.5),
        (4.2, -67.5), (12.8, -84), (22.4, -102.5), (29.6, -118.5), (32, -128), (32.6, -131.5, 0), (-24.4, BUTT, 0), (-26.2, -130.5),
        (-35.5, -107.5), (-52, -68.7), (-54.5, -62), (-58, -53), (-62, -46)]


WELL = -62  # докуда вверх идёт шахта магазина


def frame(step=0.3, half=False):
    g = Grid((-0.6 if half else -17, -142, NOSE - 1), (17, -26.5, 35), step)
    x, y, z = g.x, g.y, g.z
    ax = np.abs(x)
    # Верх: длинный брус под затвором; хвост сужается к концу.
    upper = polygon(z[0], y[0], [(NOSE + 2.5, SPLIT - 0.4), (13, SPLIT - 0.4), (13, -40), (-62, -44), (-100, -43), (NOSE + 14, -41.8), (NOSE + 7, -40.6), (NOSE + 2.5, -36)])[None]
    width = 13.1 + 0.6 * np.clip((z + 100) / 60, 0, 1)
    body = rounded(upper, ax - width, 2.2)
    grip = polygon(z[0], y[0], spline(GRIP))[None]
    tail = np.clip((z - 8) / 19, 0, 1) * np.clip((y + 47) / 10, 0, 1)
    swell = 14.8 - 5.2 * tail**1.4 - 1.3 * np.clip((-50 - y) / 12, 0, 1) * np.clip((y + 76) / 12, 0, 1)
    body = join(body, rounded(grip, ax - swell, 8.5 - 4.5 * np.clip((y + 42) / 8, 0, 1)), 2.5)
    # Скоба: внешний контур минус отверстие.
    outer = polygon(z[0], y[0], spline([(-118, -42, 0), (-113, -43.4), (-109.4, -46.5), (-107.4, -52), (-107.8, -69.6), (-106.6, -71.2), (-70, -72.2), (-62, -71.4), (-54, -68.5), (-50, -64, 0), (-54, -42, 0)]))[None]
    hole = polygon(z[0], y[0], spline([(-92, -44.6), (-77, -44.6), (-66, -46.2), (-59.6, -51.5), (-57.6, -58), (-60.5, -64.2), (-66.5, -67.2), (-90, -66.8), (-97.6, -64), (-101.6, -57.5), (-100.4, -49), (-97, -45.6)]))[None]
    guard = rounded(outer, ax - 6.6 - 0.05 * np.maximum(0, -y - 50), 1.9)
    body = join(body, guard, 3.0)
    body = cut(body, hole + 0.0 * ax, 1.6)
    # Насечка на передней грани скобы.
    for i in range(6):
        body = cut(body, np.maximum(np.maximum(np.abs(y + 53 + i * 2.6) - 0.45, z + 106.9), -(z + 109.5)), 0.3)
    # Планка под фонарь: паз вдоль боков и поперечный вырез снизу.
    body = cut(body, np.maximum(np.maximum(np.abs(y + 35.6) - 1.0, 11.4 - ax), np.abs(z - NOSE - 24) - 21), 0.6)
    body = cut(body, np.maximum(np.maximum(-y - 60, y + 40.4), np.abs(z - NOSE - 25.5) - 2.6), 0.5)
    # Желоб возвратной пружины и проём ствола сверху.
    body = cut(body, box(x, y, z, -8.6, 8.6, -39, 0, NOSE + 6, -52, 1.5), 0.4)
    body = cut(body, box(x, y, z, -9.5, 9.5, -36, 0, -60, 4, 1.0), 0.4)
    # Углубления под большие пальцы и линия накладки на спинке рукоятки.
    body = cut(body, capsule(ax, y, z, (24.6, -52, -30), (24.2, -50, -8), 11.2), 3.0)
    seam = np.abs(grip + 11.0 - 2.5 * np.clip((-y - 60) / 60, 0, 1)) - 0.28
    seam = np.maximum(np.maximum(seam, 10 - ax), np.maximum(y + 46, z * 0 - (z - (-60 - y) * 0.42)))
    body = cut(body, seam, 0.3)
    # Шахта магазина.
    lean = (z + 5) + (y + 128) * 0.405
    body = cut(body, box(x, y, lean, -11.4, 11.4, -150, WELL, -18, 19, 2.0), 0.6)
    return g, body


def magazine(step=0.3):
    g = Grid((-15, -142, -64), (15, -30, 36), step)
    x, y, z = g.x, g.y, g.z
    lean = (z + 5) + (y + 128) * 0.405
    d = box(x, y, lean, -10.8, 10.8, -136, -34, -17.4, 18.4, 1.6)
    # Горловина и окошки на спинке, по которым считают патроны.
    d = cut(d, box(x, y, lean, -9.4, 9.4, -58, 0, -15.8, 16.8, 1.0), 0.2)
    for i in range(6):
        d = cut(d, cylinder(np.abs(x) - 4.6, y + 64 + 10.5 * i, lean, 1.7, 14, 25), 0.2)
    plate = polygon(z[0], y[0], [(-28.5, -134.8), (33.5, -132.6), (34.6, -137.2), (33, -138.9), (-27.6, -138.9), (-30.2, -137)])[None]
    return g, join(d, rounded(plate, np.abs(x) - 13.6, 1.2))


def follower(step=0.3):
    """Подаватель: виден сверху в пустом магазине."""
    g = Grid((-11, -58, -62), (11, -30, -14), step)
    x, y, z = g.x, g.y, g.z
    lean = (z + 5) + (y + 128) * 0.405
    return g, box(x, y, lean, -9.0, 9.0, -52, -37 + 0.18 * np.abs(x) * -1, -15.2, 16.0, 1.6)


# Два верхних патрона полного магазина: (x, y) оси, донце смотрит назад.
ROUNDS = ((0.0, -35.2), (4.2, -43.0))
ROUND_BACK, ROUND_MOUTH = -27.6, -46.8


def rounds(step=0.2):
    g = Grid((-7, -50, -50), (11, -28, -25), step)
    x, y, z = g.x, g.y, g.z
    d = None
    for cx, cy in ROUNDS:
        one = cylinder(x - cx, y - cy, z, 4.9, ROUND_MOUTH, ROUND_BACK, 0.3)
        one = cut(one, np.maximum(np.maximum(z - (ROUND_BACK - 1.2), (ROUND_BACK - 2.4) - z), 4.2 - np.hypot(x - cx, y - cy)), 0.2)
        d = one if d is None else np.minimum(d, one)
    return g, d


def bullets(step=0.2):
    g = Grid((-7, -50, -60), (11, -28, -44), step)
    x, y, z = g.x, g.y, g.z
    d = None
    for cx, cy in ROUNDS:
        along = np.clip((ROUND_MOUTH - z) / 10.6, -0.2, 1)
        one = np.maximum(np.hypot(x - cx, y - cy) - 4.5 * np.sqrt(np.maximum(1 - np.maximum(along, 0) ** 2.2, 0.02)), np.maximum(z - (ROUND_MOUTH + 1), (ROUND_MOUTH - 10.6) - z))
        d = one if d is None else np.minimum(d, one)
    return g, d


def trigger(step=0.16):
    """Крючок в точке покоя, от оси вниз; передняя грань вогнутая."""
    g = Grid((-5, PIN[0] - 28, PIN[1] - 6), (5, PIN[0] + 5, PIN[1] + 14), step)
    x, y, z = g.x, g.y - PIN[0], g.z - PIN[1]
    shape = polygon(z[0], y[0], spline([(-3.6, 2.5), (0, 4), (3.8, 2), (6.4, -3), (8.2, -10), (8.4, -16), (6.8, -21.5), (3.6, -25.4), (1.0, -25.6), (1.6, -22.5), (4.0, -17), (4.4, -11.5), (2.6, -6), (-1.6, -2.4)]))[None]
    d = rounded(shape, np.abs(x) - 4.0, 1.1)
    d = cut(d, np.maximum(np.maximum(np.abs(x) - 1.75, y + 5.5), z - 6.2), 0.2)
    return g, d


def trigger_safety(step=0.14):
    g = Grid((-2, PIN[0] - 26, PIN[1] - 4), (2, PIN[0] - 3, PIN[1] + 12), step)
    x, y, z = g.x, g.y - PIN[0], g.z - PIN[1]
    shape = polygon(z[0], y[0], spline([(1.5, -5), (6.5, -5), (7.4, -12), (6.4, -20), (3.2, -22.6), (1.2, -22.4), (3.0, -17), (3.3, -11.5)]))[None]
    return g, rounded(shape, np.abs(x) - 1.45, 0.5)


def slide_stop(step=0.18):
    """Рычаг задержки затвора слева; справа такой же (зеркально)."""
    g = Grid((12, -40, -54), (18, -27, -26), step)
    x, y, z = g.x, g.y, g.z
    shape = polygon(z[0], y[0], spline([(-52, -31.5), (-50, -29.6), (-41, -29.4), (-39.2, -31), (-39.4, -35), (-41.5, -36.4), (-50, -36.2), (-52, -34.5)]))[None]
    d = rounded(shape, np.abs(x - 13.6) - 2.6, 0.7)
    for i in range(4):
        d = cut(d, np.maximum(np.abs(y + 31 + i * 1.35) - 0.3, 15.6 - x), 0.2)
    return g, d


def controls(step=0.2):
    """Рычажок разборки, ось спуска, кнопка магазина."""
    g = Grid((-17, -72, -94), (17, -28, -40), step)
    x, y, z = g.x, g.y, g.z
    d = box(np.abs(x), y, z, 9, 14.3, -38.4, -32.6, -88.4, -85.6, 0.5)
    d = join(d, cylinder(y - PIN[0], z - PIN[1], x, 1.6, -13.9, 13.9, 0.3))
    d = join(d, box(x, y, z, -15.4, 0, -67, -58.4, -50.5, -42.4, 1.0))
    return g, d


def barrel(step=0.2):
    g = Grid((-9, -26, FRONT - 3), (9, -3.5, -58), step)
    x, y, z = g.x, g.y, g.z
    d = cylinder(x, y - BORE, z, 6.75, FRONT - 0.8, -62, 0.7)
    # Казённая часть: прямоугольный прилив, он и закрывает окно выброса.
    d = join(d, box(x, y, z, -7.2, 7.2, BORE - 9, TOP - 0.6, -96, -62, 1.4), 0.4)
    d = cut(d, cylinder(x, y - BORE, z, 4.51, FRONT - 9, -40), 0.3)
    return g, d


def guide_rod(step=0.25):
    g = Grid((-6, -36, FRONT - 1), (6, -23, -88), step)
    x, y, z = g.x, g.y - (SPLIT - 1.5), g.z
    # Пружина плоского сечения вокруг стержня.
    turn = np.arctan2(y, x) / (2 * np.pi)
    coil = np.maximum(np.abs(np.sqrt(x * x + y * y) - 4.1) - 0.55, np.abs((z / 4.2 - turn) % 1 - 0.5) * 4.2 - 1.05)
    return g, join(np.maximum(coil, FRONT + 4 - z), cylinder(x, y, z, 2.6, FRONT + 1.5, -90, 0.4))


PARTS = {
    'Slide': (slide, 'steel', 15000), 'Backplate': (backplate, 'polymer', 1600), 'Extractor': (extractor, 'steel', 1200),
    'Frame': (frame, 'polymer', 22000), 'Magazine': (magazine, 'polymer', 6000),
    'Follower': (follower, 'orange', 600), 'Rounds': (rounds, 'brass', 1800), 'Bullets': (bullets, 'copper', 1400),
    'Trigger': (trigger, 'polymer', 3500),
    'TriggerSafety': (trigger_safety, 'polymer', 1200), 'SlideStop': (slide_stop, 'steel', 2500), 'Controls': (controls, 'steel', 3000),
    'Barrel': (barrel, 'barrel', 3500), 'GuideRod': (guide_rod, 'steel', 1500),
}


SOLIDS = ('Slide', 'Frame', 'Barrel', 'Magazine', 'SlideStop', 'Controls', 'Backplate')  # затеняют друг друга
ON_SLIDE = ('Slide', 'Backplate', 'Extractor')
JOINTS = {'TriggerGroup': (PIN, ('Trigger', 'TriggerSafety'))}
DARK = {}
TWINS = ('SlideStop',)  # такой же рычаг с другой стороны


def sights():
    """Прицел строим точно по числам: по нему целятся. Ширины — из описания пистолета и gear.js.

    Деталь: имя, контур (x, y), z от и до или одно число для плоской метки, краска."""
    n, depth, w = 3.81 / 2, 3.2, 4.06 / 2
    ahead = (max(-RADIUS - 6.5, FRONT + 0.6), -RADIUS)
    face = -RADIUS + 0.02
    circle = lambda cy, r, count: [(r * np.cos(t), cy + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, count, endpoint=False)]
    blade = lambda w: [(-w, TOP - 0.3), (w, TOP - 0.3), (w, 0), (-w, 0)]
    a, b = n + 0.6, n + 1.45  # белая рамка вокруг прорези
    m, low = 3.7 / 2, -3.4
    return [
        ('RearSight', [(-8.8, TOP - 0.4), (8.8, TOP - 0.4), (8.4, TOP + 1.2), (7.4, -0.5), (6.9, 0), (n, 0), (n, -depth), (-n, -depth), (-n, 0), (-6.9, 0), (-7.4, -0.5), (-8.4, TOP + 1.2)], (-6.4, 0.0), 'sight'),
        ('FrontSight', blade(w), ahead, 'sight'),
        ('RearOutline', [(-b, -0.35), (-b, -depth - b + n), (b, -depth - b + n), (b, -0.35), (a, -0.35), (a, -depth - 0.6), (-a, -depth - 0.6), (-a, -0.35)], 0.02, 'white'),
        ('FrontDot', circle(-2.0, 1.15, 40), face, 'white'),
        # Спортивный прицел: целик глухой чёрный, мушка тонкая, в ней световод. Игра показывает один из двух.
        ('FiberRear', [(-8.8, TOP - 0.4), (8.8, TOP - 0.4), (8.6, -0.4), (8.2, 0), (m, 0), (m, low), (-m, low), (-m, 0), (-8.2, 0), (-8.6, -0.4)], (-6.4, 0.0), 'sight'),
        ('FiberFront', blade(1.4), ahead, 'sight'),
        ('FiberDot', circle(-1.35, 0.75, 32), face, 'fiber'),
    ]


# Хват (assets/grip.py): куда ложатся пальцы.
SHIFT = np.array((0.0, 0.0, 0.0))
HELD = ('Frame', 'Slide', 'Magazine', 'Controls', 'SlideStop')
SOLID_WELL = -118               # для касаний рукоятка сплошная
PADS = {'middle': -82.5, 'ring': -100.5, 'pinky': -117.0}
SUPPORT = {'index': -82.5, 'middle': -99.5, 'ring': -116.5, 'pinky': -132.0}
FACE = (-17.0, 3.9 - 7.2)       # подушечка на крючке: y и z от его оси
EJECT = ((-21.5, -62, -47), (-28, -50, -20))      # большой палец на кнопке магазина: кончик и сустав
DROP = ((-22.0, -29.5, -45), (-27, -30, -16))     # и на задержке затвора
TAIL = ((4.5, 15, 26.6, 28.5), (-44.5, -39.4, -36.2, -34.5))  # низ хвоста рамки: z и y
MAGAZINE = dict(lean=0.405, offset=5 + 128 * 0.405, body=(-10.8, 10.8, -136, -34, -17.4, 18.4), plate=(-13.0, 13.0, -139, -133, -21.5, 20.5), butt=(0.0, -139.0, 0.0))


def front_strap(y):
    """Передняя сторона рукоятки на высоте y."""
    return -52 + (-68.7 - y) * 0.414
