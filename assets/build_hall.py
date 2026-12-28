"""Тир: форма, фактуры, запечённый свет, отражения.
blender -b --factory-startup --python assets/build_hall.py -- [размер листа света] [проб] [make|look|sheets]
sheets пересчитывает только свет на мишенях"""
import json
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hall
from common import MODELS, PICTURES, export
from kit import TILES, spin

ROUGH = {'plain': 0.55, 'metal': 0.38, 'glass': 0.05, 'lamp': 0.5, 'wire': 0.5, 'brass': 0.3}
WHITE_LIGHT, WARM = (1.0, 0.955, 0.885), (1.0, 0.93, 0.83)
DISTANCES = (5, 7, 10, 15, 25)
SHEET = 0.9  # половина щита, на который попадают и лист, и ряд пластин


def to_blender(p):
    x, y, z = p
    return (x, -z, y)


def turn_to_blender(m):
    a = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.0]])
    return a @ m


def shade(name, bake):
    """Материал: для запекания — чистая краска, для снимков — с блеском."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out = n.new('ShaderNodeOutputMaterial')
    if name == 'lamp':
        e = n.new('ShaderNodeEmission'); e.inputs[0].default_value = (*WHITE_LIGHT, 1); e.inputs[1].default_value = 30
        l.new(e.outputs[0], out.inputs[0]); return m
    if name == 'glass':
        g = n.new('ShaderNodeBsdfTransparent'); g.inputs[0].default_value = (0.86, 0.9, 0.88, 1)
        l.new(g.outputs[0], out.inputs[0]); return m
    tint = n.new('ShaderNodeVertexColor'); tint.layer_name = 'Color'
    colour = tint.outputs[0]
    uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'

    def picture(kind, srgb):
        t = n.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(str(PICTURES / 'surfaces' / f'{name}_{kind}.jpg'), check_existing=True)
        t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        l.new(uv.outputs[0], t.inputs[0])
        return t.outputs[0]

    if name in TILES:
        mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1
        l.new(picture('color', True), mix.inputs[6]); l.new(colour, mix.inputs[7]); colour = mix.outputs[2]
    if bake:
        b = n.new('ShaderNodeBsdfDiffuse')
        l.new(colour, b.inputs[0])
    else:
        b = n.new('ShaderNodeBsdfPrincipled')
        l.new(colour, b.inputs['Base Color'])
        b.inputs['Metallic'].default_value = {'zinc': 0.6, 'metal': 0.7, 'brass': 1}.get(name, 0)
        if name == 'brass':
            b.inputs['Base Color'].default_value = (0.78, 0.55, 0.24, 1)
        if name in TILES:
            split = n.new('ShaderNodeSeparateColor'); l.new(picture('rough', False), split.inputs[0]); l.new(split.outputs[1], b.inputs['Roughness'])
            bump = n.new('ShaderNodeNormalMap'); bump.uv_map = 'UVMap'; l.new(picture('normal', False), bump.inputs[1]); l.new(bump.outputs[0], b.inputs['Normal'])
        else:
            b.inputs['Roughness'].default_value = ROUGH[name]
    l.new(b.outputs[0], out.inputs[0])
    return m


def light(name, at, turn, size, power, colour, spread=np.pi, shape='RECTANGLE'):
    d = bpy.data.lights.new(name, 'AREA')
    d.shape, d.size, d.size_y, d.energy, d.color, d.spread = shape, size[0], size[1], power, colour, spread
    o = bpy.data.objects.new(name, d)
    m = np.eye(4); m[:3, :3] = turn_to_blender(turn); m[:3, 3] = to_blender(at)
    o.matrix_world = Matrix(m.tolist())  # свет идёт вдоль −Z лампы
    o.visible_camera = o.visible_glossy = False
    bpy.context.scene.collection.objects.link(o)


def lights():
    for i, (x, y, z, pitch, power) in enumerate(hall.FLOODS):
        t = spin((1, 0, 0), -pitch)
        at = np.array((x, y, z)) + t @ np.array((0, 0, -0.06))
        light(f'flood{i}', at, t, (0.30, 0.09), power, WARM, 2.6)
    down = spin((1, 0, 0), -np.pi / 2)
    for i, (x, y, z) in enumerate(hall.LAMPS):
        light(f'lamp{i}', (x, y - 0.008, z), down, (0.15, 0.15), 38, WHITE_LIGHT, 2.8, 'DISK')


def sheet_targets():
    """Пять невидимых щитов на местах мишени: по ним узнаём, как она освещена."""
    out = []
    for d in DISTANCES:
        m = bpy.data.meshes.new(f'sheet{d}')
        s = SHEET
        m.from_pydata([to_blender(p) for p in ((-s, 1.55 - s, -d), (s, 1.55 - s, -d), (s, 1.55 + s, -d), (-s, 1.55 + s, -d))], [], [(0, 1, 2, 3)])
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
        mat = bpy.data.materials.new(m.name); mat.use_nodes = True
        o = bpy.data.objects.new(m.name, m); m.materials.append(mat)
        o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_shadow = o.visible_transmission = False
        bpy.context.scene.collection.objects.link(o)
        out.append(o)
    return out


def device(samples):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'METAL'
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 6; s.cycles.glossy_bounces = 3; s.cycles.transparent_max_bounces = 8
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 8
    w = bpy.data.worlds.new('dark'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0


def bake(objects, size, margin):
    s = bpy.context.scene
    img = bpy.data.images.new(objects[0].name + '_light', size, size, float_buffer=True, alpha=True)
    for o in objects:
        for m in o.data.materials:
            t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img
            m.node_tree.nodes.active = t
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
        o.data.uv_layers.active = o.data.uv_layers.get('Light') or o.data.uv_layers[0]
    bpy.context.view_layer.objects.active = objects[0]
    b = s.render.bake
    b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False
    b.margin = margin; b.margin_type = 'EXTEND'; b.use_clear = True
    bpy.ops.object.bake(type='DIFFUSE')
    px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px)
    return px.reshape(size, size, 4)


def calm(px, limit=1.25):
    """Гасит одиночные яркие и тёмные точки: сводит их к середине по соседям."""
    c, a = px[..., :3], px[..., 3] > 0.5
    lum = c.mean(2)
    out = px.copy()
    n = len(c)
    for y in range(0, n, 256):  # полосами, чтобы хватило памяти
        rows = np.arange(y - 1, min(y + 257, n + 1)) % n
        near = np.stack([np.roll(np.where(a[rows], lum[rows], np.nan), (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)])[:, 1:-1]
        near = np.where(np.isnan(near), near[4], near)
        mid = np.sort(near, axis=0)[4]
        here = lum[rows[1:-1]]
        k = np.where(a[rows[1:-1]], np.clip(here, mid / limit, mid * limit) / np.maximum(here, 1e-9), 1)
        out[rows[1:-1], :, :3] *= np.nan_to_num(k, nan=1.0)[..., None]
    return out


def smooth(px, rounds, tone=0.10):
    """Убирает зерно, не трогая границ теней и краёв листов (вес — по близости яркости)."""
    c, a = px[..., :3].copy(), px[..., 3:4] > 0.5
    for r in range(rounds):
        gap = 1 + r % 2
        total, weight = c.copy(), np.ones(c.shape[:2] + (1,), np.float32)
        here = c.mean(2, keepdims=True)
        for dy, dx in ((0, gap), (0, -gap), (gap, 0), (-gap, 0), (gap, gap), (-gap, gap), (gap, -gap), (-gap, -gap)):
            other = np.roll(c, (dy, dx), (0, 1))
            lum = other.mean(2, keepdims=True)
            w = np.exp(-(((lum - here) / (tone * (here + lum) / 2 + 1e-4)) ** 2)) * np.roll(a, (dy, dx), (0, 1)) * (lum > 0)
            total += other * w; weight += w
        c = total / weight
    return c


def fill(c, a):
    """Заливает пустые места листа соседним светом: на уменьшенных копиях картинки они
    иначе примешиваются к краям и темнят их."""
    a = a.astype(np.float32)
    if len(c) == 1 or a.min() > 0:
        return c
    half = lambda x: (x[::2, ::2] + x[1::2, ::2] + x[::2, 1::2] + x[1::2, 1::2]) / 4
    w = half(a)
    small = fill(half(c * a) / np.maximum(w, 1e-9), w > 0)
    return c * a + np.repeat(np.repeat(small, 2, 0), 2, 1) * (1 - a)


def encode(name, c, scale):
    """Корень вместо линейной записи: в тенях не будет ступенек."""
    PICTURES.mkdir(parents=True, exist_ok=True)
    h, w = c.shape[:2]
    rng = np.random.default_rng(1)
    v = np.sqrt(np.clip(c / scale, 0, 1)) + (rng.random((h, w, 1), np.float32) - 0.5) / 255
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = np.clip(v, 0, 1)
    img = bpy.data.images.new(name, w, h); img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel()); img.file_format = 'JPEG'
    img.save(filepath=str(PICTURES / f'{name}.jpg'), quality=95)


def camera(at, look, fov, name='eye'):
    d = bpy.data.cameras.new(name); d.angle = np.radians(fov); d.clip_start = 0.02
    o = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(o)
    f = np.array(to_blender(look), float) - np.array(to_blender(at), float); f /= np.linalg.norm(f)
    r = np.cross(f, (0, 0, 1.0)); r /= np.linalg.norm(r); u = np.cross(r, f)
    m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = r, u, -f, to_blender(at)
    o.matrix_world = Matrix(m.tolist())
    bpy.context.scene.camera = o
    return o


def paint(obj, mats, baking):
    # Очистка списка материалов сбрасывает их номера у граней, поэтому номера держим отдельно.
    which = np.empty(len(obj.data.polygons), np.int32)
    obj.data.polygons.foreach_get('material_index', which)
    old = list(obj.data.materials)
    obj.data.materials.clear()
    for m in filter(None, old):
        bpy.data.materials.remove(m)  # иначе имя получит хвост .001
    for name in mats:
        obj.data.materials.append(shade(name, baking))
    obj.data.polygons.foreach_set('material_index', which)


def bake_sheets(sheets):
    spots = [smooth(bake([o], 64, 0), 8, 0.6) for o in sheets]
    middle = [t[16:48, 16:48] for t in spots]  # край щита бывает у самой лампы, для мишени он не важен
    paper = 1.15 * float(max(t.max() for t in middle))
    encode('sheet_light', np.concatenate(spots, 1), paper)
    print('свет на щитах', round(paper, 4), [t.mean().round(3) for t in spots])
    return paper


def save_light(top, paper):
    (MODELS / 'light.json').write_text('{"hall": %.5f, "sheet": %.5f}\n' % (top, paper))


def main(size, samples, mode, out=None):
    clock = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = hall.build()
    obj, mats, scale = kit.build('Hall', size)
    print(f'листов {len(kit.sheets)}, граней {len(obj.data.polygons)}, {scale:.0f} точек на метр, материалы {mats}')
    device(samples)
    lights()
    s = bpy.context.scene
    if mode == 'look':
        paint(obj, mats, False)
        s.cycles.use_denoising = True
        s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = 0.4
        for name, at, look, fov, w, h in (
            ('eye', (0, 1.55, 0), (0, 1.55, -10), 46, 1200, 600), ('photo', (0.15, 1.6, 0.1), (0.35, 1.75, -10), 62, 800, 1070),
            ('table', (0, 1.6, 0.35), (-0.3, 0.95, -0.8), 70, 1200, 700), ('back', (1.6, 1.6, -7), (0, 1.5, 0), 75, 1200, 700)):
            camera(at, look, fov, name)
            s.render.resolution_x, s.render.resolution_y = w, h
            s.render.filepath = f'{out}/{name}.png'
            bpy.ops.render.render(write_still=True)
            print(name, round(time.time() - clock, 1))
        return
    paint(obj, mats, True)
    sheets = sheet_targets()
    if mode == 'sheets':
        paper = bake_sheets(sheets)
        file = MODELS / 'light.json'
        save_light(json.loads(file.read_text())['hall'], paper)
        return
    raw = bake([obj], size, 3)
    print('свет запечён', round(time.time() - clock, 1))
    c = smooth(calm(calm(raw)), 8, 0.14)
    lit = c[raw[..., 3] > 0.5]
    top = float(np.percentile(lit.max(1), 99.7))
    encode('hall_light', fill(c, raw[..., 3:4] > 0.5), top)
    paper = bake_sheets(sheets)
    for o in sheets:
        bpy.data.objects.remove(o)
    save_light(top, paper)
    # Отражения: вид во все стороны от места стрелка.
    paint(obj, mats, False)
    eye = camera((0, 1.50, -0.55), (0, 1.50, -5), 90, 'around')
    eye.data.type = 'PANO'; eye.data.panorama_type = 'EQUIRECTANGULAR'
    s.render.resolution_x, s.render.resolution_y = 1024, 512
    s.cycles.use_denoising = True
    s.render.image_settings.file_format = 'HDR'
    s.render.filepath = str(MODELS / 'around.hdr')
    bpy.ops.render.render(write_still=True)
    # Форма без картинок: материалы игра собирает сама по имени.
    for m in obj.data.materials:
        m.node_tree.nodes.clear()
    obj.data.uv_layers.active = obj.data.uv_layers['UVMap']
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True)
    export('hall', position=20, use_selection=True)  # зал длинный: при 16 битах на стыках мелькали точки
    print('готово', round(time.time() - clock, 1))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    main(int(args[0]) if args else 4096, int(args[1]) if len(args) > 1 else 192, args[2] if len(args) > 2 else 'make', args[3] if len(args) > 3 else None)
