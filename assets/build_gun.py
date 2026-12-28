"""Собирает пистолет в models/<имя>.glb.
blender -b --factory-startup --python assets/build_gun.py -- fullsize|shortslide|longslide|hammerfired"""
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hammerfired
import striker
from common import box_uv, crevices, exact_normals, export, make_object, material, to_blender

FINISH = {
    'steel': ('Steel', (0.028, 0.029, 0.031), 0.44, 0.75),
    'polymer': ('Polymer', (0.021, 0.022, 0.0235), 0.62, 0.0),
    'barrel': ('BarrelSteel', (0.16, 0.16, 0.165), 0.33, 0.95),
    'sight': ('SightBlack', (0.012, 0.012, 0.013), 0.72, 0.0),
    'white': ('SightWhite', (0.78, 0.78, 0.74), 0.55, 0.0),
    'orange': ('Follower', (0.62, 0.16, 0.02), 0.55, 0.0),
    'brass': ('Brass', (0.58, 0.31, 0.05), 0.34, 1.0),
    'copper': ('Copper', (0.56, 0.22, 0.09), 0.3, 1.0),
    'fiber': ('Fiber', (0.9, 0.05, 0.02), 0.4, 0.0),
}


def prism(name, outline, z0, z1, mat, edge=0.12, fall_top=False):
    """Призма с точным контуром (x, y) и крошечной фаской на торцевых рёбрах."""
    bm = bmesh.new()
    # Верхняя грань чуть падает вперёд: иначе глаз видит её строго с ребра и край рябит.
    fall = lambda y, z: 0.25 if fall_top and z == z0 and y > -0.01 else 0.0
    rows = [[bm.verts.new(to_blender([(x, y - fall(y, z), z)])[0]) for x, y in outline] for z in (z0, z1)]
    bm.faces.new(rows[0])
    bm.faces.new(rows[1][::-1])
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([rows[0][j], rows[0][i], rows[1][i], rows[1][j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if edge:
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-9], offset=edge * 1e-3, segments=1, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.materials.append(mat)
    box_uv(obj)
    return obj


def flat(name, outline, z, mat):
    """Плоская метка краской, лицом к стрелку."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender([(x, y, z) for x, y in outline]), [], [list(range(len(outline)))])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build(gun):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {k: material(*v) for k, v in FINISH.items()}
    fields = {name: make() for name, (make, _, _) in gun.PARTS.items()}
    solids = [fields[n] for n in gun.SOLIDS]
    # Магазин видно и отдельно от пистолета: тень рукоятки на нём не нужна.
    taken = ('Magazine', 'Follower', 'Rounds', 'Bullets')
    loose = [fields[n] for n in taken]
    parts = {}
    for name, (_, finish, budget) in gun.PARTS.items():
        grid, field = fields[name]
        obj = make_object(name, *grid.mesh(field), budget)
        exact_normals(obj, grid, field)
        crevices(obj, loose if name in taken else solids, dark=gun.DARK.get(name, ()))
        box_uv(obj)
        obj.data.materials.append(mats[finish])
        parts[name] = obj
    for name in gun.TWINS:
        twin = parts[name].copy()
        twin.data = parts[name].data.copy()
        twin.name = name + 'Right'
        twin.data.transform(((-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
        twin.data.flip_normals()
        bpy.context.scene.collection.objects.link(twin)

    on_slide = [parts[name] for name in gun.ON_SLIDE]
    for name, outline, z, finish in gun.sights():
        on_slide.append(prism(name, outline, *z, mats[finish], 0.0, fall_top=True) if isinstance(z, tuple) else flat(name, outline, z, mats[finish]))

    # Подвижные узлы: у каждого своя ось.
    def holder(name, at=(0, 0, 0)):
        e = bpy.data.objects.new(name, None)
        e.location = to_blender([at])[0]
        bpy.context.scene.collection.objects.link(e)
        return e
    root, moving = holder('Pistol'), holder('SlideGroup')
    moving.parent = root
    for o in on_slide:
        o.parent = moving
    for name, (at, members) in gun.JOINTS.items():
        pin = holder(name, (0, *at))
        pin.parent = root
        bpy.context.view_layer.update()
        for member in members:
            parts[member].parent = pin
            parts[member].matrix_parent_inverse = pin.matrix_world.inverted()
    # Магазин вынимают целиком, а патроны видно только в полном.
    spare = holder('MagazineGroup')
    spare.parent = root
    for name in taken:
        parts[name].parent = spare
    for o in list(bpy.context.scene.collection.objects):
        if o.type == 'MESH' and not o.parent:
            o.parent = root
    return fields


if __name__ == '__main__':
    name = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'fullsize'
    if name == 'hammerfired':
        build(hammerfired)
    else:
        striker.choose(name)
        build(striker)
    export(name)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('треугольников', tris)
