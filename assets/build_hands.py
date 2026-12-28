"""Собирает руки в хвате. blender -b --factory-startup --python assets/build_hands.py -- fullsize|hammerfired

Руки для пистолетов с ударником одни: рукоятка и скоба у всех трёх общие."""
import sys
from pathlib import Path

import bpy
import numpy as np
import openvdb
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import arm_mesh
import hammerfired
import striker
import grip
from common import export, from_blender, to_blender
from hands import game, mush, settle, skin, smooth, unit, weights
from sdf import Grid

# Куда уходят руки от запястий: локоть и плечо стрелка, мм от верха целика (глаз — на 600 мм сзади).
STANCE = {+1: ((0.33, -0.36, 0.87), (205, -300, 640)), -1: ((-0.36, -0.36, 0.86), (-215, -300, 620))}


def swing(a, b):
    """Кратчайший поворот направления a в b."""
    a, b = unit(a), unit(np.array(b, float))
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


class Flesh:
    """Сетка одной руки в покое и её доли костей."""

    def __init__(self, hand, mesh, finger):
        self.hand = hand
        v = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', v)
        self.points = game(v.reshape(-1, 3)) * hand.flip
        self.polygons = [tuple(p.vertices) if hand.flip[0] > 0 else tuple(p.vertices)[::-1] for p in mesh.polygons]
        self.average = neighbours(self.polygons, len(self.points))
        self.W = mush(weights(hand, self.points, finger), self.average, 10)
        along = (self.points - hand.wrist) @ unit(hand.elbow - hand.wrist)
        length = np.linalg.norm(hand.elbow - hand.wrist)
        self.fore = smooth(-16, 30, along) * (finger < 0)
        self.upper = smooth(length - 45, length + 45, along) * (finger < 0)
        self.arm = smooth(4, 80, along) * (finger < 0)
        self.finger = finger

    def pose(self, q):
        hand = self.hand
        R, t = hand.frames(q)
        toward, shoulder = STANCE[hand.side]
        down = unit(hand.elbow - hand.wrist)
        Rf = swing(R[0] @ down, toward) @ R[0]
        wrist = R[0] @ hand.wrist + t[0]
        tf = wrist - Rf @ hand.wrist
        elbow = Rf @ hand.elbow + tf
        up = game(np.array((0.19, 0.0, 1.36))) * hand.flip - hand.elbow
        Ru = swing(Rf @ unit(up), np.array(shoulder) - elbow) @ Rf
        tu = elbow - Ru @ hand.elbow
        self.joints = wrist, elbow
        f, u = self.fore[:, None], self.upper[:, None]
        W = np.concatenate([self.W * (1 - f), f * (1 - u), f * u], 1)
        bent = skin(np.concatenate([R, [Rf, Ru]]), np.concatenate([t, [tf, tu]]), W, self.points)
        return settle(self.points, bent, self.polygons, self.average)


def neighbours(polygons, n):
    e = np.array([(p[i], p[(i + 1) % len(p)]) for p in polygons for i in range(len(p))])
    e = np.concatenate([e, e[:, ::-1]])
    count = np.bincount(e[:, 0], minlength=n)[:, None]
    return lambda x: np.stack([np.bincount(e[:, 0], x[e[:, 1], k], n) for k in range(x.shape[1])], 1) / np.maximum(count, 1)


def press(points, solids, average, clear=0.25, rounds=3):
    """Мякоть ложится на металл: всё, что оказалось внутри, выходит на поверхность, соседи тянутся следом."""
    p = points.copy()
    # Хвост рамки тонкий: перепонка всегда остаётся под ним, а не вылезает сверху.
    z, y = grip.gun.TAIL
    under = np.interp(p[:, 2], z, y) - 0.3
    beneath = (np.abs(p[:, 0]) < 13.5) & (p[:, 2] > z[0] + 0.5) & (p[:, 2] < z[-1]) & (p[:, 1] > under) & (p[:, 1] < -22)
    drop = np.where(beneath, under - p[:, 1], 0.0)
    slack = drop[:, None]
    for _ in range(6):
        slack = np.where(beneath[:, None], drop[:, None], average(slack) * 0.9)
    p[:, 1] += slack[:, 0]
    for _ in range(rounds):
        push = np.zeros_like(p)
        for space, field in solids:
            low, high = space.low + 1, space.low + (np.array(space.shape) - 2) * space.step
            near = np.where(np.all((p > low) & (p < high), 1))[0]
            d = space.sample(field, p[near])
            deep = d < clear
            i = near[deep]
            push[i] += space.normals(field, p[i], space.step) * (clear - d[deep])[:, None]
        soft = push
        for _ in range(4):
            soft = np.where(np.linalg.norm(push, axis=1, keepdims=True) > 1e-6, push, average(soft) * 0.92)
        p += soft
    return p


def level_set(points, polygons, step=0.8):
    tri = np.array([(p[0], p[i], p[i + 1]) for p in polygons for i in range(1, len(p) - 1)], np.uint32)
    low, high = points.min(0) - 18, points.max(0) + 18
    space = Grid(low, high, step)
    grid = openvdb.FloatGrid.createLevelSetFromPolygons(((points - low) / step).astype(np.float32), triangles=tri, transform=openvdb.createLinearTransform(1.0), halfWidth=20.0)
    field = np.full(space.shape, 20.0, np.float32)
    grid.copyToArray(field)
    return space, field * step


def folds(obj, points, tree, rays=40, reach=32.0):
    """Затенение складок: сколько света доходит до точки мимо пальцев и пистолета."""
    n = np.empty(len(points) * 3)
    obj.data.vertices.foreach_get('normal', n)
    n = from_blender(n.reshape(-1, 3)) / 1000
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), k * 2.39996
    fan = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    side = np.cross(n, np.where(np.abs(n[:, 1:2]) < 0.9, (0, 1.0, 0), (1.0, 0, 0)))
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    up = np.cross(n, side)
    light = np.empty(len(points))
    for i, p in enumerate(points):
        shut = 0.0
        start = p + n[i] * 0.5
        for d in fan @ np.stack([side[i], up[i], n[i]]):
            hit = tree.ray_cast(start, d, reach)[3]
            if hit is not None:
                shut += (1 - hit / reach) ** 0.5
        light[i] = 1 - shut / rays
    return np.clip(light, 0.05, 1)


def shade(obj, light):
    layer = obj.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.stack([light, light, light, np.ones(len(light))], 1).ravel().astype(np.float32))
    obj.data.color_attributes.render_color_index = 0


def add(name, points, flesh, source, skins, solids):
    mesh = source.copy()
    mesh.name = name
    if flesh.hand.flip[0] < 0:
        mesh.flip_normals()
    mesh.vertices.foreach_set('co', to_blender(points).ravel())
    mesh.materials.clear()
    for m in skins:
        mesh.materials.append(m)
    # Кисть лежит в одной клетке развёртки, предплечье — в других: у них разные картинки.
    uv = np.empty(len(mesh.loops) * 2); mesh.uv_layers[0].data.foreach_get('uv', uv)
    start = np.empty(len(mesh.polygons), int); mesh.polygons.foreach_get('loop_start', start)
    mesh.polygons.foreach_set('material_index', (np.floor(uv.reshape(-1, 2)[start] - 1e-4) != 2).any(1).astype(np.int32))
    a = mesh.attributes.new('_ARM', 'FLOAT', 'POINT')
    a.data.foreach_set('value', flesh.arm.astype(np.float32))
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    shade(obj, folds(obj, points, solids))
    return obj


def point(name, at, turn=np.eye(3)):
    """Пустая метка в модели: точка сустава или перенос кисти, оси игры."""
    axes = np.array([(1, 0, 0), (0, 0, -1), (0, 1, 0)])
    m = np.eye(4)
    m[:3, :3] = axes @ turn @ axes.T
    m[:3, 3] = to_blender(np.array([at]))[0]
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = Matrix(m.tolist())


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh, finger = arm_mesh.load()
    space, field = grip.gun_field()
    right, poses, left, l = grip.grip(space, field)
    for k, q in poses.items():
        grip.report(space, field, right, q, 'правая ' + k)
    grip.report(space, field, left, l, 'левая')
    strong, weak = Flesh(right, mesh, finger), Flesh(left, mesh, finger)
    shapes = {k: press(strong.pose(q), [(space, field)], strong.average) for k, q in poses.items()}
    around = level_set(shapes['rest'], strong.polygons)
    support = press(weak.pose(l), [(space, field), around], weak.average)
    wrists = {'Right': strong.joints, 'Left': weak.joints}
    # Перезарядка: большой палец правой и левая рука с магазином.
    for k, q in grip.thumbs(space, field, right, poses['rest']).items():
        shapes[k] = press(strong.pose(q), [(space, field)], strong.average)
    changing, (turn, shift), magazine = grip.reload(space, field, right, poses['rest'], left, l)
    grasp = {k: settle(weak.points, weak.pose(q), weak.polygons, weak.average) for k, q in changing.items()}
    grasp['hold'] = (press(grasp['hold'] @ turn.T + shift, [magazine], weak.average) - shift) @ turn
    metal, faces = space.mesh(field)

    def solids(name):
        corners, polygons = [metal], [list(map(int, f)) for f in faces]
        for p in (shapes[name], support):
            base = sum(map(len, corners))
            polygons += [[base + int(k) for k in f] for f in strong.polygons]
            corners.append(p)
        return BVHTree.FromPolygons(np.concatenate(corners).tolist(), polygons)
    return mesh, strong, weak, shapes, support, solids, grasp, wrists, (turn, shift)


if __name__ == '__main__':
    held = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'fullsize'
    grip.use(hammerfired if held == 'hammerfired' else striker)
    mesh, strong, weak, shapes, support, solids, grasp, wrists, (turn, shift) = build()
    skins = [bpy.data.materials.new(n) for n in ('Hand', 'Arm')]
    # Затенение у руки одно на обе формы, поэтому указательному пальцу берём то, где светлее:
    # внутри скобы его почти не видно, а вдоль рамки видно хорошо.
    obj = add('RightHand', shapes['safe'], strong, mesh, skins, solids('safe'))
    get = lambda: np.array([c.color[0] for c in obj.data.color_attributes['Color'].data])
    aside = get()
    obj.data.vertices.foreach_set('co', to_blender(shapes['rest']).ravel())
    obj.data.update()
    around = solids('rest')
    moved = np.linalg.norm(shapes['safe'] - shapes['rest'], axis=1)
    light = folds(obj, shapes['rest'], around)
    obj.data.color_attributes.remove(obj.data.color_attributes['Color'])
    shade(obj, light + (np.maximum(light, aside) - light) * smooth(1, 5, moved))
    obj.shape_key_add(name='Basis')
    for k in ('pulled', 'safe', 'eject', 'drop'):
        key = obj.shape_key_add(name=k)
        key.data.foreach_set('co', to_blender(shapes[k]).ravel())
    obj = add('LeftHand', support, weak, mesh, skins, around)
    obj.shape_key_add(name='Basis')
    for k, p in grasp.items():
        key = obj.shape_key_add(name=k)
        key.data.foreach_set('co', to_blender(p).ravel())
    # Метки для перезарядки: суставы предплечий и перенос левой кисти из хвата под донце магазина.
    for side, (wrist, elbow) in wrists.items():
        point(side + 'Wrist', wrist)
        point(side + 'Elbow', elbow)
    point('LeftAtMagazine', shift, turn)
    export('hands' if held == 'fullsize' else f'hands-{held}', export_attributes=True, export_morph_normal=True)
    print('точек', len(mesh.vertices))
