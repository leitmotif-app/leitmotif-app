import { AppBar } from '@/components'
import { Play, RotateCcw, Timer, Trophy } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  ALL_SCALES,
  GameHeader,
  OnScreenPiano,
  ScaleDefinition,
  StaffCanvas,
  useMidiNoteListener,
} from '../shared'

const BEST_KEY = 'leitmotif-scale-rush-best'
const DURATION_SEC = 60

function pickRandomScale(excludeId?: string): ScaleDefinition {
  const pool = ALL_SCALES.filter((s) => s.type !== 'Chromatic' && s.id !== excludeId)
  return pool[Math.floor(Math.random() * pool.length)]
}

export default function ScaleRushPage() {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready')
  const [timeLeft, setTimeLeft] = useState(DURATION_SEC)
  const [scale, setScale] = useState<ScaleDefinition>(() => pickRandomScale())
  const [noteIdx, setNoteIdx] = useState(0)
  const [completed, setCompleted] = useState(0)
  const [best, setBest] = useState(0)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY))
      if (!Number.isNaN(saved) && saved > 0) setBest(saved)
    } catch {}
  }, [])

  useEffect(() => {
    if (phase !== 'playing') return
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          setPhase('finished')
          return 0
        }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [phase])

  useEffect(() => {
    if (phase === 'finished' && completed > best) {
      setBest(completed)
      try {
        localStorage.setItem(BEST_KEY, String(completed))
      } catch {}
    }
  }, [phase, completed, best])

  const startGame = useCallback(() => {
    setScale(pickRandomScale())
    setNoteIdx(0)
    setCompleted(0)
    setTimeLeft(DURATION_SEC)
    setFeedback(null)
    setPhase('playing')
  }, [])

  const handleNote = useCallback(
    (midi: number) => {
      if (phase === 'ready') {
        startGame()
        return
      }
      if (phase !== 'playing') return

      const target = scale.notes[noteIdx]
      if (midi === target) {
        setFeedback('hit')
        const nextIdx = noteIdx + 1
        if (nextIdx >= scale.notes.length) {
          setCompleted((c) => c + 1)
          setScale((prev) => pickRandomScale(prev.id))
          setNoteIdx(0)
        } else {
          setNoteIdx(nextIdx)
        }
      } else {
        // Mistake sends you back to the start of the current scale
        setFeedback('miss')
        setNoteIdx(0)
      }
      setTimeout(() => setFeedback(null), 180)
    },
    [phase, scale, noteIdx, startGame],
  )

  useMidiNoteListener(handleNote)

  return (
    <>
      <title>Scale Sprint | Leitmotif</title>
      <div className="lm-studio-bg flex min-h-screen flex-col text-sr-ink">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Scale Sprint"
            subtitle="60 seconds to finish as many random scales as possible. Any mistake resets the current scale."
            badges={
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-3 py-1 text-rose-600 dark:text-rose-300">
                  <Timer className="h-3.5 w-3.5" />
                  {timeLeft}s
                </span>
                <span className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  Scales: {completed}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-amber-600 dark:text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Best: {best}
                </span>
              </>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-sr-line bg-sr-surface-2/90 p-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={startGame}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-4 py-1.5 text-xs font-semibold text-sr-surface transition hover:opacity-90"
              >
                {phase === 'playing' ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restart
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {phase === 'finished' ? 'Play Again' : 'Start 60s Sprint'}
                  </>
                )}
              </button>
              <span className="text-sm font-semibold text-sr-ink">{scale.name}</span>
              <span className="font-mono text-xs text-sr-ink-2">
                ({noteIdx}/{scale.notes.length})
              </span>
            </div>

            {phase === 'finished' && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Time&apos;s up! You completed {completed} scale{completed === 1 ? '' : 's'}.
              </span>
            )}
          </div>

          <StaffCanvas
            notes={scale.notes}
            activeIndex={noteIdx}
            feedback={feedback}
            showLabels
          />

          <OnScreenPiano onPress={handleNote} showLabels />
        </main>
      </div>
    </>
  )
}
