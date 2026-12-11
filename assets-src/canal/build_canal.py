# 金沢の用水を地図の上に立体で表すための部品を、Blender で作って GLB に書き出すスクリプト。
# 見た目は「金箔と漆喰の未来都市」: 白いパネルの壁に金のふち、翡翠色の水。
#
#   blender -b --python build_canal.py -- <出力フォルダ>
#
# 作るもの（どれも「用水の幅 = 1」の大きさで作る。ゲーム側で m に拡大する）
#   canal_segment.glb : 用水の 1 区間（長さ 1）。白いパネルの壁・金のふち・水面・川底。
#                       ゲーム（src/lib/canals3d.ts）が、地図の用水の線に沿ってこの形を曲げながら並べる
#   canal_bridge.glb  : 用水にかかる橋（ゆるいアーチの白い床、金の欄干と四隅の親柱）
#
# 模様はすべてスクリプト（numpy）で描き、上下左右でつながるようにしている。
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

# ---- 寸法（用水の幅 = 1）-----------------------------------------------------
HALF = 0.5  # 外側の半分の幅
INNER = 0.38  # 水路の内側の半分の幅（壁の厚さ 0.12）
WALL_TOP = 0.15  # 壁の高さ（地面から）
CAP_TOP = 0.185  # 金のふちの上面
CAP_OVER = 0.02  # ふちが壁からはみ出す長さ
WATER_Y = 0.075  # 水面の高さ
BED_Y = 0.01  # 川底


def G(x, y, z):
    """glTF の座標（X 右・Y 上・Z 前）を Blender の座標（X 右・Y 奥・Z 上）に直す。書き出しで元に戻る"""
    return (x, -z, y)


# ---- 模様の画像をスクリプトで描く ----------------------------------------------
# どれも上下左右でつながる（並べても継ぎ目が出ない）ように、区切りや波は 1 枚の中で整数回くり返す。
# 画像の横（u）は壁の高さ方向、縦（v）は用水の長さ方向（ゲーム側で 1 枚を 2.5 回くり返して貼る）


def hex_rgb(h):
    """#rrggbb（画面の色）を Blender の色（リニア）に"""
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def srgb(h):
    return np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def save_png(name, col):
    """col: (縦, 横, 3) の 0〜1 の色（画面の色）を PNG に保存する"""
    size_v, size_u = col.shape[:2]
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((size_v, size_u, 1))], axis=-1)
    img = bpy.data.images.new(name, size_u, size_v)
    # Blender の画像は下の行から並ぶので、上下を反転して入れる
    img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    path = os.path.join(TEX_DIR, name + ".png")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print("TEXTURE", path, flush=True)
    return path


def grid(size):
    u = (np.arange(size) + 0.5) / size
    return np.meshgrid(u, u)  # U（横）, V（縦）


def lines(t, count, width):
    """0〜1 の t に、count 本の等間隔の線（幅 width）があるところを 1 にする"""
    f = (t * count) % 1
    return ((f < width) | (f > 1 - width)).astype(float)


def panel_png(size=512):
    """壁: 漆喰のような白いパネル。目地の線と、壁の上の方に用水の翡翠色の細い帯"""
    U, V = grid(size)
    rng = np.random.default_rng(7)
    # パネルごとに、ほんの少し明るさを変える（横 2 × 縦 2 枚）
    shade = rng.uniform(-0.03, 0.03, (2, 2))
    base = srgb("#eef0eb") + shade[(V * 2).astype(int) % 2, (U * 2).astype(int) % 2][..., None]
    seam = np.maximum(lines(U, 2, 0.006), lines(V, 2, 0.004))
    col = base * (1 - seam[..., None]) + srgb("#8c9590") * seam[..., None]
    band = ((U > 0.27) & (U < 0.29)).astype(float)
    col = col * (1 - band[..., None]) + srgb("#13b3a1") * band[..., None]
    return save_png("panel", col)


def white_png(size=256):
    """橋の床: 白いパネル。横 4 枚 × 縦 4 枚の目地"""
    U, V = grid(size)
    rng = np.random.default_rng(11)
    grain = rng.normal(0, 0.012, (size, size))
    base = srgb("#f2f3ef") + grain[..., None]
    seam = np.maximum(lines(U, 4, 0.008), lines(V, 4, 0.008))
    col = base * (1 - seam[..., None]) + srgb("#9aa29d") * seam[..., None]
    return save_png("white", col)


def gold_png(size=128):
    """壁のふち・欄干: 金箔を思わせる金。長さ方向に細いすじ（磨いた金属の感じ）"""
    U, V = grid(size)
    rng = np.random.default_rng(5)
    streak = rng.normal(0, 1, size)  # 横の位置ごとに明るさを変えると、縦のすじになる
    streak = np.convolve(np.tile(streak, 3), np.ones(5) / 5, mode="same")[size : 2 * size]
    t = np.clip(0.5 + 0.18 * streak[None, :] + 0 * V, 0, 1)
    col = srgb("#a9791a") + (srgb("#e9c35a") - srgb("#a9791a")) * t[..., None]
    return save_png("gold", col)


def water_png(size=256):
    """水面: 岸ぎわは明るい翡翠色、まん中は深い緑青。流れの向き（縦）に伸びた光のすじ。縦につながる"""
    U, V = grid(size)  # V が流れの向き
    across = np.abs(U - 0.5) * 2  # 0 = まん中、1 = 岸
    deep, shore = srgb("#0a7d71"), srgb("#45c7b3")
    base = deep + (shore - deep) * (across**2)[..., None]
    wave = np.zeros_like(U)
    rng = np.random.default_rng(3)
    for _ in range(7):
        k = rng.integers(1, 4)
        f = rng.uniform(4, 10)
        ph = rng.uniform(0, 2 * np.pi)
        wave += np.sin(2 * np.pi * (k * V + 0.08 * np.sin(2 * np.pi * f * U + ph)) + f * U * 3)
    wave /= 7
    hi = np.clip((wave - 0.35) / 0.25, 0, 1) * 0.5
    return save_png("water", base + (1 - base) * hi[..., None])


panel_path = panel_png()
white_path = white_png()
gold_path = gold_png()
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


# 材質の名前はゲーム側（src/lib/canals3d.ts）が見分けに使うので変えない
M_STONE = material("Stone", panel_path)  # 壁（白いパネル）
M_COPING = material("Coping", gold_path)  # 壁の上のふち（金）
M_WATER = material("Water", water_path)
M_BED = material("Bed", color="#0a4a44")
M_BRIDGE = material("BridgeStone", white_path)  # 橋の床（白）
M_RAIL = material("BridgeRail", gold_path)  # 欄干・親柱（金）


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
    # 壁（内側の面と外側の面）。内側は水面より下も見えるように川底まで
    seg.box_strip(lo, hi, 0.0, WALL_TOP, 0, 1, M_STONE, faces=("xmax" if s < 0 else "xmin", "xmin" if s < 0 else "xmax"))
    # 金のふち（壁の上にのせる。少し外へはみ出す）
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
