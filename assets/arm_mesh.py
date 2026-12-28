"""Рука из Human Base Meshes 1.4.1 (Blender Studio, CC0): сетка, развёртка, номер пальца у точки.

Готовая рука лежит рядом в arm.npz. Заново достать её из набора:
blender -b --factory-startup --python assets/arm_mesh.py -- <human_base_meshes_bundle.blend>
"""
import sys
from pathlib import Path

import bpy
import numpy as np

BODY = 'GEO-body_male_realistic'
TIPS = (9921, 9873, 9886, 9841, 9901)  # кончики: большой … мизинец
RINGS = (9, 10, 9, 9, 8)               # сколько колец сетки принадлежит самому пальцу


SAVED = Path(__file__).resolve().parent / 'arm.npz'


def load():
    a = np.load(SAVED)
    mesh = bpy.data.meshes.new('Arm')
    ends = np.cumsum(a['sizes'])
    mesh.from_pydata(a['points'].tolist(), [], [a['corners'][e - n:e].tolist() for e, n in zip(ends, a['sizes'])])
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', a['uv'].ravel())
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
    mesh.update()
    return mesh, a['finger'].astype(int)


def extract(source, level=2, cut=1.30):
    with bpy.data.libraries.load(str(source)) as (_, into):
        into.objects = [BODY]
    body = into.objects[0]
    bpy.context.scene.collection.objects.link(body)
    body.location = (0, 0, 0)
    mesh = body.data
    v = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    around = [set() for _ in v]
    for f in mesh.polygons:
        for a in f.vertices:
            around[a].update(f.vertices)
    # Группы вершин переживут подразделение: дробные доли дадут плавные границы пальцев.
    for n, (tip, count) in enumerate(zip(TIPS, RINGS)):
        seen, ring = {tip}, {tip}
        for _ in range(count):
            ring = set().union(*[around[i] for i in ring]) - seen
            seen |= ring
        body.vertex_groups.new(name=f'finger{n}').add(sorted(int(i) for i in seen), 1, 'REPLACE')
    keep = np.where((v[:, 0] > 0.16) & (v[:, 2] < cut))[0]
    # От кисти по сетке: так не захватим бедро и бок.
    start = TIPS[2]
    inside = set(keep.tolist())
    arm, queue = {start}, [start]
    while queue:
        for j in around[queue.pop()]:
            if j in inside and j not in arm:
                arm.add(j)
                queue.append(j)
    body.vertex_groups.new(name='arm').add(sorted(int(i) for i in arm), 1, 'REPLACE')
    for m in body.modifiers:
        m.levels = m.render_levels = level
    mask = body.modifiers.new('arm', 'MASK')
    mask.vertex_group = 'arm'
    mask.threshold = 0.999
    out = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
    names = [g.name for g in body.vertex_groups]
    share = np.zeros((len(out.vertices), 5))
    for i, vert in enumerate(out.vertices):
        for g in vert.groups:
            n = names[g.group]
            if n.startswith('finger'):
                share[i, int(n[6:])] = g.weight
    finger = np.where(share.max(1) > 0.5, share.argmax(1), -1)
    bpy.data.objects.remove(body)
    return out, finger


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh, finger = extract(sys.argv[-1])
    take = lambda items, field, size, kind: (lambda b: (items.foreach_get(field, b), b)[1])(np.empty(len(items) * size, kind))
    np.savez_compressed(
        SAVED, points=take(mesh.vertices, 'co', 3, np.float32).reshape(-1, 3), sizes=take(mesh.polygons, 'loop_total', 1, np.int32).astype(np.uint8),
        corners=take(mesh.loops, 'vertex_index', 1, np.int32), uv=take(mesh.uv_layers[0].data, 'uv', 2, np.float32).reshape(-1, 2), finger=finger.astype(np.int8))
    print('точек', len(mesh.vertices), 'файл', SAVED.stat().st_size // 1024, 'КБ')
