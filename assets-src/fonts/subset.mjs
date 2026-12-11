// 見出し用の書体 Dela Gothic One（SIL OFL）を、アプリで使う文字だけに減らして WOFF2 にする。
//   npm run fonts
// 元のファイルは約 2.5MB あり、そのままではスマホで読み込みが重いので、
//   - 画面の文言（src の .ts / .tsx に書かれている文字）
//   - スポットのデータ（public/data/spots.json）
//   - ひらがな・カタカナ・英数字・よく使う記号
// だけを残す。画面の文言やスポットを変えたら、このスクリプトを実行し直す。
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
// フォントは CSS から読み込んで Vite がまとめる（base: './' でも正しいパスになる）
const OUT_DIR = join(ROOT, 'src', 'assets', 'fonts')
const LICENSE_DIR = join(ROOT, 'public', 'licenses')

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

let text = ''
for (const f of walk(join(ROOT, 'src'))) if (/\.(ts|tsx)$/.test(f)) text += readFileSync(f, 'utf8')
text += readFileSync(join(ROOT, 'public', 'data', 'spots.json'), 'utf8')
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('')
text += range(0x20, 0x7e) // 英数字・記号
text += range(0x3041, 0x3096) + range(0x30a1, 0x30fa) + 'ー・「」『』、。！？：／（）〜…％＋－×÷'
text += range(0xff10, 0xff19) // 全角数字

const chars = [...new Set(text)].filter((c) => c.codePointAt(0) >= 0x20).join('')
const src = readFileSync(join(HERE, 'DelaGothicOne-Regular.ttf'))
const out = await subsetFont(src, chars, { targetFormat: 'woff2' })
mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(join(OUT_DIR, 'DelaGothicOne-subset.woff2'), out)
// フォントのライセンス（OFL）は、フォントと一緒に配る決まり
mkdirSync(LICENSE_DIR, { recursive: true })
copyFileSync(join(HERE, 'OFL.txt'), join(LICENSE_DIR, 'DelaGothicOne-OFL.txt'))
console.log(`${[...chars].length} 文字 → ${(out.length / 1024).toFixed(0)}KB`)
