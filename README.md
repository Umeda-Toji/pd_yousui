# デジタル用水探検隊（Webプロトタイプ）

金沢の用水を歩いて巡る探検ゲームの試作です。要件は [requirements.md](requirements.md) を参照。

## 使い方

```sh
npm install
npm run dev      # http://localhost:5173/
npm run build    # dist/ に出力（型チェック込み）
npm run lint
```

## 動作確認（PCで）

1. `http://localhost:5173/?debug=1` を開く
2. 「やくそくを守ります」にチェック →「探検をはじめる」
3. 地図をクリック（スマホは長押し）すると、そこが疑似的な現在地になる
4. スポットのピンの近く（30m以内）をクリック → ミッション → クイズ → クリア
5. ピンが緑の ✓ になり、上部の「◯ / 5 スポット クリア」が増える
6. 再読み込みしても残る。ホーム下の「記録をリセット」で消える
7. ホーム下の「検証ログ」で JSON を確認・コピーできる

その他の URL パラメータ:

- `?radius=50` … 判定距離（m）を一時的に上書き（通常は `spots.json` の `course.triggerRadiusM`）

## スポットデータ

`public/data/spots.json` を編集します。現在はダミー5件です（`TODO` の箇所を差し替え）。
解説・クイズ・ミッション文では `｜漢字《かんじ》` と書くとふりがなが付きます。

## スマホ実機で確認する（HTTPS必須）

位置情報は HTTPS でないと使えません。`npm run build` で作った `dist/` を
Netlify（ドラッグ＆ドロップ）や GitHub Pages に置くと、そのまま HTTPS で開けます
（`vite.config.ts` で `base: './'` にしてあるので、サブパスでも動きます）。

## localStorage

| キー | 内容 |
|---|---|
| `canal.progress` | `{ "clearedIds": [...] }` |
| `canal.log` | `{ "startedAt", "events": [{ "type": "start" \| "clear", "spotId", "at", "accuracyM" }], "accuracy": { "minM", "maxM", "samples" } }` |

疑似現在地でクリアしたときは `accuracyM` は `null`、GPS精度の最小／最大にも含めません。
