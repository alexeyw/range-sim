"""Перевод сеток из полей в объекты Blender: упрощение, нормали, затенение щелей, развёртка, выгрузка."""
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / 'models'
PICTURES = ROOT / 'assets' / 'out'  # картинки до сжатия; в models/ их кладёт pack.mjs


def export(name, position=14, **more):
    """Сжатый GLB. position — на сколько бит делится габарит детали: 14 бит на 20 см — сотая миллиметра."""
    out = MODELS / f'{name}.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(out), export_format='GLB', export_apply=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=10, export_draco_position_quantization=position,
        export_draco_texcoord_quantization=position, export_draco_color_quantization=8, **more)
    print(name, out.stat().st_size // 1024, 'КБ')


def to_blender(points):
    """мм игры (x вправо, y вверх, −z вперёд) → метры Blender (z вверх). glTF вернёт оси обратно."""
    p = np.asarray(points, float) * 0.001
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)


def from_blender(points):
    p = np.asarray(points, float) * 1000
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)


def make_object(name, points, faces, budget, collection=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(to_blender(points), [], faces[:, ::-1].tolist() if False else faces.tolist())
    obj = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(obj)
    if len(faces) > budget:
        mod = obj.modifiers.new('fewer', 'DECIMATE')
        mod.ratio = budget / len(faces)
        done = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        obj.modifiers.clear()
        obj.data = done
        done.name = name
    return obj


def arrays(mesh):
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', co)
    corner = np.empty(len(mesh.loops), int)
    mesh.loops.foreach_get('vertex_index', corner)
    return co.reshape(-1, 3), corner


def exact_normals(obj, grid, field, inward=0.4):
    """Нормаль угла берём из поля чуть в глубине грани: плоскости остаются плоскими, фаски — гладкими."""
    co, corner = arrays(obj.data)
    p = from_blender(co)[corner].reshape(-1, 3, 3)  # все грани — треугольники
    centre = p.mean(1, keepdims=True)
    away = centre - p
    size = np.linalg.norm(away, axis=2, keepdims=True)
    q = p + away * np.minimum(inward / np.maximum(size, 1e-6), 0.6)
    n = grid.normals(field, q.reshape(-1, 3))
    n = np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1)
    obj.data.normals_split_custom_set(n.tolist())


def crevices(obj, solids, reach=(0.8, 1.6, 3.2, 6.4), strength=1.0, dark=()):
    """Затенение щелей в цвет вершин: сколько места свободно вдоль нормали."""
    co, _ = arrays(obj.data)
    p = from_blender(co)
    n = np.empty(len(p) * 3)
    obj.data.vertices.foreach_get('normal', n)
    n = n.reshape(-1, 3)
    n = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1)
    shade = np.zeros(len(p))
    for k, h in enumerate(reach):
        q = p + n * h
        room = np.full(len(p), h)
        for grid, field in solids:
            low, high = grid.low, grid.low + (np.array(grid.shape) - 1) * grid.step
            near = np.all((q > low) & (q < high), 1)
            if near.any():
                room[near] = np.minimum(room[near], grid.sample(field, q[near]))
        shade += np.clip(1 - np.maximum(room, 0) / h, 0, 1) * 0.5 ** k
    light = np.clip(1 - strength * shade / 1.6, 0.08, 1)
    domain = 'POINT'
    if dark:
        # Глубокие пазы: свет туда почти не доходит, хотя рядом с поверхностью и свободно. Темнеют
        # целые грани, иначе тень растекается по соседним крупным треугольникам.
        domain, corner = 'CORNER', arrays(obj.data)[1]
        light = light[corner].reshape(-1, 3)
        middle = p[corner].reshape(-1, 3, 3).mean(1)
        for low, high, left in dark:
            light[np.all((middle > low) & (middle < high), 1)] *= left
        light = light.ravel()
    layer = obj.data.color_attributes.new('Color', 'FLOAT_COLOR', domain)
    layer.data.foreach_set('color', np.stack([light, light, light, np.ones(len(light))], 1).ravel().astype(np.float32))
    obj.data.color_attributes.render_color_index = 0


def box_uv(obj, tile=40.0):
    """Развёртка по трём осям: одна плитка фактуры — tile миллиметров."""
    co, corner = arrays(obj.data)
    p = from_blender(co)[corner].reshape(-1, 3, 3)
    n = np.abs(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    axis = n.argmax(1)
    u = np.where(axis == 2, 0, 2)
    v = np.where(axis == 1, 0, 1)
    rows = np.arange(len(p))
    uv = np.stack([p[rows, :, u], p[rows, :, v]], 2).reshape(-1, 2) / tile
    layer = obj.data.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', uv.ravel().astype(np.float32))


def material(name, color, roughness, metalness, **extra):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    s = m.node_tree.nodes['Principled BSDF']
    s.inputs['Base Color'].default_value = (*color, 1)
    s.inputs['Roughness'].default_value = roughness
    s.inputs['Metallic'].default_value = metalness
    return m
