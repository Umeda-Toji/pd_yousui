"""モデルの確認用に、正面・横・後ろ（とアニメーションのコマ）を 1 枚の画像に並べて描画する。

blender -b --python render_preview.py -- <モデル.obj|.glb> <出力.png> [アニメ名 コマ数]
アニメ名を渡すと、そのアニメーションを正面から指定コマ数ぶん並べて描画する。
"""
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, out = argv[0], argv[1]
anim = argv[2] if len(argv) > 2 else None
n_frames = int(argv[3]) if len(argv) > 3 else 6

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
if src.lower().endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=src, forward_axis="NEGATIVE_Z", up_axis="Y")
else:
    bpy.ops.import_scene.gltf(filepath=src)
objs = list(scene.objects)
roots = [o for o in objs if o.parent is None]

pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
s = 2.0 / (hi.z - lo.z)
for r in roots:
    r.scale = r.scale * s
    r.location = (r.location - Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))) * s

world = bpy.data.worlds.new("w")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.85, 0.88, 0.9, 1)
bg.inputs[1].default_value = 1.0
scene.world = world
sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 3.0
so = bpy.data.objects.new("sun", sun)
so.rotation_euler = (math.radians(40), 0, math.radians(20))
scene.collection.objects.link(so)

cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
cam.ortho_scale = 2.3
co = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(co)
scene.camera = co
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.render.resolution_x = 360
scene.render.resolution_y = 480
scene.view_settings.view_transform = "Standard"

rig = next((o for o in objs if o.type == "ARMATURE"), None)
import os  # noqa: E402

cam_z = 1.0
shots = []  # (向きの角度, コマ)
if anim and rig:
    act = bpy.data.actions[anim]
    rig.animation_data.action = act
    f0, f1 = act.frame_range
    view = float(os.environ.get("VIEW_DEG", "30"))
    shots = [(view, f0 + (f1 - f0) * i / n_frames) for i in range(n_frames)]
    # スキン付き GLB は外接箱が実際より大きく出るので、身長ぶんに寄せて写す
    cam.ortho_scale = 1.4
    cam_z = 1.42
else:
    shots = [(0, 1), (90, 1), (180, 1), (30, 1)]

tiles = []
for i, (deg, frame) in enumerate(shots):
    scene.frame_set(int(round(frame)))
    a = math.radians(deg)
    # 正面は -Y 方向
    co.location = (5 * math.sin(a), -5 * math.cos(a), cam_z)
    co.rotation_euler = (math.radians(90), 0, a)
    path = f"{out}.{i}.png"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    tiles.append(path)

# 横に並べて 1 枚にする
imgs = [bpy.data.images.load(p) for p in tiles]
w, h = imgs[0].size
sheet = bpy.data.images.new("sheet", w * len(imgs), h, alpha=False)
px = [0.0] * (w * len(imgs) * h * 4)
for k, im in enumerate(imgs):
    src_px = list(im.pixels)
    for y in range(h):
        row = src_px[y * w * 4:(y + 1) * w * 4]
        start = (y * w * len(imgs) + k * w) * 4
        px[start:start + w * 4] = row
sheet.pixels = px
sheet.filepath_raw = out
sheet.file_format = "PNG"
sheet.save()
for p in tiles:
    os.remove(p)
print("PREVIEW", out, flush=True)
