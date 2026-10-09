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

## Androidアプリ（Capacitor）

同じWebコードを Capacitor で包んで APK にしています（`android/` ディレクトリ）。

```sh
npm run android:sync   # Webをビルドして android/ に反映
npm run android:open   # Android Studio で開く（▶ で実機/エミュレーターに実行）
```

コマンドラインで APK を作る場合（JDK 21 を使う。Android Studio 付属の JDK 25 は Gradle 8.14 が未対応）:

```sh
cd android
JAVA_HOME="C:/Program Files/Eclipse Adoptium/jdk-21.0.9.10-hotspot" ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

- 位置情報の権限（`ACCESS_FINE_LOCATION` など）は `android/app/src/main/AndroidManifest.xml` に追加済み。初回起動時に許可ダイアログが出ます
- アプリ版では URL パラメータが使えないため、`?debug=1` の疑似現在地は使えません。エミュレーターでは「Extended controls → Location」で位置を動かして確認します
- 地図タイルは OpenStreetMap の公開サーバーを使っています。試作・少人数の検証なら問題ありませんが、配布規模が大きくなる場合は別のタイル提供元を検討してください

## localStorage

| キー | 内容 |
|---|---|
| `canal.progress` | `{ "clearedIds": [...] }` |
| `canal.log` | `{ "startedAt", "events": [{ "type": "start" \| "clear", "spotId", "at", "accuracyM" }], "accuracy": { "minM", "maxM", "samples" } }` |

疑似現在地でクリアしたときは `accuracyM` は `null`、GPS精度の最小／最大にも含めません。
