import { AppBar } from '@/components'
import { Gauge, Play, RotateCcw, Trophy } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  ClefMode,
  ClefToggle,
  GameHeader,
  OnScreenPiano,
  playMetronomeClick,
  StaffCanvas,
  useMidiNoteListener,
} from '../shared'

const POOLS: Record<ClefMode, number[]> = {
  treble: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84],
  bass: [40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
  grand: [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79],
}
const START_BPM = 72
const BPM_STEP = 2
const BEST_KEY = 'leitmotif-speed-reading-best'

function pickRandom(pool: number[], avoid?: number): number {
  let n = pool[Math.floor(Math.random() * pool.length)]
  if (n === avoid) {
    n = pool[(pool.indexOf(n) + 1) % pool.length]
  }
  return n
}

function buildQueue(pool: number[], len = 10): number[] {
  const arr: number[] = []
  for (let i = 0; i < len; i++) {
    arr.push(pickRandom(pool, arr[i - 1]))
  }
  return arr
}

export default function SpeedReadingPage() {
  const [clef, setClef] = useState<ClefMode>('treble')
  const [phase, setPhase] = useState<'ready' | 'playing' | 'gameover'>('ready')
  const [queue, setQueue] = useState<number[]>(() => buildQueue(POOLS.treble))
  const [score, setScore] = useState(0)
  const [bpm, setBpm] = useState(START_BPM)
  const [bestScore, setBestScore] = useState(0)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)
  const [failReason, setFailReason] = useState<string>('')

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY))
      if (!Number.isNaN(saved) && saved > 0) setBestScore(saved)
    } catch {}
  }, [])

  const endRun = useCallback(
    (reason: string, finalScore: number) => {
      setPhase('gameover')
      setFailReason(reason)
      setFeedback('miss')
      if (finalScore > bestScore) {
        setBestScore(finalScore)
        try {
          localStorage.setItem(BEST_KEY, String(finalScore))
        } catch {}
      }
    },
    [bestScore],
  )

  const startGame = useCallback(
    (nextClef: ClefMode = clef) => {
      setQueue(buildQueue(POOLS[nextClef]))
      setScore(0)
      setBpm(START_BPM)
      setFeedback(null)
      setFailReason('')
      setPhase('playing')
    },
    [clef],
  )

  const handleClefChange = (next: ClefMode) => {
    setClef(next)
    setQueue(buildQueue(POOLS[next]))
    setScore(0)
    setBpm(START_BPM)
    setFeedback(null)
    setFailReason('')
    setPhase('ready')
  }

  // Beat deadline timer: must hit the note before 2 beats elapse at current BPM
  useEffect(() => {
    if (phase !== 'playing') return
    const beatMs = (60 / bpm) * 1000
    playMetronomeClick(false)
    const timeout = setTimeout(() => {
      endRun('Too slow: beat expired!', score)
    }, beatMs * 1.8)
    return () => clearTimeout(timeout)
  }, [phase, bpm, score, endRun])

  const handleNote = useCallback(
    (midi: number) => {
      if (phase === 'ready') {
        startGame()
        return
      }
      if (phase !== 'playing') return

      const target = queue[0]
      if (midi === target) {
        const nextScore = score + 1
        setScore(nextScore)
        setBpm((b) => b + BPM_STEP)
        setFeedback('hit')
        setQueue((prev) => [...prev.slice(1), pickRandom(POOLS[clef], prev[prev.length - 1])])
        setTimeout(() => setFeedback(null), 160)
      } else {
        endRun('Wrong note!', score)
      }
    },
    [phase, queue, score, startGame, endRun, clef],
  )

  useMidiNoteListener(handleNote)

  return (
    <>
      <title>Tempo Climb | Leitmotif</title>
      <div className="lm-studio-bg flex min-h-screen flex-col text-sr-ink">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Tempo Climb"
            subtitle="Starts at 72 BPM and climbs +2 BPM on every note. One miss ends the run."
            badges={
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-indigo-600 dark:text-indigo-300">
                  <Gauge className="h-3.5 w-3.5" />
                  {bpm} BPM
                </span>
                <span className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  Score: {score}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-amber-600 dark:text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Best: {bestScore}
                </span>
              </>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-sr-line bg-sr-surface-2/90 p-4">
            <div className="flex flex-wrap items-center gap-3">
              {phase === 'playing' ? (
                <button
                  type="button"
                  onClick={() => startGame(clef)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface px-4 py-1.5 text-xs font-medium text-sr-ink transition hover:bg-sr-surface-3"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startGame(clef)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-4 py-1.5 text-xs font-semibold text-sr-surface transition hover:opacity-90"
                >
                  <Play className="h-3.5 w-3.5" />
                  {phase === 'gameover' ? 'Try Again' : 'Start Run'}
                </button>
              )}
              <ClefToggle value={clef} onChange={handleClefChange} />
            </div>
            {phase === 'gameover' && (
              <span className="text-xs font-medium text-red-500 dark:text-red-400">
                {failReason} Final score: {score} ({bpm} BPM)
              </span>
            )}
            {phase === 'ready' && (
              <span className="text-xs text-sr-ink-2">Press Start or any key to begin</span>
            )}
          </div>

          <StaffCanvas notes={queue} activeIndex={0} feedback={feedback} clef={clef} />

          <OnScreenPiano
            onPress={handleNote}
            defaultOctave={clef === 'bass' ? 2 : clef === 'grand' ? 3 : 4}
          />
        </main>
      </div>
    </>
  )
}
