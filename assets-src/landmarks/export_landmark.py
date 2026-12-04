# Hunyuan3D が作った建物のモデル（OBJ）を、ゲーム用の軽い GLB にする Blender スクリプト。
#
#   blender -b --python export_landmark.py -- <入力.obj> <出力.glb> [面の数=6000] [テクスチャの大きさ=512]
#
# - 面の数を減らす（スマホで何十個も並べても軽いように）
# - 底面を原点に置き、横幅（東西・南北の大きい方）を 1 にそろえる（ゲーム側で m 単位に拡大する）
# - 正面は +Z（glTF の向き）。参照画像のとおり手前を向く
# パスは絶対パスで渡すこと（相対パスだとテクスチャが読めずピンク色になる）
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SRC = os.path.abspath(argv[0])
DST = os.path.abspath(argv[1])
TARGET_FACES = int(argv[2]) if len(argv) > 2 else 6000
TEX_SIZE = int(argv[3]) if len(argv) > 3 else 512

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

bpy.ops.wm.obj_import(filepath=SRC, forward_axis="NEGATIVE_Z", up_axis="Y")
meshes = [o for o in scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
obj.name = os.path.splitext(os.path.basename(DST))[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

faces = len(obj.data.polygons)
if faces > TARGET_FACES:
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.ratio = TARGET_FACES / faces
    bpy.ops.object.modifier_apply(modifier=mod.name)
print(f"FACES {faces} -> {len(obj.data.polygons)}", flush=True)

# 光の計算はゲーム側でしない（テクスチャの色をそのまま出す）が、念のため金属感を消す
for slot in obj.material_slots:
    bsdf = next((n for n in slot.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.9
    # テクスチャを小さくする（通信量を減らす）
    for n in slot.material.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and max(n.image.size) > TEX_SIZE:
            n.image.scale(TEX_SIZE, TEX_SIZE)

# 底面を原点・横幅を 1 に（Blender は Z が上、正面は -Y）
co = np.array([v.co[:] for v in obj.data.vertices])
lo, hi = co.min(0), co.max(0)
s = 1.0 / max(hi[0] - lo[0], hi[1] - lo[1])
center = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
obj.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation(-center))
obj.data.update()
print(f"SIZE w=1 d={(hi[1]-lo[1])*s:.3f} h={(hi[2]-lo[2])*s:.3f}", flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=DST,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_image_format="JPEG",
    export_jpeg_quality=80,
    export_normals=False,
)
print("EXPORTED", DST, flush=True)
