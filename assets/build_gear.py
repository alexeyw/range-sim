"""Собирает обвес в models/gear.glb. blender -b --factory-startup --python assets/build_gear.py"""
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gear
from build_gun import FINISH
from common import box_uv, crevices, exact_normals, export, make_object, material

bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {k: material(*v) for k, v in FINISH.items()}
mats['glass'] = material('LightGlass', (0.7, 0.75, 0.78), 0.12, 0.0)
for group, parts in gear.PARTS.items():
    root = bpy.data.objects.new(group, None)
    bpy.context.scene.collection.objects.link(root)
    fields = {name: make() for name, (make, _, _) in parts.items()}
    for name, (_, finish, budget) in parts.items():
        grid, field = fields[name]
        obj = make_object(name, *grid.mesh(field), budget)
        exact_normals(obj, grid, field)
        crevices(obj, list(fields.values()))
        box_uv(obj)
        obj.data.materials.append(mats[finish])
        obj.parent = root
export('gear')
