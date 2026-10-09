export type LatLng = { lat: number; lng: number }

export type Quiz = {
  question: string
  choices: string[]
  answerIndex: number
}

export type Spot = {
  id: string
  name: string
  lat: number
  lng: number
  mission: string
  explanation: string
  quiz: Quiz
  reward: { label: string; emoji: string }
}

export type Course = {
  name: string
  center: LatLng
  zoom: number
  /** ミッション開始の判定距離（m） */
  triggerRadiusM: number
}

export type SpotsData = {
  course: Course
  spots: Spot[]
}

/** 現在地（精度 m 付き） */
export type Position = LatLng & { accuracyM: number | null }

export type GeoError = 'unsupported' | 'denied' | 'unavailable' | 'timeout'

export type Screen = 'home' | 'map' | 'quiz' | 'clear' | 'complete' | 'list' | 'debug'

export type LogEvent = {
  type: 'start' | 'clear'
  spotId?: string
  at: string
  accuracyM: number | null
}

export type ValidationLog = {
  startedAt: string | null
  events: LogEvent[]
  /** GPS精度の最小／最大（m）。デバッグの疑似位置は含めない */
  accuracy: { minM: number | null; maxM: number | null; samples: number }
}
