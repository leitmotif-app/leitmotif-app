import { AppBar } from '@/components'
import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import { RotateCcw, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { GameHeader } from '../shared'

type QuizMode = 'intervals' | 'chords'

interface EarQuestion {
  id: string
  answer: string
  notes: number[]
}

const INTERVAL_OPTIONS: Array<{ label: string; semitones: number }> = [
  { label: 'Minor 2nd', semitones: 1 },
  { label: 'Major 2nd', semitones: 2 },
  { label: 'Minor 3rd', semitones: 3 },
  { label: 'Major 3rd', semitones: 4 },
  { label: 'Perfect 4th', semitones: 5 },
  { label: 'Tritone', semitones: 6 },
  { label: 'Perfect 5th', semitones: 7 },
  { label: 'Minor 6th', semitones: 8 },
  { label: 'Major 6th', semitones: 9 },
  { label: 'Octave', semitones: 12 },
]

const CHORD_OPTIONS: Array<{ label: string; intervals: number[] }> = [
  { label: 'Major', intervals: [0, 4, 7] },
  { label: 'Minor', intervals: [0, 3, 7] },
  { label: 'Diminished', intervals: [0, 3, 6] },
  { label: 'Augmented', intervals: [0, 4, 8] },
  { label: 'Maj7', intervals: [0, 4, 7, 11] },
  { label: 'Dom7', intervals: [0, 4, 7, 10] },
  { label: 'Min7', intervals: [0, 3, 7, 10] },
]

function buildQuestion(mode: QuizMode): EarQuestion {
  const root = 60 + Math.floor(Math.random() * 12)
  if (mode === 'intervals') {
    const opt = INTERVAL_OPTIONS[Math.floor(Math.random() * INTERVAL_OPTIONS.length)]
    return {
      id: `${root}-${opt.label}-${Math.random()}`,
      answer: opt.label,
      notes: [root, root + opt.semitones],
    }
  }
  const opt = CHORD_OPTIONS[Math.floor(Math.random() * CHORD_OPTIONS.length)]
  return {
    id: `${root}-${opt.label}-${Math.random()}`,
    answer: opt.label,
    notes: opt.intervals.map((iv) => root + iv),
  }
}

export default function EarQuizPage() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [mode, setMode] = useState<QuizMode>('intervals')
  const [playStyle, setPlayStyle] = useState<'broken' | 'harmonic'>('broken')
  const [question, setQuestion] = useState<EarQuestion>(() => buildQuestion('intervals'))
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)

  const playQuestion = useCallback(
    (q: EarQuestion, style = playStyle) => {
      if (style === 'harmonic') {
        q.notes.forEach((m) => {
          synth.playNote(m, 82)
          setTimeout(() => synth.stopNote(m), 650)
        })
      } else {
        q.notes.forEach((m, idx) => {
          setTimeout(() => {
            synth.playNote(m, 82)
            setTimeout(() => synth.stopNote(m), 420)
          }, idx * 280)
        })
      }
    },
    [playStyle, synth],
  )

  useEffect(() => {
    const t = window.setTimeout(() => playQuestion(question), 180)
    return () => window.clearTimeout(t)
  }, [question, playQuestion])

  const loadNext = useCallback(
    (nextMode = mode) => {
      setPicked(null)
      setQuestion(buildQuestion(nextMode))
    },
    [mode],
  )

  const submitAnswer = (choice: string) => {
    if (picked !== null) return
    setPicked(choice)
    const correct = choice === question.answer
    if (correct) {
      setScore((s) => s + 1)
      setStreak((st) => st + 1)
    } else {
      setStreak(0)
    }
    window.setTimeout(() => loadNext(), correct ? 650 : 1200)
  }

  const options = mode === 'intervals' ? INTERVAL_OPTIONS : CHORD_OPTIONS

  return (
    <>
      <title>Ear Quiz | Leitmotif</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Ear Quiz"
            subtitle="Listen carefully and identify the interval or chord quality by ear."
            badges={
              <>
                <span className="border-sr-line bg-sr-surface-2 rounded-full border px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  Score: {score}
                </span>
                <span className="border-sr-line bg-sr-surface-2 text-sr-ink rounded-full border px-3 py-1">
                  Streak: {streak}
                </span>
              </>
            }
          />

          <div className="border-sr-line bg-sr-surface-2/90 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="border-sr-line bg-sr-surface inline-flex rounded-full border p-0.5">
                {(['intervals', 'chords'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m)
                      loadNext(m)
                    }}
                    className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium capitalize transition ${
                      mode === m
                        ? 'bg-sr-ink text-sr-surface shadow-xs'
                        : 'text-sr-ink-2 hover:text-sr-ink'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="border-sr-line bg-sr-surface inline-flex rounded-full border p-0.5">
                {(['broken', 'harmonic'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPlayStyle(st)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                      playStyle === st
                        ? 'bg-sr-surface-3 text-sr-ink'
                        : 'text-sr-ink-2 hover:text-sr-ink'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => playQuestion(question)}
                className="bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition hover:opacity-90"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Replay
              </button>
              <button
                type="button"
                onClick={() => loadNext()}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New
              </button>
            </div>
          </div>

          <div className="border-sr-line bg-sr-surface-2/90 rounded-[26px] border p-6">
            <p className="text-sr-ink-2 mb-4 text-xs">
              {picked === null
                ? `What ${mode === 'intervals' ? 'interval' : 'chord quality'} did you hear?`
                : picked === question.answer
                  ? `Correct: ${question.answer}`
                  : `That was ${question.answer}`}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {options.map((opt) => {
                const isAnswer = opt.label === question.answer
                const isPicked = opt.label === picked
                let stateClass =
                  'border-sr-line bg-sr-surface text-sr-ink hover:border-sr-line-2 hover:bg-sr-surface-3'
                if (picked !== null) {
                  if (isAnswer) {
                    stateClass = 'border-emerald-500/60 bg-emerald-500/15 text-emerald-500'
                  } else if (isPicked) {
                    stateClass = 'border-red-500/60 bg-red-500/15 text-red-500'
                  } else {
                    stateClass = 'border-sr-line bg-sr-surface/50 text-sr-ink-3'
                  }
                }
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => submitAnswer(opt.label)}
                    className={`cursor-pointer rounded-2xl border px-4 py-4 text-sm font-medium transition active:scale-[0.98] ${stateClass}`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </main>
      </div>
    </>
  )
}
