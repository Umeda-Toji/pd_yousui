# 施設の 3D モデル（神社・お寺・学校など）の作り方

ゲームの地図には、OpenStreetMap で「神社」「学校」などと登録されている場所に、その種類の 3D モデルを立てます。
完成品は `public/models/landmarks/<種類>.glb` です（1 つ 20〜110KB、面の数 100〜700、テクスチャなし）。

見た目は地図と同じ「金箔と漆喰の未来都市・金沢」です。

- 白い外壁に、金の屋根やふち
- 屋上のふちの下に、翡翠色の灯りの細い帯
- どの施設か遠くからでもわかるよう、それぞれに目印を入れる

| 種類（ファイル名） | 目印 | 地図データ（OpenMapTiles の poi）の条件 | 横幅 |
|---|---|---|---|
| `shrine` 神社 | 臙脂の鳥居、金の切妻屋根 | class=place_of_worship, subclass=shinto | 18m |
| `temple` お寺 | 三重塔と相輪 | class=place_of_worship, subclass=buddhist | 20m |
| `school` 学校 | 金の文字盤の時計塔 | class=school, subclass=school | 32m |
| `kindergarten` 幼稚園 | 丸い園舎とドーム、丸窓、旗 | class=school, subclass=kindergarten | 18m |
| `hospital` 病院 | 臙脂の十字、屋上のヘリポート | class=hospital, subclass=hospital | 24m |
| `police` 交番・警察 | 屋根の回転灯、アンテナ | class=police | 11m |
| `post_office` 郵便局 | 臙脂の帯、〒の看板、ポスト | class=post, subclass=post_office | 15m |

- 判定と大きさは `src/lib/landmarks3d.ts`（`landmarkKind` と `WIDTH_M`）
- 画面の中心に近い 50 か所まで立てる。ズーム 14.5 より引くと消す
- 同じ種類の施設がすぐ近くに重なって登録されているときは 1 つにまとめる
- 材質の名前が `Light` で始まるもの（灯り）は、ゲームで光の計算をせずに描くので、自分で光って見える

## 作り直す手順

`build_landmarks.py` が、箱・円柱・屋根などを組み合わせて 7 種類すべてを作り、GLB に書き出します。
形や色を変えるときは、このスクリプトの種類ごとの関数（`shrine()` など）と `PALETTE` を直します。

この PC の Blender で実行します（出力先は絶対パスで渡す）。

```
blender -b --python C:/dev/pd_yousui/assets-src/landmarks/build_landmarks.py -- C:/dev/pd_yousui/public/models/landmarks
```
