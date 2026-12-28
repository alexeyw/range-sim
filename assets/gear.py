"""Обвес: сетки из полей расстояний. Миллиметры, оси как у пистолета: y от штатной линии
прицеливания, z от места крепления (окно коллиматора, середина фонаря, дульный срез)."""
import numpy as np
from sdf import Grid, box, cut, cylinder, join, polygon, rounded, spline

LOW, HIGH = 0.8, 16.8  # окно коллиматора по высоте


def window(x, y, grow=0.0):
    """Окно 22 × 16 мм: низ прямой, верхние углы скруглены сильнее."""
    return polygon(x, y, spline([(-11, LOW + 2.5), (-9, LOW, 0), (9, LOW, 0), (11, LOW + 2.5), (11, HIGH - 6.5), (9.2, HIGH - 1.6), (5, HIGH), (-5, HIGH), (-9.2, HIGH - 1.6), (-11, HIGH - 6.5)])) - grow


def dot_body(step=0.2):
    """Открытый коллиматор: рамка с «ушами» спереди, за ней низкая площадка с кнопками."""
    g = Grid((-17, -9, -10), (17, 22, 39), step)
    x, y, z = g.x, g.y, g.z
    face = polygon(x[..., 0], y[..., 0], spline([(-13.4, -5), (13.4, -5), (14, 2), (14, 13.5), (13.2, 17.4), (10.6, 19.4), (7.6, 19.0), (3.5, 18.5), (-3.5, 18.5), (-7.6, 19.0), (-10.6, 19.4), (-13.2, 17.4), (-14, 13.5), (-14, 2)]))[..., None]
    # Рамка сужается вверх: сзади у неё скос.
    frame = rounded(face, np.abs(z + 1.5) - 6.3, 0.9)
    frame = np.maximum(frame, z - (4.8 - 0.16 * np.maximum(y - 4, 0)))
    deck = box(x, y, z, -13.3, 13.3, -7.2, -0.9, -7.8, 37, 1.3)
    deck = np.maximum(deck, y - (-0.9 - 0.05 * np.maximum(z - 8, 0)))
    d = join(frame, deck, 1.6)
    hole = window(x[..., 0], y[..., 0])[..., None]
    d = cut(d, hole + 0.0 * z, 0.35)
    d = cut(d, np.maximum(window(x[..., 0], y[..., 0], 0.9)[..., None], np.abs(z) - 0.8), 0.1)  # паз под стекло
    # Кнопки по бокам, винты на площадке, гнездо светодиода.
    d = join(d, cylinder(y + 3.6, z - 15, x, 3.6, -15.0, 15.0, 0.7), 0.2)
    for s in (-1, 1):
        d = cut(d, cylinder(x - s * 9.4, z - 27, y, 2.4, -2.6, 9, 0.2), 0.2)
        d = cut(d, box(x, y, z, s * 9.4 - 2.0, s * 9.4 + 2.0, -3.2, 9, 26.6, 27.4), 0.1)
    d = cut(d, box(x, y, z, -3.2, 3.2, -2.6, 9, 20, 31, 0.8), 0.2)
    return g, d


def dot_plate(step=0.25):
    """Переходная пластина, утопленная в затвор."""
    g = Grid((-14, -10, -10), (14, -5, 39), step)
    return g, box(g.x, g.y, g.z, -12.6, 12.6, -9.2, -6.2, -8.4, 37.6, 0.5)


def light_body(step=0.25):
    """Фонарь под ствол: корпус с батареями, головка, лапки выключателя."""
    g = Grid((-22, -76, -46), (22, -32, 46), step)
    x, y, z = g.x, g.y, g.z
    d = box(x, y, z, -16, 16, -71, -43.2, -15, 31, 3.2)
    head = cylinder(x, y + 57.5, z, 14.6, -43, -10, 1.0)
    head = np.maximum(head, np.hypot(x, y + 57.5) - (16.8 - 0.14 * np.maximum(z + 40, 0)))
    d = join(d, head, 2.5)
    for i in range(4):  # рёбра охлаждения
        d = cut(d, np.maximum(np.abs(z + 33 - 4.2 * i) - 0.8, 13.4 - np.hypot(x, y + 57.5)), 0.3)
    d = cut(d, cylinder(x, y + 57.5, z, 12.6, -50, -41.2), 0.3)
    # Губки держат рамку за паз планки.
    jaw = box(np.abs(x), y, z, 12.9, 16.2, -45, -33.2, -13, 15, 0.8)
    d = join(d, jaw, 0.6)
    d = join(d, box(np.abs(x), y, z, 11.2, 14, -36.4, -34.9, -12, 14, 0.3), 0.2)
    d = join(d, cylinder(y + 40, z - 1, x, 5.4, -20.5, -15.5, 0.8), 0.2)  # винт зажима
    d = cut(d, box(x, y, z, -21, -19.2, -46, -34, 0.3, 1.7), 0.1)
    # Лапки выключателя по обе стороны скобы.
    d = join(d, box(np.abs(x), y, z, 5.5, 17, -64, -51, 32, 38.5, 2.2), 0.8)
    d = join(d, box(x, y, z, -8, 8, -62, -53, 29, 35, 1.2), 0.8)
    return g, d


def light_glass(step=0.25):
    g = Grid((-14, -72, -43), (14, -43, -39.5), step)
    return g, cylinder(g.x, g.y + 57.5, g.z, 12.5, -42.2, -40.6, 0.3)


def compensator(step=0.22):
    """Продолжает затвор: те же грани, сверху два окна для газов."""
    g = Grid((-14, -30, -36), (14, -2.5, 1), step)
    x, y, z = g.x, g.y, g.z
    h, top = 12.75, -4.8
    section = polygon(x[..., 0], y[..., 0], [(-h, -28.4), (h, -28.4), (h, top - 2.6), (h - 3.4, top), (-h + 3.4, top), (-h, top - 2.6)])[..., None]
    d = rounded(section, np.abs(z + 17.4) - 16.6, 0.6)
    slope = np.maximum(0, 6 - (z + 34))
    d = np.maximum(d, np.abs(x) - (h - 0.05 * slope**2))
    d = np.maximum(d, y - (top - 0.06 * slope**2))
    d = cut(d, cylinder(x, y + 16, z, 5.6, -50, 9), 0.3)
    for a, b in ((-12.4, -5.2), (-24.4, -17.2)):
        d = cut(d, box(x, y, z, -7.0, 7.0, -14, 9, a, b, 1.4), 0.4)
        d = join(d, box(x, y, z, -0.9, 0.9, -11, top, a - 1, b + 1), 0.3)
    for i in range(3):  # насечка по бокам
        d = cut(d, np.maximum(np.abs(z + 28.4 - 0.0 * i + 2.3 * (i - 1)) - 0.45, h - 0.6 - np.abs(x)), 0.2)
    d = cut(d, cylinder(y + 23.5, z + 8, x, 1.5, -20, 20), 0.2)  # стопорный винт
    return g, d


PARTS = {
    'Dot': {'DotBody': (dot_body, 'steel', 14000), 'DotPlate': (dot_plate, 'steel', 600)},
    'Light': {'LightBody': (light_body, 'polymer', 14000), 'LightGlass': (light_glass, 'glass', 800)},
    'Compensator': {'CompBody': (compensator, 'steel', 9000)},
}
