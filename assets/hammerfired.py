"""Курковый пистолет: сетки деталей из полей расстояний.

Боковой контур снят с фотографии, которая перешла в общественное достояние.
Точки контура записаны в точках снимка, side() переводит их в миллиметры: длина 217 мм от среза
ствола до хвоста рамки даёт масштаб, и по нему ствол получается ровно 125 мм. Ширины — по таблице
из src/config/hammerfired.js: щёчки 35 мм, по рычагам 38 мм, затвор 28 мм [допущение].
Координаты в мм от верха прорези целика; ствол смотрит в −z.
"""
import numpy as np
from sdf import Grid, box, capsule, cut, cylinder, join, polygon, rounded, spline

K = 217 / 1122


def side(*points):
    return [((p[0] - 966) * K, -(p[1] - 86) * K, *p[2:]) for p in points]


def at(px, py):
    """Точка снимка → (y, z)."""
    (z, y), = side((px, py))
    return y, z


MUZZLE, FRONT = -179.8, -172.0   # срез ствола и передний торец затвора
SPLIT, TOP = -28.4, -4.4         # стык с рамкой, верх затвора у целика
HALF = 14.0                      # половина ширины затвора
BORE = -12.0                     # ось ствола
BLOCK, BREECH = -153.0, -56.5    # между ними затвор сверху открыт
RADIUS = 155.0                   # прицельная линия
PIN = at(683, 310)               # ось спускового крючка
HAMMER = at(1012, 222)           # ось курка
LEAN, HEEL = 0.27, -134.0        # наклон магазина и высота, где его ось проходит через z = 0
WELL = -58                       # докуда вверх идёт шахта магазина


def lean(y, z):
    return z + (y - HEEL) * LEAN


def slide(step=0.22):
    g = Grid((-15, -31, FRONT - 2), (15, -2, 24), step)
    x, y, z = g.x, g.y, g.z
    u, v = x[..., 0], y[..., 0]
    whole = polygon(u, v, spline([(-HALF, SPLIT, 0), (HALF, SPLIT, 0), (HALF, -15.5), (12.9, -11.2), (9.4, -6.2), (7.2, TOP, 0), (-7.2, TOP, 0), (-9.4, -6.2), (-12.9, -11.2), (-HALF, -15.5)]))[..., None]
    body = rounded(whole, np.abs(z - (FRONT + 24) / 2) - (24 - FRONT) / 2, 0.45)
    # Середина открыта сверху: остаются две боковины, между ними лежит ствол.
    rails = polygon(u, v, [(-HALF, SPLIT - 5), (HALF, SPLIT - 5), (HALF, -14.6), (10.2, -9.6), (-10.2, -9.6), (-HALF, -14.6)])[..., None]
    middle = np.abs(z - (BLOCK + BREECH) / 2) - (BREECH - BLOCK) / 2
    body = cut(body, np.maximum(-rails, middle), 1.2)
    body = cut(body, box(x, y, z, -8.3, 8.3, -40, 5, BLOCK, BREECH, 0.8), 0.4)
    body = cut(body, cylinder(x, y - BORE, z, 7.6, FRONT - 5, BLOCK + 3), 0.3)
    # Нос сужается и скруглён.
    slope = np.maximum(0, 5 - (z - FRONT))
    body = np.maximum(body, np.hypot(x, np.maximum(y - BORE, 0) * 1.5) - (HALF - 0.05 * slope**2))
    # Зад скошен, в середине паз под курок.
    body = np.maximum(body, (z - 8.5) * 0.880 + (y + 6.6) * 0.474)
    body = cut(body, box(x, y, z, -4.3, 4.3, -40, -8.8, 6.5, 40, 0.8), 0.3)
    # Насечка: шестнадцать косых бороздок.
    for i in range(16):
        mid = -53.0 + 2.55 * i - 0.12 * (y - SPLIT)
        body = cut(body, np.maximum(np.maximum(np.abs(z - mid) - 0.55, HALF - 0.6 - np.abs(x)), y + 16.5), 0.25)
    # Выбрасыватель справа.
    body = cut(body, box(x, y, z, HALF - 0.5, 20, -20.4, -15.4, -56, -24, 0.4), 0.2)
    body = join(body, box(x, y, z, 11, HALF + 0.1, -19.6, -16.2, -56, -26, 0.5), 0.1)
    return g, body


def barrel(step=0.2):
    g = Grid((-9, -30, MUZZLE - 1), (9, -2.5, BREECH + 1), step)
    x, y, z = g.x, g.y, g.z
    d = cylinder(x, y - BORE, z, 7.3, MUZZLE, BREECH - 0.4, 0.8)
    d = join(d, cylinder(x, y - BORE, z, 7.9, -80, BREECH - 0.4, 0.5), 2.0)
    d = join(d, box(x, y, z, -5.5, 5.5, -27, BORE, -112, BREECH - 2, 1.0), 0.5)  # прилив запирания
    d = cut(d, cylinder(x, y - BORE, z, 4.51, MUZZLE - 9, 0), 0.4)
    # Скос патронника: по нему патрон въезжает в ствол.
    return g, cut(d, cylinder(x, y - BORE - 0.12 * (z - BREECH), z, 5.1, BREECH - 19, 0), 0.3)


def guide_rod(step=0.25):
    y0, _ = at(0, 260)
    g = Grid((-8, y0 - 8, FRONT - 1), (8, y0 + 8, -100), step)
    x, y, z = g.x, g.y - y0, g.z
    d = cylinder(x, y, z, 5.4, FRONT + 0.6, FRONT + 9, 0.7)
    return g, join(d, cylinder(x, y, z, 4.0, FRONT + 5, -102, 0.3))


UPPER = side((78, 232), (1078, 236), (1090, 262), (1120, 285), (1153, 291), (1159, 303), (1147, 317), (1110, 314), (1082, 324), (1060, 346), (1030, 372), (800, 352), (505, 338), (470, 323), (420, 309), (162, 305), (160, 290), (78, 290))
HANDLE = side((790, 325, 0), (1040, 325, 0), (1056, 352), (1050, 372), (1053, 402), (1070, 460), (1100, 540), (1130, 620), (1149, 690), (1155, 740), (1148, 782, 0), (860, 782, 0), (859, 700), (851, 630), (836, 560), (815, 505), (796, 484), (770, 470, 0))
OUTER = side((480, 318, 0), (502, 352), (514, 388), (515, 440), (516, 466), (560, 483), (620, 494), (680, 499), (740, 495), (800, 492), (850, 480, 0), (850, 318, 0))
HOLE = side((531, 400), (545, 362), (582, 342), (650, 334), (735, 336), (768, 352), (786, 388), (791, 424), (784, 458), (762, 479), (715, 488), (665, 488), (600, 478), (552, 460), (533, 440))
PANEL = side((830, 320), (858, 311), (900, 311), (952, 328), (1018, 382), (1024, 424), (1060, 520), (1100, 620), (1117, 700), (1119, 744), (1085, 749), (936, 746), (905, 650), (880, 560), (876, 505), (884, 470), (882, 440), (862, 415))


def frame(step=0.3):
    g = Grid((-17, -140, FRONT - 1), (17, -26, 40), step)
    x, y, z = g.x, g.y, g.z
    ax = np.abs(x)
    width = np.where(z < -155.6, 10.5, 13.8) - 3.2 * np.clip((z - 20) / 17, 0, 1) ** 1.5
    body = rounded(polygon(z[0], y[0], spline(UPPER, 1))[None], ax - width, 3.0)
    handle = polygon(z[0], y[0], spline(HANDLE))[None]
    body = join(body, rounded(handle, ax - 13.4, 5.5), 2.0)
    guard = rounded(polygon(z[0], y[0], spline(OUTER))[None], ax - 6.4 - 5.0 * np.clip((y + 52) / 8, 0, 1), 1.7)
    body = join(body, guard, 2.5)
    body = cut(body, polygon(z[0], y[0], spline(HOLE))[None] + 0.0 * ax, 1.4)
    # Насечка на передней грани скобы и продольные бороздки на передней и задней сторонах рукоятки.
    for i in range(14):
        body = cut(body, np.maximum(np.abs(y + 57.6 + i * 1.15) - 0.3, z + 86.4), 0.2)
    for i in (-2, -1, 0, 1, 2):
        body = cut(body, np.maximum(np.maximum(np.abs(x - 2.4 * i) - 0.35, -handle - 0.5 - 0.02 * x * x), y + 82), 0.2)
    # Канал под ствол и пружину, проём под магазин.
    body = cut(body, box(x, y, z, -8.6, 8.6, -41, 0, -158, -57, 3.0), 0.4)
    body = cut(body, cylinder(x, y - at(0, 260)[0], z, 5.8, FRONT - 9, -100), 0.3)
    body = cut(body, box(x, y, z, -9.8, 9.8, -36, 0, -60, 6, 1.0), 0.4)
    body = cut(body, box(x, y, z, -4.3, 4.3, -48, 0, 2, 30, 1.0), 0.4)  # курок
    body = cut(body, box(x, y, lean(y, z), -11.4, 11.4, -150, WELL, -12.6, 22.1, 2.0), 0.6)
    body = join(body, box(x, y, z, -9, 9, -50, -29.4, 0.6, 4.2, 0.3))  # перегородка перед курком
    # Плоские ложа под щёчками.
    return g, np.maximum(body, np.where(polygon(z[0], y[0], spline(PANEL))[None] < 0.4, ax - 12.9, -9.0))


def grips(step=0.25):
    g = Grid((-19, -130, -30), (19, -41, 32), step)
    x, y, z = g.x, g.y, g.z
    ax = np.abs(x)
    face = polygon(z[0], y[0], spline(PANEL))[None]
    half = 17.4 - 0.0008 * np.maximum(y + 88, 0) ** 2  # кверху щёчка чуть тоньше
    d = rounded(face, ax - half, 3.0)
    # Выемка под большой палец сверху сзади и под кнопку магазина.
    d = cut(d, capsule(ax, y, z, (24.2, *at(1010, 330)), (23.4, *at(1050, 420)), 8.0), 1.5)
    # Мелкая клетка: две косые насечки крест-накрест, кроме каймы по краю и гладкого кружка.
    my, mz = at(958, 486)
    disc = np.hypot(y - my, z - mz)
    field = np.maximum(face + 2.2, 11.3 - disc)
    for s in (-1, 1):
        wave = np.abs((lean(y, z) * 0.80 + s * y * 0.60) / 2.3 % 1 - 0.5) * 2.3
        d = cut(d, np.maximum(np.maximum(wave - 0.34, half - 0.45 - ax), field), 0.25)
    d = cut(d, np.maximum(np.abs(disc - 10.4) - 0.35, half - 0.5 - ax), 0.2)
    return g, np.maximum(d, 12.7 - ax)


def screws(step=0.2):
    g = Grid((-19, -122, -16), (19, -40, 12), step)
    x, y, z = g.x, g.y, g.z
    d = None
    for px, py, turn in ((908, 320, 0.4), (1002, 690, 0.9)):
        cy, cz = at(px, py)
        one = cylinder(y - cy, z - cz, np.abs(x), 4.2, 12, 17.7, 0.5)
        one = cut(one, np.maximum(np.abs((y - cy) * np.sin(turn) + (z - cz) * np.cos(turn)) - 0.45, 16.9 - np.abs(x)), 0.1)
        d = one if d is None else np.minimum(d, one)
    return g, d


def magazine(step=0.3):
    g = Grid((-15, -144, -52), (15, -28, 30), step)
    x, y, z = g.x, g.y, g.z
    t = lean(y, z)
    d = box(x, y, t, -10.9, 10.9, -136, -30, -12.0, 21.5, 1.6)
    d = cut(d, box(x, y, t, -9.4, 9.4, -56, 0, -10.6, 20.1, 1.0), 0.2)
    for i in range(6):
        d = cut(d, cylinder(np.abs(x) - 4.6, y + 62 + 10.5 * i, t, 1.7, 16, 30), 0.2)
    plate = polygon(z[0], y[0], side((858, 784), (1084, 782), (1082, 797), (866, 817), (858, 811)))[None]
    return g, join(d, rounded(plate, np.abs(x) - 13.4, 1.0))


def follower(step=0.3):
    g = Grid((-11, -56, -46), (11, -26, 2), step)
    x, y, z = g.x, g.y, g.z
    return g, box(x, y, lean(y, z), -9.0, 9.0, -50, -33 - 0.18 * np.abs(x), -10.0, 19.4, 1.6)


# Два верхних патрона полного магазина: (x, y) оси, донце смотрит назад.
ROUNDS = ((0.0, -31.0), (4.2, -38.8))
ROUND_BACK, ROUND_MOUTH = -9.2, -28.4


def rounds(step=0.2):
    g = Grid((-7, -46, -32), (11, -24, -7), step)
    x, y, z = g.x, g.y, g.z
    d = None
    for cx, cy in ROUNDS:
        one = cylinder(x - cx, y - cy, z, 4.9, ROUND_MOUTH, ROUND_BACK, 0.3)
        one = cut(one, np.maximum(np.maximum(z - (ROUND_BACK - 1.2), (ROUND_BACK - 2.4) - z), 4.2 - np.hypot(x - cx, y - cy)), 0.2)
        d = one if d is None else np.minimum(d, one)
    return g, d


def bullets(step=0.2):
    g = Grid((-7, -46, -42), (11, -24, -26), step)
    x, y, z = g.x, g.y, g.z
    d = None
    for cx, cy in ROUNDS:
        along = np.clip((ROUND_MOUTH - z) / 10.6, -0.2, 1)
        one = np.maximum(np.hypot(x - cx, y - cy) - 4.5 * np.sqrt(np.maximum(1 - np.maximum(along, 0) ** 2.2, 0.02)), np.maximum(z - (ROUND_MOUTH + 1), (ROUND_MOUTH - 10.6) - z))
        d = one if d is None else np.minimum(d, one)
    return g, d


def trigger(step=0.16):
    """Крючок при спущенном курке, от оси вниз: длинный серп, конец далеко впереди."""
    g = Grid((-5, PIN[0] - 34, PIN[1] - 17), (5, PIN[0] + 5, PIN[1] + 11), step)
    x, y, z = g.x, g.y - PIN[0], g.z - PIN[1]
    shape = polygon(z[0], y[0], spline([(-2.4, 2.5), (1.5, 3.5), (6.8, 0), (6.6, -5), (3.6, -10), (3.0, -15), (0.6, -20.4), (-4.2, -26), (-10.6, -30.2), (-13.0, -29.6), (-8.6, -26), (-5.0, -21.6), (-2.9, -15), (-2.4, -8)]))[None]
    return g, rounded(shape, np.abs(x) - 4.1, 1.2)


def hammer(step=0.16):
    """Спущенный курок: спица с кольцом, видна над хвостом рамки."""
    g = Grid((-5, HAMMER[0] - 6, HAMMER[1] - 6), (5, HAMMER[0] + 21, HAMMER[1] + 16), step)
    x, y, z = g.x, g.y, g.z
    d = rounded(polygon(z[0], y[0], spline(side((996, 236), (994, 206), (1022, 172), (1036, 142), (1050, 128), (1070, 125), (1083, 138), (1081, 162), (1070, 186), (1052, 206), (1040, 236), (1015, 246))))[None], np.abs(x) - 3.7, 0.7)
    cy, cz = at(1064, 145)
    d = cut(d, cylinder(y - cy, z - cz, x, 2.4, -9, 9), 0.5)
    # Насечка под большой палец на задней верхней грани.
    for i in range(5):
        a = np.radians(5 + 17 * i)
        d = cut(d, cylinder(y - cy - 4.0 * np.sin(a), z - cz - 4.0 * np.cos(a), x, 0.35, -9, 9), 0.15)
    return g, d


def safety(step=0.18):
    """Рычаги предохранителя с обеих сторон, поднятые в положение «огонь»."""
    cy, cz = at(972, 160)
    g = Grid((-20, cy - 9, cz - 17), (20, cy + 8, cz + 8), step)
    x, y, z = g.x, g.y, g.z
    ax = np.abs(x)
    d = cylinder(y - cy, z - cz, ax, 5.6, 10, 15.6, 0.8)
    paddle = rounded(polygon(z[0], y[0], spline(side((1000, 150), (985, 134), (950, 134), (908, 150), (903, 160), (912, 169), (950, 173), (985, 184), (1000, 172))))[None], np.abs(ax - 16.6) - 2.3, 0.9)
    d = join(d, paddle, 0.8)
    for i in range(5):
        d = cut(d, np.maximum(np.abs(z - (cz - 11.8 + 1.5 * i)) - 0.28, 18.4 - ax), 0.15)
    return g, d


def fire_dots(step=0.12):
    """Красные метки «огонь» под рычагами."""
    cy, cz = at(952, 216)
    g = Grid((-15, cy - 2, cz - 2), (15, cy + 2, cz + 2), step)
    return g, cylinder(g.y - cy, g.z - cz, np.abs(g.x), 1.2, HALF - 1, HALF + 0.12, 0.05)


def slide_stop(step=0.18):
    """Рычаг задержки затвора, только слева."""
    g = Grid((-19, -42, -60), (-12, -26, -15), step)
    x, y, z = g.x, g.y, g.z
    d = rounded(polygon(z[0], y[0], spline(side((668, 270), (680, 252), (700, 246), (812, 250), (872, 250), (872, 264), (836, 284), (775, 288), (684, 288))))[None], np.abs(x + 13.9) - 1.7, 0.6)
    pad = rounded(polygon(z[0], y[0], side((808, 240), (870, 240), (872, 262), (812, 260)))[None], np.abs(x + 15.6) - 2.6, 0.7)
    d = join(d, pad, 0.6)
    for i in range(5):
        d = cut(d, np.maximum(np.abs(z - at(818 + 11 * i, 0)[1]) - 0.35, x + 17.6), 0.15)
    return g, d


def controls(step=0.2):
    """Рычаг разборки, ось спуска, кнопка магазина, антабка."""
    g = Grid((-19, -144, -90), (17, -27, 36), step)
    x, y, z = g.x, g.y, g.z
    d = rounded(polygon(z[0], y[0], spline(side((528, 268), (548, 244), (640, 242), (640, 258), (596, 266), (582, 296), (545, 314), (528, 304))))[None], np.abs(x + 13.6) - 2.0, 0.6)
    d = join(d, cylinder(y - PIN[0], z - PIN[1], x, 2.4, -14.6, 14.3, 0.4))
    by, bz = at(838, 456)
    d = join(d, cylinder(y - by, z - bz, x, 6.2, -14.4, 0, 0.8))
    d = join(d, cut(cylinder(y - by, z - bz, x, 4.0, -17.6, 0, 0.8), np.maximum(np.abs(np.hypot(y - by, z - bz) - 2.3) - 0.35, x + 17.0), 0.1))
    ly, lz = at(1114, 794)
    ring = np.hypot(np.hypot(y - ly, z - lz) - 3.7, x) - 1.5
    return g, join(d, ring)


PARTS = {
    'Slide': (slide, 'steel', 20000), 'Barrel': (barrel, 'steel', 4500), 'GuideRod': (guide_rod, 'steel', 900),
    'Frame': (frame, 'steel', 22000), 'Grips': (grips, 'polymer', 24000), 'Screws': (screws, 'barrel', 2400),
    'Magazine': (magazine, 'steel', 6000), 'Follower': (follower, 'polymer', 600),
    'Rounds': (rounds, 'brass', 1800), 'Bullets': (bullets, 'copper', 1400),
    'Trigger': (trigger, 'steel', 3500), 'Hammer': (hammer, 'steel', 4000), 'Safety': (safety, 'steel', 6000),
    'FireDots': (fire_dots, 'orange', 400), 'SlideStop': (slide_stop, 'steel', 2500), 'Controls': (controls, 'steel', 5000),
}
SOLIDS = ('Slide', 'Barrel', 'Frame', 'Grips', 'Magazine', 'SlideStop', 'Controls', 'Safety', 'Hammer')  # затеняют друг друга
ON_SLIDE = ('Slide', 'Safety', 'FireDots')
JOINTS = {'TriggerGroup': (PIN, ('Trigger',)), 'HammerGroup': (HAMMER, ('Hammer',))}
TWINS = ()
SLOT = (((-4.7, -50, -4), (4.7, -8.4, 30), 0.3),)  # паз курка: углы и сколько света доходит
DARK = {'Slide': SLOT, 'Frame': SLOT}


def sights():
    """Штатный прицел: мушка — часть затвора, целик в «ласточкином хвосте», на них три белые точки."""
    n, depth, w = 3.4 / 2, 2.6, 3.2 / 2
    rear = [(-9.5, TOP - 0.5), (9.5, TOP - 0.5), (9.2, -2.6), (7.6, 0), (n, 0), (n, -depth), (-n, -depth), (-n, 0), (-7.6, 0), (-9.2, -2.6)]
    dot = lambda cx, cy, r: [(cx + r * np.cos(t), cy + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 32, endpoint=False)]
    return [
        ('RearSight', rear, (-7.4, 0.0), 'sight'),
        ('FrontSight', [(-w, TOP - 1.2), (w, TOP - 1.2), (w, 0), (-w, 0)], (-RADIUS - 8.5, -RADIUS), 'sight'),
        ('FrontDot', dot(0, -1.75, 0.95), -RADIUS + 0.02, 'white'),
        ('RearDotLeft', dot(-4.3, -1.95, 0.95), 0.02, 'white'),
        ('RearDotRight', dot(4.3, -1.95, 0.95), 0.02, 'white'),
    ]


# Хват (assets/grip.py). От хвата из striker.py руки сдвинуты назад и чуть вниз: рукоятка здесь стоит дальше от мушки.
SHIFT = np.array((0.0, -2.0, 16.0))
HELD = ('Frame', 'Grips', 'Slide', 'Magazine', 'Controls', 'SlideStop', 'Safety')
SOLID_WELL = -118               # для касаний рукоятка сплошная
PADS = {'middle': -88.0, 'ring': -105.0, 'pinky': -120.5}
SUPPORT = {'index': -88.0, 'middle': -104.5, 'ring': -120.0, 'pinky': -133.0}
FACE = (-17.0, -3.0 - 7.2)      # подушечка на крючке: y и z от его оси
EJECT = ((-23.0, -70.5, -25.0), (-29.0, -57.0, 0.0))    # большой палец на кнопке магазина: кончик и сустав
DROP = ((-22.5, -31.0, -24.0), (-27.5, -32.0, 3.0))     # и на задержке затвора
TAIL = ((16.6, 18.2, 22.0, 28.0, 37.5), (-57.8, -50.5, -46.5, -44.6, -43.6))  # низ хвоста рамки: z и y
MAGAZINE = dict(lean=LEAN, offset=-LEAN * HEEL, body=(-10.9, 10.9, -136, -34, -12.0, 21.5), plate=(-13.4, 13.4, -141, -134.5, -20.5, 22.5), butt=(0.0, -139.5, 0.0))


def front_strap(y):
    """Передняя сторона рукоятки на высоте y."""
    return float(np.interp(-y, (81, 91.7, 105.2, 118.7, 134.6), (-29.2, -25.1, -22.2, -20.7, -20.5)))
