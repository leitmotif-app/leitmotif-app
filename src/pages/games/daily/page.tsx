import { AppBar } from '@/components'
import { authUserAtom, DAILY_STREAK_UPDATED_EVENT, notifySyncDirty } from '@/features/auth'
import { useAtomValue } from 'jotai'
import { CheckCircle2, Flame, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ClefMode,
  ClefToggle,
  formatMidiNote,
  GameHeader,
  getDailyDateKey,
  getDailySeed,
  mulberry32,
  OnScreenPiano,
  StaffCanvas,
  useMidiNoteListener,
} from '../shared'

const POOLS: Record<ClefMode, number[]> = {
  treble: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84],
  bass: [40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
  grand: [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79],
}
const PASSAGE_LENGTH = 16
const STORAGE_KEY = 'leitmotif-daily-challenge'

interface DailyStats {
  streak: number
  lastCompletedDate: string | null
  bestAccuracy: number
}

function loadDailyStats(): DailyStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return { streak: 0, lastCompletedDate: null, bestAccuracy: 0 }
}

const MELODIC_DELTAS = [-3, -2, -1, 1, 2, 3]

function generateDailyPassage(clef: ClefMode): number[] {
  const pool = POOLS[clef]
  const seedOffset = clef === 'bass' ? 101 : clef === 'grand' ? 202 : 0
  const rng = mulberry32(getDailySeed() + seedOffset)
  const notes: number[] = []
  let prevIdx = Math.floor(rng() * Math.min(pool.length, 8))
  for (let i = 0; i < PASSAGE_LENGTH; i++) {
    // Pick a non-zero melodic step so no pitch repeats consecutively
    const delta = MELODIC_DELTAS[Math.floor(rng() * MELODIC_DELTAS.length)]
    let nextIdx = prevIdx + delta
    if (nextIdx < 0 || nextIdx >= pool.length) {
      nextIdx = prevIdx - delta
    }
    nextIdx = Math.max(0, Math.min(pool.length - 1, nextIdx))
    if (nextIdx === prevIdx) {
      nextIdx = (prevIdx + 1) % pool.length
    }
    prevIdx = nextIdx
    notes.push(pool[prevIdx])
  }
  return notes
}

export default function DailyChallengePage() {
  const user = useAtomValue(authUserAtom)
  const [clef, setClef] = useState<ClefMode>('treble')
  const dateKey = useMemo(() => getDailyDateKey(), [])
  const passage = useMemo(() => generateDailyPassage(clef), [clef])
  const [stats, setStats] = useState<DailyStats>({
    streak: 0,
    lastCompletedDate: null,
    bestAccuracy: 0,
  })
  const [index, setIndex] = useState(0)
  const [misses, setMisses] = useState(0)
  const [showLabels, setShowLabels] = useState(false)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsedSec, setElapsedSec] = useState<number | null>(null)

  useEffect(() => {
    setStats(loadDailyStats())
    const onUpdated = () => setStats(loadDailyStats())
    window.addEventListener(DAILY_STREAK_UPDATED_EVENT, onUpdated)
    return () => window.removeEventListener(DAILY_STREAK_UPDATED_EVENT, onUpdated)
  }, [])

  const isComplete = index >= passage.length

  const reset = useCallback(() => {
    setIndex(0)
    setMisses(0)
    setFeedback(null)
    setStartedAt(null)
    setElapsedSec(null)
  }, [])

  const handleNote = useCallback(
    (midi: number) => {
      if (isComplete) return
      const now = Date.now()
      const start = startedAt ?? now
      if (!startedAt) setStartedAt(now)

      const target = passage[index]
      if (midi === target) {
        setFeedback('hit')
        const nextIndex = index + 1
        setIndex(nextIndex)
        if (nextIndex >= passage.length) {
          const secs = Math.max(1, Math.round((now - start) / 1000))
          setElapsedSec(secs)
          const accuracy = Math.round((passage.length / (passage.length + misses)) * 100)
          const current = loadDailyStats()
          const alreadyDoneToday = current.lastCompletedDate === dateKey
          const yesterday = new Date(Date.now() - 86400000)
          const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`
          const nextStreak = alreadyDoneToday
            ? current.streak
            : current.lastCompletedDate === yKey
              ? current.streak + 1
              : 1
          const updated: DailyStats = {
            streak: nextStreak,
            lastCompletedDate: dateKey,
            bestAccuracy: alreadyDoneToday ? Math.max(current.bestAccuracy, accuracy) : accuracy,
          }
          setStats(updated)
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
          } catch {}
          notifySyncDirty()
        }
      } else {
        setFeedback('miss')
        setMisses((m) => m + 1)
      }
      setTimeout(() => setFeedback(null), 220)
    },
    [isComplete, startedAt, passage, index, misses, dateKey],
  )

  useMidiNoteListener(handleNote)

  const accuracy = index + misses === 0 ? 100 : Math.round((index / (index + misses)) * 100)

  return (
    <>
      <title>Daily Étude | Leitmotif</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Daily Étude"
            subtitle="Today's sight-reading phrase. Play each note with MIDI, mic, or keys A-K."
            badges={
              <>
                <span className="border-sr-line bg-sr-surface-2 text-sr-ink-2 rounded-full border px-3 py-1">
                  {dateKey}
                </span>
                <span
                  title={
                    user ? 'Synced to your cloud account' : 'Sign in to sync streak across devices'
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-amber-600 dark:text-amber-300"
                >
                  <Flame className="h-3.5 w-3.5" />
                  {stats.streak}d streak
                </span>
                <span className="border-sr-line bg-sr-surface-2 text-sr-ink rounded-full border px-3 py-1">
                  {index} / {passage.length}
                </span>
                <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  {accuracy}% acc
                </span>
              </>
            }
          />

          <div className="border-sr-line bg-sr-surface-2/90 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border p-4">
            <div className="flex items-center gap-3">
              <ClefToggle
                value={clef}
                onChange={(next) => {
                  setClef(next)
                  reset()
                }}
              />
              <button
                type="button"
                onClick={reset}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart
              </button>
              <label className="text-sr-ink-2 flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-sr-accent"
                />
                Note labels
              </label>
            </div>
            {!isComplete && (
              <span className="text-sr-ink-2 font-mono text-xs">
                Target:{' '}
                <strong className="text-sr-ink">
                  {showLabels ? formatMidiNote(passage[index]) : 'Read staff'}
                </strong>
              </span>
            )}
          </div>

          {isComplete ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[26px] border border-emerald-500/25 bg-emerald-500/10 p-10 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500" />
              <h2 className="text-sr-ink text-xl font-semibold">Daily Étude Complete!</h2>
              <p className="text-sr-ink-2 text-sm">
                Finished in <span className="text-sr-ink font-mono">{elapsedSec ?? 0}s</span> with{' '}
                <span className="font-mono text-emerald-600 dark:text-emerald-300">
                  {accuracy}%
                </span>{' '}
                accuracy.
              </p>
              <button
                type="button"
                onClick={reset}
                className="bg-sr-ink text-sr-surface mt-2 cursor-pointer rounded-full px-5 py-2 text-xs font-semibold transition hover:opacity-90"
              >
                Play Again
              </button>
            </div>
          ) : (
            <StaffCanvas
              notes={passage}
              activeIndex={index}
              feedback={feedback}
              showLabels={showLabels}
              clef={clef}
            />
          )}

          <OnScreenPiano
            onPress={handleNote}
            showLabels={showLabels}
            defaultOctave={clef === 'bass' ? 2 : clef === 'grand' ? 3 : 4}
          />
        </main>
      </div>
    </>
  )
}
