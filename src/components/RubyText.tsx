import { Fragment } from 'react'

// 「｜漢字《かんじ》」の形式（青空文庫風）をふりがな付きで表示する
const RUBY = /｜([^｜《]+)《([^》]+)》/g

export function RubyText({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(RUBY)) {
    const i = m.index ?? 0
    if (i > last) parts.push(text.slice(last, i))
    parts.push(
      <ruby key={i}>
        {m[1]}
        <rp>(</rp>
        <rt>{m[2]}</rt>
        <rp>)</rp>
      </ruby>,
    )
    last = i + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <Fragment>{parts}</Fragment>
}
