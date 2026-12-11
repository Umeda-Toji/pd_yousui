# 金沢の用水（石垣の水路）を地図の上に立体で表すための部品を、Blender で作って GLB に書き出すスクリプト。
#
#   blender -b --python build_canal.py -- <出力フォルダ>
#
# 作るもの（どれも「用水の幅 = 1」の大きさで作る。ゲーム側で m に拡大する）
#   canal_segment.glb : 用水の 1 区間（長さ 1）。石垣の壁・笠石（壁の上の石）・水面・川底。
#                       ゲーム（src/lib/canals3d.ts）が、地図の用水の線に沿ってこの形を曲げながら並べる
#   canal_bridge.glb  : 用水にかかる石の橋（ゆるいアーチと低い欄干、四隅の親柱）
#
# 模様（石垣・御影石）は Blender のノードで作り、画像に焼き付けて（ベイクして）使う。
# 画像は上下左右でつながる（タイル状に並べても継ぎ目が出ない）ように、4 次元のノイズで作る。
# 水面の模様はスクリプトで描く（流れる向き＝縦方向に、つながるように）。
import math
import os
import sys

import bmesh
import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(argv[0])
# 焼いた模様の画像（GLB の中にも入るので、ゲームの公開フォルダには置かない）
TEX_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tex")
os.makedirs(TEX_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 1
scene.cycles.device = "CPU"

# ---- 寸法（用水の幅 = 1）-----------------------------------------------------
HALF = 0.5  # 外側の半分の幅
INNER = 0.38  # 水路の内側の半分の幅（壁の厚さ 0.12）
WALL_TOP = 0.15  # 石垣の高さ（地面から）
CAP_TOP = 0.185  # 笠石の上面
CAP_OVER = 0.02  # 笠石が壁からはみ出す長さ
WATER_Y = 0.075  # 水面の高さ
BED_Y = 0.01  # 川底


def G(x, y, z):
    """glTF の座標（X 右・Y 上・Z 前）を Blender の座標（X 右・Y 奥・Z 上）に直す。書き出しで元に戻る"""
    return (x, -z, y)


# ---- 模様を作って画像に焼く -------------------------------------------------
def torus_coords(nt, radius):
    """UV（0〜1）を 4 次元の円筒に巻きつけた座標。これでノイズを作ると上下左右がつながる"""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["UV"], sep.inputs[0])
    outs = []
    for axis in ("X", "Y"):
        ang = nt.nodes.new("ShaderNodeMath")
        ang.operation = "MULTIPLY"
        ang.inputs[1].default_value = 2 * math.pi
        nt.links.new(sep.outputs[axis], ang.inputs[0])
        for op in ("COSINE", "SINE"):
            m = nt.nodes.new("ShaderNodeMath")
            m.operation = op
            nt.links.new(ang.outputs[0], m.inputs[0])
            r = nt.nodes.new("ShaderNodeMath")
            r.operation = "MULTIPLY"
            r.inputs[1].default_value = radius
            nt.links.new(m.outputs[0], r.inputs[0])
            outs.append(r.outputs[0])
    vec = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(outs[0], vec.inputs["X"])
    nt.links.new(outs[1], vec.inputs["Y"])
    nt.links.new(outs[2], vec.inputs["Z"])
    return vec.outputs[0], outs[3]  # (x, y, z) と w


def ramp(nt, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) > len(stops):
        els.remove(els[-1])
    while len(els) < len(stops):
        els.new(0.5)
    for el, (pos, col) in zip(els, stops):
        el.position = pos
        el.color = (*hex_rgb(col), 1.0)
    return r


def hex_rgb(h):
    """#rrggbb（画面の色）を Blender の色（リニア）に"""
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def bake(name, size, build):
    """build(nt) が返す色を、size×size の画像に焼き付けて PNG に保存する"""
    img = bpy.data.images.new(name, size, size)
    mat = bpy.data.materials.new("bake_" + name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    color = build(nt)
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(color, emit.inputs["Color"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(emit.outputs[0], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.nodes.active = tex

    bpy.ops.mesh.primitive_plane_add(size=1)
    plane = bpy.context.active_object
    plane.data.materials.append(mat)
    bpy.ops.object.bake(type="EMIT", margin=0)
    path = os.path.join(TEX_DIR, name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.objects.remove(plane)
    bpy.data.materials.remove(mat)
    bpy.data.images.remove(img)
    print("BAKED", path, flush=True)
    return path


def stone_wall(nt):
    """石垣: 大きさのそろわない石を積んだ模様。石ごとに少し色を変え、すき間は暗く"""
    vec, w = torus_coords(nt, 0.75)
    cell = nt.nodes.new("ShaderNodeTexVoronoi")
    cell.voronoi_dimensions = "4D"
    cell.inputs["Scale"].default_value = 1.0
    cell.inputs["Randomness"].default_value = 0.85
    nt.links.new(vec, cell.inputs["Vector"])
    nt.links.new(w, cell.inputs["W"])
    edge = nt.nodes.new("ShaderNodeTexVoronoi")
    edge.voronoi_dimensions = "4D"
    edge.feature = "DISTANCE_TO_EDGE"
    edge.inputs["Scale"].default_value = 1.0
    edge.inputs["Randomness"].default_value = 0.85
    nt.links.new(vec, edge.inputs["Vector"])
    nt.links.new(w, edge.inputs["W"])
    # 石ごとの色（灰色〜赤みのある茶色。金沢の戸室石のような色合い）
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(cell.outputs["Color"], sep.inputs[0])
    tint = ramp(nt, [(0.0, "#8f8a80"), (0.35, "#a59d8f"), (0.65, "#9a8577"), (1.0, "#7f8285")])
    nt.links.new(sep.outputs[0], tint.inputs[0])
    # 石の表面のざらつき
    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.noise_dimensions = "4D"
    grain.inputs["Scale"].default_value = 6.0
    grain.inputs["Detail"].default_value = 6.0
    nt.links.new(vec, grain.inputs["Vector"])
    nt.links.new(w, grain.inputs["W"])
    grain_r = ramp(nt, [(0.3, "#bdbdbd"), (0.7, "#ffffff")])
    nt.links.new(grain.outputs["Fac"], grain_r.inputs[0])
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(tint.outputs["Color"], mul.inputs["A"])
    nt.links.new(grain_r.outputs["Color"], mul.inputs["B"])
    # すき間（目地）
    joint = ramp(nt, [(0.0, "#000000"), (0.05, "#ffffff")])
    nt.links.new(edge.outputs["Distance"], joint.inputs[0])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(joint.outputs["Color"], mix.inputs["Factor"])
    mix.inputs["A"].default_value = (*hex_rgb("#4a4640"), 1)
    nt.links.new(mul.outputs["Result"], mix.inputs["B"])
    return mix.outputs["Result"]


def granite(nt):
    """笠石・橋の御影石: 明るい灰色に細かい粒"""
    vec, w = torus_coords(nt, 1.0)
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.noise_dimensions = "4D"
    n.inputs["Scale"].default_value = 12.0
    n.inputs["Detail"].default_value = 8.0
    nt.links.new(vec, n.inputs["Vector"])
    nt.links.new(w, n.inputs["W"])
    r = ramp(nt, [(0.35, "#b9b4aa"), (0.5, "#d8d3c8"), (0.65, "#e8e4da")])
    nt.links.new(n.outputs["Fac"], r.inputs[0])
    return r.outputs["Color"]


def water_png(size=256):
    """水面: 岸ぎわは明るく、まん中は深い青。流れの向き（縦）に伸びた光のすじ。縦につながる"""
    u = (np.arange(size) + 0.5) / size
    v = (np.arange(size) + 0.5) / size
    U, V = np.meshgrid(u, v)  # V が流れの向き
    across = np.abs(U - 0.5) * 2  # 0 = まん中、1 = 岸
    deep = np.array([0x22, 0x8f, 0xd8]) / 255
    shore = np.array([0x6f, 0xd8, 0xff]) / 255
    base = deep + (shore - deep) * (across**2)[..., None]
    # 光のすじ（縦方向に整数回くり返す波なので、上下がつながる）
    wave = np.zeros_like(U)
    rng = np.random.default_rng(3)
    for _ in range(7):
        k = rng.integers(1, 4)
        f = rng.uniform(4, 10)
        ph = rng.uniform(0, 2 * np.pi)
        wave += np.sin(2 * np.pi * (k * V + 0.08 * np.sin(2 * np.pi * f * U + ph)) + f * U * 3)
    wave /= 7
    hi = np.clip((wave - 0.35) / 0.25, 0, 1) * 0.55
    col = base + (1 - base) * hi[..., None]
    rgba = np.concatenate([col, np.ones_like(U)[..., None]], axis=-1).astype(np.float32)
    img = bpy.data.images.new("water", size, size)
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(TEX_DIR, "water.png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    return path


stone_path = bake("stone", 512, stone_wall)
granite_path = bake("granite", 256, granite)
water_path = water_png()


# ---- 書き出し用の材質 -------------------------------------------------------
def material(name, image_path=None, color=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.9
    if image_path:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image_path)
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if color:
        bsdf.inputs["Base Color"].default_value = (*hex_rgb(color), 1)
    return mat


M_STONE = material("Stone", stone_path)
M_COPING = material("Coping", granite_path)
M_WATER = material("Water", water_path)
M_BED = material("Bed", color="#3d6f7c")
M_BRIDGE = material("BridgeStone", granite_path)
M_RAIL = material("BridgeRail", granite_path, None)


# ---- 形を作る道具 -----------------------------------------------------------
class Builder:
    def __init__(self, name, mats):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.name = name
        self.mats = mats

    def quad(self, pts, uvs, mat):
        """四角形（glTF 座標の 4 点、反時計回りが表）を 1 枚足す"""
        vs = [self.bm.verts.new(G(*p)) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = self.mats.index(mat)
        f.smooth = False
        for loop, uv in zip(f.loops, uvs):
            loop[self.uv].uv = uv
        return f

    def box_strip(self, x0, x1, y0, y1, z0, z1, mat, faces=("top", "in", "out"), uscale=1.0):
        """長さ方向（z）にのびる箱の、指定した面だけを作る。UV の v は z（長さ）そのまま"""
        if "top" in faces:
            self.quad([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
                      [(x0 * uscale, z1), (x1 * uscale, z1), (x1 * uscale, z0), (x0 * uscale, z0)], mat)
        if "xmax" in faces:
            self.quad([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
                      [(y0 * uscale, z1), (y0 * uscale, z0), (y1 * uscale, z0), (y1 * uscale, z1)], mat)
        if "xmin" in faces:
            self.quad([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
                      [(y0 * uscale, z0), (y0 * uscale, z1), (y1 * uscale, z1), (y1 * uscale, z0)], mat)

    def finish(self):
        # 面の表裏はそろえていない。ゲーム側で両面とも描く（DoubleSide）
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        obj = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(obj)
        return obj


def export(obj, filename):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    path = os.path.join(OUT, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_normals=True,
        export_image_format="AUTO",
    )
    print("EXPORTED", path, os.path.getsize(path), "bytes", flush=True)


# ---- 用水の 1 区間 ------------------------------------------------------------
# z = 0 〜 1 が長さ方向（地図の線の向き＝水の流れる向き）。
# ゲーム側で UV の v を「何 m 進んだか」に置きかえるので、ここでは v = z にしておく
seg = Builder("CanalSegment", [M_STONE, M_COPING, M_WATER, M_BED])
for s in (-1, 1):
    xo, xi = s * HALF, s * INNER
    lo, hi = min(xo, xi), max(xo, xi)
    # 石垣（内側の面と外側の面）。内側は水面より下も見えるように川底まで
    seg.box_strip(lo, hi, 0.0, WALL_TOP, 0, 1, M_STONE, faces=("xmax" if s < 0 else "xmin", "xmin" if s < 0 else "xmax"))
    # 笠石（壁の上にのせる平たい石。少し外へはみ出す）
    clo, chi = (lo - CAP_OVER, hi + CAP_OVER)
    seg.box_strip(clo, chi, WALL_TOP, CAP_TOP, 0, 1, M_COPING, faces=("top", "xmin", "xmax"))
# 水面と川底
seg.quad([(-INNER, WATER_Y, 1), (INNER, WATER_Y, 1), (INNER, WATER_Y, 0), (-INNER, WATER_Y, 0)],
         [(0, 1), (1, 1), (1, 0), (0, 0)], M_WATER)
seg.quad([(-INNER, BED_Y, 1), (INNER, BED_Y, 1), (INNER, BED_Y, 0), (-INNER, BED_Y, 0)],
         [(0, 1), (1, 1), (1, 0), (0, 0)], M_BED)
export(seg.finish(), "canal_segment.glb")

# ---- 石の橋 -------------------------------------------------------------------
# x = -0.5 〜 0.5 が橋の幅（道の幅）、z = -0.5 〜 0.5 が渡る向き（用水をまたぐ長さ）。
# 高さ（y）は用水の幅 = 1 の単位。両端は地面（0）に下り、まん中が少し高いアーチ
br = Builder("CanalBridge", [M_BRIDGE, M_RAIL])
N = 12
DECK_END, DECK_MID, THICK = 0.02, 0.24, 0.05
RAIL_W, RAIL_H = 0.07, 0.07


def deck_y(z):
    t = math.cos(math.pi * z)  # 端 0、まん中 1
    return DECK_END + (DECK_MID - DECK_END) * t ** 0.6


for i in range(N):
    z0, z1 = -0.5 + i / N, -0.5 + (i + 1) / N
    y0, y1 = deck_y(z0), deck_y(z1)
    # 橋の上面（道）と裏面
    br.quad([(-0.5, y1, z1), (0.5, y1, z1), (0.5, y0, z0), (-0.5, y0, z0)],
            [(-0.5, z1), (0.5, z1), (0.5, z0), (-0.5, z0)], M_BRIDGE)
    br.quad([(-0.5, y0 - THICK, z0), (0.5, y0 - THICK, z0), (0.5, y1 - THICK, z1), (-0.5, y1 - THICK, z1)],
            [(-0.5, z0), (0.5, z0), (0.5, z1), (-0.5, z1)], M_BRIDGE)
    for s in (-1, 1):
        xo, xi = s * 0.5, s * (0.5 - RAIL_W)
        # 橋の横の面（厚み）
        if s < 0:
            br.quad([(xo, y0 - THICK, z0), (xo, y1 - THICK, z1), (xo, y1 + RAIL_H, z1), (xo, y0 + RAIL_H, z0)],
                    [(y0, z0), (y1, z1), (y1 + 0.1, z1), (y0 + 0.1, z0)], M_RAIL)
        else:
            br.quad([(xo, y1 - THICK, z1), (xo, y0 - THICK, z0), (xo, y0 + RAIL_H, z0), (xo, y1 + RAIL_H, z1)],
                    [(y1, z1), (y0, z0), (y0 + 0.1, z0), (y1 + 0.1, z1)], M_RAIL)
        # 欄干（低い石の手すり）の上面と内側の面
        lo, hi = min(xo, xi), max(xo, xi)
        br.quad([(lo, y1 + RAIL_H, z1), (hi, y1 + RAIL_H, z1), (hi, y0 + RAIL_H, z0), (lo, y0 + RAIL_H, z0)],
                [(lo, z1), (hi, z1), (hi, z0), (lo, z0)], M_RAIL)
        if s < 0:
            br.quad([(xi, y1, z1), (xi, y0, z0), (xi, y0 + RAIL_H, z0), (xi, y1 + RAIL_H, z1)],
                    [(y1, z1), (y0, z0), (y0 + 0.1, z0), (y1 + 0.1, z1)], M_RAIL)
        else:
            br.quad([(xi, y0, z0), (xi, y1, z1), (xi, y1 + RAIL_H, z1), (xi, y0 + RAIL_H, z0)],
                    [(y0, z0), (y1, z1), (y1 + 0.1, z1), (y0 + 0.1, z0)], M_RAIL)

# 四隅の親柱（太めの角柱。頭を少しすぼめる）
POST, POST_H = 0.1, 0.2
for sx in (-1, 1):
    for sz in (-1, 1):
        cx, cz = sx * (0.5 - POST / 2), sz * (0.5 - POST / 2)
        y0 = 0.0
        y1 = deck_y(cz) + POST_H
        h = POST / 2
        corners = [(cx - h, cz - h), (cx + h, cz - h), (cx + h, cz + h), (cx - h, cz + h)]
        for k in range(4):
            (ax, az), (bx, bz) = corners[k], corners[(k + 1) % 4]
            br.quad([(ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)],
                    [(0, y0), (0.3, y0), (0.3, y1), (0, y1)], M_RAIL)
        # 頭（ピラミッド形）
        top = br.bm.verts.new(G(cx, y1 + 0.06, cz))
        ring = [br.bm.verts.new(G(x, y1, z)) for x, z in corners]
        for k in range(4):
            f = br.bm.faces.new([ring[k], ring[(k + 1) % 4], top])
            f.material_index = 1
            for loop, uv in zip(f.loops, [(0, 0), (0.3, 0), (0.15, 0.2)]):
                loop[br.uv].uv = uv
export(br.finish(), "canal_bridge.glb")
print("ALL_DONE", flush=True)
