# 主人公キャラクター（3D モデル）の作り方

ゲームで使う完成品は `public/models/explorer.glb`（約 3.4MB）です。

- 身長 1.4m、足元が原点、正面は +Z（glTF の向き）
- ポリゴン数は約 2 万、テクスチャは 512px の JPEG 1 枚
- 骨は 19 本（hips / spine / chest / neck / head、左右の肩・腕・手・脚・足）
- アニメーションは 3 つ（どれもその場で足踏みする。移動はゲーム側で行う）
  - `Walk`: 1 秒で 2 歩
  - `Run`: 約 0.67 秒で 2 歩（1 分に 180 歩）
  - `Idle`: 3 秒周期の呼吸
- ゲームでは移動の速さで切り替える（秒速 2.5m を超えたら走り、2.0m を下回ったら歩き。`src/lib/character3d.ts`）

## ファイル

| ファイル | 内容 |
|---|---|
| `ref_front_original.png` | もらった元の正面画像（色が薄い） |
| `ref_front.png` | 元画像のコントラストを戻したもの（3D 生成に使った画像） |
| `gen/explorer.obj` ほか | Hunyuan3D-2.1 が作った骨なしのモデルとテクスチャ |
| `rig_walk.py` | 骨・ウェイト・アニメーションを付けて GLB に書き出す Blender スクリプト |
| `render_preview.py` | 確認用に正面・横・後ろやアニメのコマを 1 枚に描画する Blender スクリプト |

## 作り直す手順

1. SSH 先（dgx-spark1）で 3D を生成する

   ```
   cd ~/hunyuan3d
   venv/bin/python gen3d.py out/explorer out/explorer_in/explorer.png
   ```

   約 2〜3 分かかります。`out/explorer/` の `explorer.obj` `explorer.mtl` `explorer.jpg` を `gen/` にコピーします。
   `explorer.mtl` の `map_Pm` と `map_Pr` の行は消します（アニメ調なので金属感を使わない）。

2. この PC の Blender で骨とアニメーションを付ける（パスは絶対パスで渡す）

   ```
   blender -b --python rig_walk.py -- C:/dev/pd_yousui/assets-src/character/gen/explorer.obj C:/dev/pd_yousui/public/models/explorer.glb 1.4 20000
   ```

3. 見た目を確認する

   ```
   blender -b --python render_preview.py -- <GLB の絶対パス> preview.png Walk 6
   ```
