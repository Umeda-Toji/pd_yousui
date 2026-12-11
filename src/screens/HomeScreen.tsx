import { useState } from 'react'
import { CanalTownScene } from '../components/CanalTownScene'

type Props = {
  courseName: string | null
  onStart: () => void
  onReset: () => void
  onOpenDebug: () => void
}

/** ホーム画面。上に用水の町の絵（視差効果つき）とタイトル、下の紙の上に説明と安全のおねがい */
export function HomeScreen({ courseName, onStart, onReset, onOpenDebug }: Props) {
  const [agreed, setAgreed] = useState(false)

  return (
    <main className="home">
      <CanalTownScene>
        <h1 className="title">
          <span className="title-sub">デジタル</span>
          <span className="title-main">用水探検隊</span>
        </h1>
        {courseName && <p className="course-name">{courseName}</p>}
      </CanalTownScene>

      <div className="home-sheet">
        <p className="lead">
          金沢の用水ぞいを歩いて、スポットをめぐろう。スポットに近づくとマークが出るよ。タップしてミッションに挑戦し、クイズに答えてバッジを集めよう！
        </p>

        <section className="safety" aria-labelledby="safety-title">
          <h2 id="safety-title">安全のおねがい</h2>
          <ul>
            <li>歩きながらスマホを見ない。止まってから見よう</li>
            <li>車・自転車・まわりの人に気をつけよう</li>
            <li>用水に近づきすぎない。柵をこえない</li>
          </ul>
          <label className="agree">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            やくそくを守ります
          </label>
        </section>

        <button type="button" className="btn btn-primary btn-start" disabled={!agreed} onClick={onStart}>
          探検をはじめる
        </button>

        <footer className="home-footer">
          <button type="button" className="btn-link" onClick={onOpenDebug}>
            検証ログ
          </button>
          <button type="button" className="btn-link danger" onClick={onReset}>
            記録をリセット
          </button>
        </footer>
      </div>
    </main>
  )
}
