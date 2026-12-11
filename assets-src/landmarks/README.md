# 施設の 3D モデル（神社・お寺・学校など）の作り方

ゲームの地図には、OpenStreetMap で「神社」「学校」などと登録されている場所に、その種類の 3D モデルを立てます。
完成品は `public/models/landmarks/<種類>.glb` です（1 つ約 0.3MB、面の数 6000、テクスチャ 512px）。

| 種類（ファイル名） | 地図データ（OpenMapTiles の poi）の条件 | 横幅 |
|---|---|---|
| `shrine` 神社 | class=place_of_worship, subclass=shinto | 18m |
| `temple` お寺 | class=place_of_worship, subclass=buddhist | 20m |
| `school` 学校 | class=school, subclass=school | 32m |
| `kindergarten` 幼稚園 | class=school, subclass=kindergarten | 18m |
| `hospital` 病院 | class=hospital, subclass=hospital | 24m |
| `police` 交番・警察 | class=police | 11m |
| `post_office` 郵便局 | class=post, subclass=post_office | 15m |

- 判定と大きさは `src/lib/landmarks3d.ts`（`landmarkKind` と `WIDTH_M`）
- 画面の中心に近い 50 か所まで立てる。ズーム 14.5 より引くと消す
- 同じ種類の施設がすぐ近くに重なって登録されているときは 1 つにまとめる

## ファイル

| ファイル | 内容 |
|---|---|
| `landmark_prompts.json` | 参照画像を作るときの文章（`_style` が共通部分） |
| `ref/` | 生成した参照画像（種類ごとに 2 枚。使ったのは下の手順の 1 枚） |
| `gen/<種類>.obj` ほか | Hunyuan3D-2.1 が作ったモデルとテクスチャ |
| `export_landmark.py` | 面を減らし、底を原点・横幅 1 にそろえて GLB に書き出す Blender スクリプト |

## 作り直す手順

1. SSH 先（dgx-spark1）で参照画像を作る（1 枚約 12 秒）

   ```
   cd ~/hunyuan3d
   venv_img/bin/python gen_img.py landmark_prompts.json out/landmark_ref 1,2
   ```

2. よい方を選んで 3D にする（1 つ約 2〜4 分）。使った画像:
   shrine_s2 / temple_s1 / school_s1 / kindergarten_s2 / hospital_s1 / police_s1 / post_office_s1

   ```
   venv/bin/python gen3d.py out/landmarks out/landmark_in/shrine.png ...
   ```

3. `out/landmarks/` の `<種類>.obj` `.mtl` `.jpg` を `gen/` にコピーし、`.mtl` の `map_Pm` `map_Pr` の行を消す

4. この PC の Blender で GLB にする（パスは絶対パスで渡す）

   ```
   blender -b --python export_landmark.py -- C:/dev/pd_yousui/assets-src/landmarks/gen/shrine.obj C:/dev/pd_yousui/public/models/landmarks/shrine.glb
   ```
