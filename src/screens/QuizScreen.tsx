import { useState } from 'react'
import type { Spot } from '../types'
import { RubyText } from '../components/RubyText'
import { GoldBurst } from '../components/GoldBurst'

type Props = {
  spot: Spot
  /** 正解した瞬間に呼ぶ（クリアを保存） */
  onCorrect: () => void
  /** 正解後「つぎへ」で呼ぶ */
  onNext: () => void
  onBack: () => void
}

const MARKS = ['A', 'B', 'C', 'D']

export function QuizScreen({ spot, onCorrect, onNext, onBack }: Props) {
  const [solved, setSolved] = useState(false)
  const [wrongIndex, setWrongIndex] = useState<number | null>(null)
  // まちがえるたびに数を増やし、ゆれる演出を毎回やり直す（key に使う）
  const [wrongCount, setWrongCount] = useState(0)

  const answer = (i: number) => {
    if (i === spot.quiz.answerIndex) {
      setSolved(true)
      onCorrect()
    } else {
      setWrongIndex(i)
      setWrongCount((n) => n + 1)
    }
  }

  const explanation = (
    <section className="card">
      <h2>{spot.name}</h2>
      <p className="explanation">
        <RubyText text={spot.explanation} />
      </p>
    </section>
  )

  if (solved) {
    return (
      <main className="screen quiz">
        <div className="result-wrap">
          <GoldBurst />
          <p className="result result-ok">⭕ せいかい！</p>
        </div>
        {explanation}
        <button type="button" className="btn btn-primary" onClick={onNext}>
          つぎへ
        </button>
      </main>
    )
  }

  return (
    <main className="screen quiz">
      {explanation}
      <section className="card">
        <h2 className="question">
          <span aria-hidden="true">❓ </span>
          <RubyText text={spot.quiz.question} />
        </h2>
        <div className="choices">
          {spot.quiz.choices.map((c, i) => (
            <button
              key={wrongIndex === i ? `${i}-${wrongCount}` : i}
              type="button"
              className={`btn choice ${wrongIndex === i ? 'choice-wrong' : ''}`}
              onClick={() => answer(i)}
            >
              <span className="choice-mark">{MARKS[i] ?? i + 1}</span>
              <RubyText text={c} />
              {wrongIndex === i && <span className="choice-x"> ✕</span>}
            </button>
          ))}
        </div>
        {wrongIndex !== null && (
          <p className="result result-ng" aria-live="polite">
            ざんねん！もう一度えらんでみよう
          </p>
        )}
      </section>
      <button type="button" className="btn" onClick={onBack}>
        地図にもどる
      </button>
    </main>
  )
}
