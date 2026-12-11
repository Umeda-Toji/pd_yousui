# 神社・お寺・学校などの 3D モデルを、Blender で形から組み立てて GLB に書き出すスクリプト。
# 見た目は地図と同じ「金箔と漆喰の未来都市・金沢」: 白い外壁、金の屋根やふち、翡翠色の灯り、臙脂の差し色。
# どの種類か遠くからでもわかるよう、鳥居・五重塔・時計塔・赤十字・回転灯・〒 など、その施設の目印を必ず入れる。
#
#   blender -b --python build_landmarks.py -- <出力フォルダ>
#
# 出力: <出力フォルダ>/<種類>.glb（底が原点、敷地の長い辺 = 1 の大きさ。ゲーム側で m に拡大する）
# 寸法は m で考えて作り、最後に大きさをそろえる。Blender の座標は X 右・Y 奥・Z 上で、正面は -Y 側
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(argv[0])
os.makedirs(OUT, exist_ok=True)


def hex_rgb(h):
    """#rrggbb（画面の色）を Blender の色（リニア）に"""
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# 材質の名前が「Light」で始まるものは、ゲーム側で光の計算をせずに描く（自分で光って見える）
PALETTE = {
    "Shell": "#eef0eb",  # 外壁（漆喰の白）
    "Trim": "#9aa29d",  # 土台・ひさし（灰色）
    "Gold": "#c99a2e",  # 屋根・ふち（金箔）
    "Glass": "#24433f",  # 窓（緑がかった濃いガラス）
    "Enji": "#b3264a",  # 鳥居・赤十字・〒（臙脂）
    "LightJade": "#3fe0c8",  # 灯り（翡翠色）
    "LightEnji": "#ff5a7e",  # 回転灯
}
MATS = {}


def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (*hex_rgb(PALETTE[name]), 1)
        bsdf.inputs["Roughness"].default_value = 0.6
        MATS[name] = m
    return MATS[name]


def finish_part(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(mat(material))
    return obj


def box(x, y, z0, sx, sy, sz, material):
    """底の中心 (x, y, z0)、大きさ sx × sy × sz の箱"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z0 + sz / 2), scale=(sx, sy, sz))
    return finish_part(bpy.context.active_object, material)


def cyl(x, y, z0, r, h, material, seg=24, r_top=None, axis="Z"):
    """円柱（r_top を渡すと先細りの円すい台）。axis="Y" なら正面を向いた円板・円柱になる"""
    r2 = r if r_top is None else r_top
    if axis == "Z":
        bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r2, depth=h, location=(x, y, z0 + h / 2))
    else:  # 正面向き。(x, y) は中心、z0 は中心の高さ、h は奥行き
        bpy.ops.mesh.primitive_cone_add(
            vertices=seg, radius1=r, radius2=r2, depth=h, location=(x, y, z0), rotation=(math.pi / 2, 0, 0)
        )
    return finish_part(bpy.context.active_object, material)


def hip_roof(x, y, z0, sx, sy, h, material, top=0.0):
    """寄棟（四方に流れる屋根）。top は頂上の平らな部分の割合（0 でとがる）"""
    bpy.ops.mesh.primitive_cone_add(
        vertices=4, radius1=math.sqrt(0.5), radius2=math.sqrt(0.5) * top, depth=1,
        location=(x, y, z0 + h / 2), rotation=(0, 0, math.pi / 4),
    )
    o = bpy.context.active_object
    o.scale = (sx, sy, h)
    return finish_part(o, material)


def gable_roof(x, y, z0, sx, sy, h, material):
    """切妻（棟が左右＝X 方向にのびる三角の屋根）"""
    me = bpy.data.meshes.new("gable")
    hx, hy = sx / 2, sy / 2
    v = [(-hx, -hy, 0), (hx, -hy, 0), (hx, hy, 0), (-hx, hy, 0), (-hx, 0, h), (hx, 0, h)]
    f = [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    me.from_pydata(v, [], f)
    me.update()
    o = bpy.data.objects.new("gable", me)
    o.location = (x, y, z0)
    bpy.context.scene.collection.objects.link(o)
    return finish_part(o, material)


def roof_rim(x, y, z, sx, sy):
    """平らな屋上: 金のふち（内側は白）と、その下に翡翠色の灯りの細い帯"""
    box(x, y, z - 0.35, sx + 0.1, sy + 0.1, 0.3, "LightJade")
    box(x, y, z, sx + 0.5, sy + 0.5, 0.45, "Gold")
    box(x, y, z + 0.45, sx - 0.6, sy - 0.6, 0.06, "Shell")


def export(kind):
    """組み立てた部品を 1 つにまとめ、底を原点・敷地の長い辺を 1 にそろえて GLB に書き出す"""
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = kind
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    co = [obj.matrix_world @ v.co for v in obj.data.vertices]
    lo = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    hi = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    s = 1.0 / max(hi.x - lo.x, hi.y - lo.y)
    for v in obj.data.vertices:
        v.co = Vector(((v.co.x - (lo.x + hi.x) / 2) * s, (v.co.y - (lo.y + hi.y) / 2) * s, (v.co.z - lo.z) * s))
    # 平らな面で陰影をつける（角ばった構造物らしく見える）
    for p in obj.data.polygons:
        p.use_smooth = False
    path = os.path.join(OUT, kind + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True)
    print("EXPORTED", path, os.path.getsize(path), "bytes", len(obj.data.polygons), "faces", flush=True)
    bpy.ops.object.delete()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


# ---- 神社: 臙脂の鳥居と、金の屋根の社殿。棟に翡翠色の灯り ------------------------------
def shrine():
    box(0, 2, 0, 16, 12, 0.6, "Trim")  # 基壇
    box(0, 4.5, 0.6, 9, 6, 4.2, "Shell")  # 社殿
    box(0, 1.45, 1.6, 7.6, 0.2, 1.4, "Glass")  # 正面の窓
    box(0, 0.6, 0.6, 4, 1.6, 0.3, "Trim")  # 階段の前
    gable_roof(0, 4.5, 4.8, 11.5, 8.8, 3.0, "Gold")
    box(0, 4.5, 7.75, 11.2, 0.35, 0.3, "LightJade")  # 棟の灯り
    # 鳥居
    for sx in (-1, 1):
        cyl(sx * 3.2, -3.5, 0.6, 0.38, 5.8, "Enji", seg=16)
        cyl(sx * 3.2, -3.5, 0.6, 0.55, 0.5, "Trim", seg=16)  # 柱の根元
    box(0, -3.5, 5.0, 7.8, 0.45, 0.45, "Enji")  # 貫
    box(0, -3.5, 6.4, 9.6, 0.9, 0.55, "Gold")  # 笠木
    box(0, -3.5, 6.1, 8.6, 0.6, 0.3, "Enji")
    box(0, -3.75, 5.55, 1.0, 0.15, 0.7, "LightJade")  # 額（扁額）


# ---- お寺: 金の屋根が重なる三重塔。てっぺんに相輪と灯り --------------------------------
def temple():
    box(0, 0, 0, 14, 14, 1.0, "Trim")  # 基壇
    z = 1.0
    for i in range(3):
        s = 7.0 - 1.4 * i
        box(0, 0, z, s, s, 2.8, "Shell")
        box(0, -s / 2 - 0.02, z + 0.8, s * 0.7, 0.1, 1.2, "Glass")
        z += 2.8
        hip_roof(0, 0, z, s + 4.2, s + 4.2, 1.2, "Gold", top=0.45)
        box(0, 0, z - 0.25, s + 4.0, s + 4.0, 0.25, "LightJade")  # 軒下の灯り
        z += 1.2
    cyl(0, 0, z, 0.3, 5.5, "Gold", seg=12)  # 相輪の芯
    for k in range(5):
        cyl(0, 0, z + 1.0 + k * 0.75, 0.75 - k * 0.08, 0.18, "Gold", seg=16)
    cyl(0, 0, z + 5.5, 0.5, 0.8, "LightJade", seg=12, r_top=0.05)


# ---- 学校: 横に長い校舎と、金の文字盤の時計塔 -------------------------------------------
def school():
    box(0, 0, 0, 30, 10, 8, "Shell")
    for z in (1.8, 5.0):
        box(0, 0, z, 29.6, 10.2, 1.3, "Glass")  # 窓の帯（前後両方の面に見える）
    roof_rim(0, 0, 8, 30, 10)
    box(0, -2.5, 0, 5.2, 5.2, 13.5, "Shell")  # 時計塔
    box(0, -2.5, 13.5, 5.8, 5.8, 0.4, "Gold")
    hip_roof(0, -2.5, 13.9, 5.8, 5.8, 2.4, "Gold")
    cyl(0, -5.25, 11.3, 1.7, 0.3, "Gold", seg=32, axis="Y")  # 文字盤
    cyl(0, -5.45, 11.3, 0.35, 0.2, "LightJade", seg=16, axis="Y")
    box(0, -5.5, 11.3, 0.18, 0.12, 1.3, "Glass")  # 長針
    box(0.45, -5.5, 11.3, 0.9, 0.12, 0.18, "Glass")  # 短針
    box(0, -6.6, 3.2, 7, 2.6, 0.35, "Trim")  # 玄関のひさし
    box(0, -5.1, 0, 4, 0.2, 3.0, "Glass")  # 玄関


# ---- 幼稚園: 丸い園舎とドーム。色とりどりの丸窓と旗 -------------------------------------
def kindergarten():
    cyl(0, 0, 0, 7, 3.6, "Shell", seg=32)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=12, radius=6.6, location=(0, 0, 3.4))
    o = bpy.context.active_object
    o.scale = (1, 1, 0.55)
    finish_part(o, "Shell")
    cyl(0, 0, 3.4, 7.25, 0.35, "Gold", seg=32)  # 屋根のふち
    colors = ["Enji", "Gold", "LightJade"]
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 8
        x, y = 7.0 * math.cos(a), 7.0 * math.sin(a)
        cyl(x, y, 1.8, 0.85, 0.3, colors[k % 3], seg=20, axis="Y")
        bpy.context.active_object.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
    cyl(0, 0, 7.0, 0.12, 4.0, "Trim", seg=8)  # 旗ざお
    box(0.9, 0, 10.0, 1.8, 0.12, 1.1, "Enji")  # 旗
    cyl(0, 0, 11.0, 0.3, 0.4, "LightJade", seg=12)


# ---- 病院: 高い病棟と低い外来棟。正面に臙脂の十字 ---------------------------------------
def hospital():
    box(0, 2, 0, 22, 10, 6, "Shell")  # 外来棟
    box(0, 2, 2.2, 22.2, 10.2, 1.4, "Glass")
    roof_rim(0, 2, 6, 22, 10)
    box(-3, 1, 0, 12, 10, 18, "Shell")  # 病棟
    for z in (7.5, 10.5, 13.5):
        box(-3, 1, z, 12.2, 10.2, 1.2, "Glass")
    roof_rim(-3, 1, 18, 12, 10)
    # 正面の十字（白い台の上に臙脂の十字）
    box(-3, -4.12, 14.6, 5.2, 0.2, 5.2, "Shell")
    box(-3, -4.3, 15.2, 1.4, 0.2, 4.0, "Enji")
    box(-3, -4.3, 16.5, 4.0, 0.2, 1.4, "Enji")
    cyl(-3, 1, 18.45, 3.5, 0.2, "Trim", seg=32)  # 屋上のヘリポート
    box(5, -3.4, 2.4, 7, 2.4, 0.35, "Trim")  # 玄関のひさし


# ---- 交番: 小さな建物。屋根の上に臙脂の回転灯と、翡翠色の灯りのアンテナ -----------------
def police():
    box(0, 0, 0, 9, 8, 4.6, "Shell")
    box(0, -4.02, 0, 3.4, 0.2, 2.8, "Glass")  # 入口
    box(0, 0, 3.4, 9.2, 8.2, 0.5, "Glass")  # 窓の帯
    roof_rim(0, 0, 4.6, 9, 8)
    box(0, -4.6, 3.0, 5, 1.6, 0.3, "Trim")  # ひさし
    cyl(0, -4.2, 2.0, 0.9, 0.2, "Gold", seg=24, axis="Y")  # 正面の紋章
    cyl(0, 0, 5.0, 1.1, 0.6, "Trim", seg=20)
    cyl(0, 0, 5.6, 0.85, 0.9, "LightEnji", seg=20, r_top=0.6)  # 回転灯
    cyl(3, 2.5, 5.0, 0.1, 4.5, "Trim", seg=8)  # アンテナ
    cyl(3, 2.5, 9.5, 0.3, 0.4, "LightJade", seg=10)


# ---- 郵便局: 臙脂の帯の建物。前に〒の看板とポスト ---------------------------------------
def post_office():
    box(0, 1, 0, 13, 9, 5.6, "Shell")
    box(0, 1, 4.2, 13.2, 9.2, 1.0, "Enji")  # 臙脂の帯
    roof_rim(0, 1, 5.6, 13, 9)
    box(0, -3.52, 0, 5, 0.2, 2.8, "Glass")  # 入口
    box(-2.5, -3.52, 1.6, 2.0, 0.2, 1.2, "Glass")
    # 〒 の看板（臙脂の板に白い〒）
    cyl(4.6, -5.2, 0, 0.12, 3.2, "Trim", seg=8)
    box(4.6, -5.2, 3.2, 2.6, 0.3, 2.6, "Enji")
    box(4.6, -5.4, 5.05, 1.8, 0.1, 0.28, "Shell")
    box(4.6, -5.4, 4.45, 1.8, 0.1, 0.28, "Shell")
    box(4.6, -5.4, 3.5, 0.28, 0.1, 1.0, "Shell")
    # ポスト
    cyl(-4.5, -5.0, 0, 0.55, 1.5, "Enji", seg=16)
    cyl(-4.5, -5.0, 1.5, 0.6, 0.25, "Gold", seg=16)


BUILDERS = {
    "shrine": shrine,
    "temple": temple,
    "school": school,
    "kindergarten": kindergarten,
    "hospital": hospital,
    "police": police,
    "post_office": post_office,
}

for kind, build in BUILDERS.items():
    reset()
    build()
    export(kind)
print("ALL_DONE", flush=True)
