"""Hunyuan3D で作ったキャラクターに骨（アーマチュア）と歩き・待機アニメーションを付けて GLB に書き出す。

使い方（Blender をバックグラウンドで実行）:
  blender -b --python rig_walk.py -- <入力.obj> <出力.glb> [身長m=1.4] [目標ポリゴン数=20000]

前提:
- 入力は Hunyuan3D-2.1 の出力（正面向き・A ポーズ・Y アップの OBJ と同名の .jpg テクスチャ）
- 骨の位置は参照画像（assets-src/character/ref_front.png）の体の比率から決める
- ウェイトは「骨までの距離」と「体の部位（左右・上下）」で自前で計算する
  （AI 生成メッシュは非多様体になりやすく、Blender の自動ウェイトが失敗しやすいため）
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SRC = os.path.abspath(argv[0])
DST = os.path.abspath(argv[1])
HEIGHT = float(argv[2]) if len(argv) > 2 else 1.4
TARGET_FACES = int(argv[3]) if len(argv) > 3 else 20000
FPS = 24

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS

# ---- メッシュ読み込み・整形 ----------------------------------------------
if SRC.lower().endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=SRC, forward_axis="NEGATIVE_Z", up_axis="Y")
else:
    bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = "Explorer"
# 親子付けを解除して変形を焼き込む
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ポリゴン数を減らす（スマホのブラウザで軽く動かすため）
faces = len(body.data.polygons)
if faces > TARGET_FACES:
    mod = body.modifiers.new("decimate", "DECIMATE")
    mod.ratio = TARGET_FACES / faces
    bpy.ops.object.modifier_apply(modifier=mod.name)
print(f"FACES {faces} -> {len(body.data.polygons)}", flush=True)

# アニメ調なので金属感・テカリを消す
for slot in body.material_slots:
    bsdf = next((n for n in slot.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.85

# 足元を原点・身長を HEIGHT に合わせる（Blender は Z アップ、正面は -Y）
co = np.array([v.co[:] for v in body.data.vertices])
lo, hi = co.min(0), co.max(0)
s = HEIGHT / (hi[2] - lo[2])
center = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
body.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation(-center))
body.data.update()
co = np.array([v.co[:] for v in body.data.vertices])
H = HEIGHT

# ---- 骨の位置（参照画像の比率。H=身長に対する割合）-----------------------
hand_x = co[:, 0].max()  # 指先がいちばん外側
y0 = float(np.median(co[:, 1]))  # 体の前後の中心


def P(x, z, y=0.0):
    return Vector((x, y0 + y, z))


SH_X, SH_Z = 0.09 * H, 0.77 * H  # 肩
TIP_Z = 0.47 * H  # 指先の高さ


def arm_point(t, side):
    """肩(t=0)から指先(t=1)までの直線上の点"""
    return P(side * (SH_X + t * (hand_x - SH_X)), SH_Z + t * (TIP_Z - SH_Z))


LEG_X = 0.06 * H
bones_def = {
    # 名前: (頭, 尾, 親)
    "hips": (P(0, 0.47 * H), P(0, 0.56 * H), None),
    "spine": (P(0, 0.56 * H), P(0, 0.66 * H), "hips"),
    "chest": (P(0, 0.66 * H), P(0, 0.77 * H), "spine"),
    "neck": (P(0, 0.77 * H), P(0, 0.82 * H), "chest"),
    "head": (P(0, 0.82 * H), P(0, 1.0 * H), "neck"),
}
for side, sx in (("L", 1), ("R", -1)):
    bones_def.update({
        f"shoulder.{side}": (P(sx * 0.02 * H, 0.75 * H), arm_point(0.0, sx), "chest"),
        f"upper_arm.{side}": (arm_point(0.0, sx), arm_point(0.39, sx), f"shoulder.{side}"),
        f"forearm.{side}": (arm_point(0.39, sx), arm_point(0.75, sx), f"upper_arm.{side}"),
        f"hand.{side}": (arm_point(0.75, sx), arm_point(1.0, sx), f"forearm.{side}"),
        f"thigh.{side}": (P(sx * LEG_X, 0.47 * H), P(sx * LEG_X, 0.24 * H), "hips"),
        f"shin.{side}": (P(sx * LEG_X, 0.24 * H), P(sx * LEG_X * 1.05, 0.07 * H), f"thigh.{side}"),
        f"foot.{side}": (P(sx * LEG_X * 1.05, 0.07 * H), P(sx * LEG_X * 1.05, 0.02 * H, -0.08 * H), f"shin.{side}"),
    })

arm_data = bpy.data.armatures.new("ExplorerRig")
rig = bpy.data.objects.new("ExplorerRig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (head, tail, parent) in bones_def.items():
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = head, tail
    eb.roll = 0.0
    if parent:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = (eb.parent.tail - eb.head).length < 1e-6
bpy.ops.object.mode_set(mode="OBJECT")

# ---- ウェイト（骨までの距離 + 部位のマスク）--------------------------------
names = list(bones_def)
segs = np.array([[bones_def[n][0][:], bones_def[n][1][:]] for n in names])


def seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


D = np.stack([seg_dist(co, segs[i, 0], segs[i, 1]) for i in range(len(names))], 1)
x, z = co[:, 0], co[:, 2]
ax = np.abs(x)


def line2d_dist(px, pz, a, b):
    """正面から見た（XZ 平面の）線分までの距離"""
    a2, b2 = np.array([a.x, a.z]), np.array([b.x, b.z])
    p = np.stack([px, pz], 1)
    ab = b2 - a2
    t = np.clip(((p - a2) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a2 + t[:, None] * ab), axis=1)


# 腕の太さ・太ももの太さの目安。これより離れた所（腰のバッグやポーチ）は腕・脚に付けない
ARM_R, THIGH_R = 0.075 * H, 0.08 * H
allow = np.ones_like(D, dtype=bool)
for i, n in enumerate(names):
    side = 1 if n.endswith(".L") else -1 if n.endswith(".R") else 0
    if n.startswith(("upper_arm", "forearm", "hand")):
        # 腕: 肩より外側・同じ側で、肩〜指先の線の近く
        near_arm = line2d_dist(x * side, z, arm_point(0, 1), arm_point(1, 1)) < ARM_R
        allow[:, i] = (x * side > SH_X * 0.85) & near_arm
    elif n.startswith(("thigh", "shin", "foot")):
        # 脚: 同じ側。腰まわり（0.40H より上）は太ももの線の近くだけ
        a, b = bones_def[f"thigh.{n[-1]}"][:2]
        near_thigh = line2d_dist(x, z, a, b) < THIGH_R
        allow[:, i] = (x * side > -0.01 * H) & ((z < 0.40 * H) | ((z < 0.50 * H) & near_thigh))
    elif n.startswith("shoulder"):
        allow[:, i] = (x * side > 0) & (z > 0.65 * H)
    elif n == "head":
        allow[:, i] = z > 0.78 * H
    elif n == "neck":
        allow[:, i] = z > 0.72 * H
# 腕の内側の胴体は腕に付けない
torso = ax < SH_X * 0.85
for i, n in enumerate(names):
    if n.startswith(("upper_arm", "forearm", "hand")):
        allow[torso, i] = False
D = np.where(allow, D, np.inf)
W = 1.0 / np.maximum(D, 0.004 * H) ** 4
# 上位 2 本だけ残して正規化（関節の境目をなめらかに）
order = np.argsort(-W, 1)
mask = np.zeros_like(W, dtype=bool)
rows = np.arange(len(W))[:, None]
mask[rows, order[:, :2]] = True
W = np.where(mask, W, 0)
W /= W.sum(1, keepdims=True)

for i, n in enumerate(names):
    vg = body.vertex_groups.new(name=n)
    idx = np.nonzero(W[:, i] > 0.01)[0]
    for v in idx:
        vg.add([int(v)], float(W[v, i]), "REPLACE")
body.parent = rig
mod = body.modifiers.new("rig", "ARMATURE")
mod.object = rig

# ---- アニメーション --------------------------------------------------------
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
pb = rig.pose.bones
for p in pb:
    p.rotation_mode = "QUATERNION"


def world_rot(bone_name, rots):
    """（基本姿勢での）ワールド軸まわりの回転を、その骨のローカル回転（クォータニオン）に直す。
    rots は (軸, 角度) か、そのリスト。リストは先頭から順にかける"""
    if isinstance(rots, tuple):
        rots = [rots]
    m = Matrix.Identity(3)
    for axis, deg in rots:
        m = Quaternion(Vector(axis).normalized(), math.radians(deg)).to_matrix() @ m
    rest = rig.data.bones[bone_name].matrix_local.to_3x3()
    return (rest.inverted() @ m @ rest).to_quaternion()


X = (1, 0, 0)  # 左右方向の軸（脚を前後に振る。正の角度で後ろへ）
Y = (0, 1, 0)  # 前後方向の軸（腕を上げ下げする）
Z = (0, 0, 1)  # 上下方向の軸（体をひねる）

# ---- 腕 ---------------------------------------------------------------------
# モデルは腕を斜め下に広げた「A ポーズ」なので、アニメーションでは腕を体の横まで下ろす。
# 肩で少し、二の腕で残りを下ろす（肩だけで大きく回すと肩の形が崩れるため）
SHOULDER_DOWN = 6
ARM_DOWN = 24


def arm_dir(side):
    """基本姿勢での腕の向き（肩→指先）"""
    sx = 1 if side == "L" else -1
    return (arm_point(1, sx) - arm_point(0, sx)).normalized()


def lowered(v, side):
    """腕を下ろしたあとの向き"""
    sx = 1 if side == "L" else -1
    deg = (SHOULDER_DOWN + ARM_DOWN) * sx
    return Quaternion(Vector(Y), math.radians(deg)) @ v


def hinge(d):
    """向き d の骨を前後に振るための軸（腕と前後方向の両方に直交）。正の角度で後ろへ"""
    return tuple(d.cross(Vector(Y)).normalized())


def arm_pose(side, swing, elbow, wrist=0.0):
    """腕の姿勢。swing: 二の腕を前へ振る角度、elbow: ひじを曲げる角度、wrist: 手首を内に曲げる角度。
    ひじ・手首は親の骨と一緒に動くので、基本姿勢の向きの軸で回せばよい"""
    sx = 1 if side == "L" else -1
    d0 = arm_dir(side)
    return {
        f"shoulder.{side}": (Y, SHOULDER_DOWN * sx),
        # 先に下ろし、下ろした向きに合わせた軸で前後に振る
        f"upper_arm.{side}": [(Y, ARM_DOWN * sx), (hinge(lowered(d0, side)), -swing)],
        f"forearm.{side}": (hinge(d0), -elbow),
        f"hand.{side}": (hinge(d0), -wrist),
    }


def key(frame, poses, hips_z=0.0):
    for p in pb:
        p.rotation_quaternion = Quaternion()
        p.location = Vector()
    for name, rots in poses.items():
        pb[name].rotation_quaternion = world_rot(name, rots)
    # 腰の上下動（hips のローカル Y は上向き）
    pb["hips"].location = Vector((0, hips_z, 0))
    for p in pb:
        p.keyframe_insert("rotation_quaternion", frame=frame)
        p.keyframe_insert("location", frame=frame)


def make_action(name, frames, fn):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    for f in range(frames + 1):
        fn(f, f / frames)
    # ループがつながるように線形補間
    for fc in _fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, act)
    rig.animation_data.action = None
    return act


def _fcurves(act):
    # Blender 4.4 以降はスロット付きの「レイヤードアクション」
    if hasattr(act, "layers") and len(act.layers):
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    yield from bag.fcurves
    else:
        yield from act.fcurves


# X 軸まわりの回転は「正 = 後ろへ」（骨が下向きのとき、+X 回転で先端が +Y = 背中側へ動く）。
# まちがえやすいので、歩きは「前へ何度」で考えて back() で変換する。
def back(deg):
    return (X, deg)


def fwd(deg):
    return (X, -deg)


THIGH_L = 0.23 * H  # 太ももの長さ（股〜ひざ）
SHIN_L = 0.17 * H  # すねの長さ（ひざ〜足首）


def leg_pose(p):
    """片脚の角度を返す。p は歩きの位相（0〜2π）。
    p = π/2 でかかとが着地（脚がいちばん前）、p = 3π/2 でつま先が離れる（脚がいちばん後ろ）。
    戻り値: (太ももを前へ振る角度, ひざを曲げる角度, 足首でつま先を下げる角度)
    """
    thigh = 24 * math.sin(p)
    # 立脚（着地〜蹴り出し）: 着地の衝撃を吸収する小さな曲げ
    stance = 12 * max(0.0, math.sin(2 * (p - math.pi / 2))) if math.pi / 2 <= p % (2 * math.pi) <= math.pi else 0.0
    # 遊脚（脚を前に運ぶ間）: つま先が地面に当たらないように曲げる。
    # 蹴り出し（p = -π/2）から曲げ始め、太ももが真下を通るころ（p ≈ -0.2）にいちばん曲がり、
    # 着地（p = π/2）までにほぼ伸ばす。山の形はなめらかな「釣り鐘」型
    d = math.atan2(math.sin(p + 0.2), math.cos(p + 0.2))  # 山の中心からのずれ（-π〜π）
    swing = 50 * 0.5 * (1 + math.cos(math.pi * d / 2.2)) if abs(d) < 2.2 else 0.0
    knee = 3 + stance + swing
    # 足首: まず足裏が地面と平行になるようにすね の傾きを打ち消し、
    # 着地の直前はつま先を上げ、蹴り出しではつま先を下げる
    level = thigh - knee
    heel_strike = -12 * max(0.0, math.cos(p - math.pi / 2)) ** 4
    push_off = 22 * max(0.0, math.cos(p - 3 * math.pi / 2 - 0.35)) ** 6
    ankle = level + heel_strike + push_off
    return thigh, knee, ankle


def leg_height(thigh, knee):
    """股から足首までの高さ（脚の傾きで短くなる）"""
    a = math.radians(thigh)
    return THIGH_L * math.cos(a) + SHIN_L * math.cos(a - math.radians(knee))


def walk(f, t):
    p = 2 * math.pi * t
    s = math.sin(p)
    poses = {}
    heights = []
    for side, ph in (("L", p), ("R", p + math.pi)):
        thigh, knee, ankle = leg_pose(ph)
        poses[f"thigh.{side}"] = fwd(thigh)
        poses[f"shin.{side}"] = back(knee)  # ひざは「すねが後ろへ」曲がる
        poses[f"foot.{side}"] = back(ankle)  # つま先を下げる = 足先が後ろ下へ
        heights.append(leg_height(thigh, knee))
    # 地面に付いている方の脚（長い方）の足首が元の高さになるよう腰を下げる
    hips_z = max(heights) - (THIGH_L + SHIN_L)
    # 腕は脚と逆に振る（左脚が前のとき右腕が前）。肩から少し遅れてついてくるように位相をずらす。
    # ひじは常に軽く曲げ、前に振ったときほど深く曲げる（後ろではほぼ伸びる）
    for side, ph in (("L", p + math.pi), ("R", p)):
        a = math.sin(ph - 0.3)
        swing = 18 * a
        elbow = 18 + 22 * max(0.0, a)
        poses.update(arm_pose(side, swing, elbow, wrist=8 + 6 * max(0.0, a)))
    poses.update({
        # 骨盤と胸を逆にひねる
        "hips": (Z, -5 * s), "spine": (Z, 3 * s), "chest": (Z, 6 * s),
        "head": (Z, -3 * s),
    })
    key(f + 1, poses, hips_z=hips_z)


def bell(p, center, width, amp):
    """位相 p が center のときに amp になり、±width で 0 になるなめらかな山"""
    d = math.atan2(math.sin(p - center), math.cos(p - center))
    return amp * 0.5 * (1 + math.cos(math.pi * d / width)) if abs(d) < width else 0.0


def run_leg_pose(p):
    """走りの片脚の角度。歩きより脚を大きく前へ出し、ひざを深く曲げる。
    p = π/2 で脚がいちばん前、その少しあとに着地。p = 3π/2 ごろに蹴り出す。"""
    thigh = 10 + 35 * math.sin(p)
    knee = (
        8
        + bell(p, -0.1, 1.9, 95)  # 遊脚: かかとをお尻の方へ引きつける
        + bell(p, math.pi / 2 + 0.9, 1.3, 35)  # 立脚: 着地の衝撃を受け止める
    )
    level = thigh - knee
    push_off = bell(p, 3 * math.pi / 2 - 0.2, 0.9, 30)  # 蹴り出しでつま先を下げる
    swing_point = bell(p, 0.0, 1.5, 15)  # 脚を運ぶ間もつま先は少し下向き
    return thigh, knee, level + push_off + swing_point


def run(f, t):
    p = 2 * math.pi * t
    s = math.sin(p)
    poses = {}
    heights = []
    for side, ph in (("L", p), ("R", p + math.pi)):
        thigh, knee, ankle = run_leg_pose(ph)
        poses[f"thigh.{side}"] = fwd(thigh)
        poses[f"shin.{side}"] = back(knee)
        poses[f"foot.{side}"] = back(ankle)
        heights.append(leg_height(thigh, knee))
    hips_z = max(heights) - (THIGH_L + SHIN_L)
    # 腕: ひじを直角近くに曲げて、大きく前後に振る
    for side, ph in (("L", p + math.pi), ("R", p)):
        a = math.sin(ph - 0.2)
        poses.update(arm_pose(side, 32 * a, 80 + 12 * a, wrist=10))
    poses.update({
        # 上体を前に傾け（上向きの骨は +X で前へ倒れる）、骨盤と胸を逆にひねる。頭は起こして前を見る
        "hips": (Z, -7 * s),
        "spine": [(X, 9), (Z, 4 * s)],
        "chest": [(X, 4), (Z, 9 * s)],
        "head": [(X, -10), (Z, -5 * s)],
    })
    key(f + 1, poses, hips_z=hips_z)


def idle(f, t):
    s = math.sin(2 * math.pi * t)
    poses = {"chest": (X, 1.5 * s), "head": (Y, 2.0 * s)}
    # 待機でも腕は体の横に下ろし、ひじを軽く曲げて呼吸に合わせて少し揺らす
    for side in ("L", "R"):
        poses.update(arm_pose(side, 2 * s, 14 + 2 * s, wrist=8))
    key(f + 1, poses, hips_z=0.004 * H * s)


make_action("Walk", FPS, walk)  # 1 秒で 2 歩
make_action("Run", 16, run)  # 約 0.67 秒で 2 歩（1 分に 180 歩）
make_action("Idle", FPS * 3, idle)  # 3 秒でゆっくり呼吸
bpy.ops.object.mode_set(mode="OBJECT")

# ---- 書き出し ---------------------------------------------------------------
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=DST,
    export_format="GLB",
    use_selection=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_skins=True,
    export_yup=True,
    export_image_format="JPEG",
    export_jpeg_quality=85,
)
bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(DST)[0] + ".blend")
print("EXPORTED", DST, flush=True)
