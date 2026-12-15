import { AppBar } from '@/components'
import { Ear, Play, RotateCcw, Trophy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GameHeader, playPercussionHit, useMidiNoteListener } from '../shared'

const BEST_KEY = 'leitmotif-rhythm-parrot-best'
const STEP_MS = 260 // 16th/8th grid step at ~115 BPM

function generatePattern(round: number): number[] {
  // Returns sorted step offsets (in units of STEP_MS), always starting at step 0
  const length = Math.min(12, 3 + round)
  const totalSteps = Math.max(8, length * 2)
  const steps = new Set<number>([0])
  while (steps.size < length) {
    // Higher rounds allow off-beat steps
    const step = round <= 2 ? Math.floor(Math.random() * (totalSteps / 2)) * 2 : Math.floor(Math.random() * totalSteps)
    steps.add(step)
  }
  return Array.from(steps).sort((a, b) => a - b)
}

export default function RhythmParrotPage() {
  const [phase, setPhase] = useState<'ready' | 'listening' | 'repeating' | 'gameover'>('ready')
  const [round, setRound] = useState(1)
  const [bestRound, setBestRound] = useState(0)
  const [pattern, setPattern] = useState<number[]>(() => generatePattern(1))
  const [userTaps, setUserTaps] = useState<number[]>([])
  const [activeFlash, setActiveFlash] = useState(false)
  const [countdownStep, setCountdownStep] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState('Press Start to hear the first rhythm.')
  const tapTimesRef = useRef<number[]>([])
  const timersRef = useRef<number[]>([])

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_KEY))
      if (!Number.isNaN(saved) && saved > 0) setBestRound(saved)
    } catch {}
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id))
    }
  }, [])

  const clearTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id))
    timersRef.current = []
  }

  const playRoundPattern = useCallback((nextRound: number, nextPattern: number[]) => {
    clearTimers()
    setPhase('listening')
    setUserTaps([])
    tapTimesRef.current = []
    setCountdownStep(2)
    setStatusMsg(`Round ${nextRound}: Get ready...`)

    // Visual-only count-in (no extra audio clicks so rhythm pitch/pulse stays clear)
    const tCue = window.setTimeout(() => setCountdownStep(1), STEP_MS * 2)
    const tClearCue = window.setTimeout(() => {
      setCountdownStep(null)
      setStatusMsg(`Round ${nextRound}: Listen carefully...`)
    }, STEP_MS * 4 - 20)
    timersRef.current.push(tCue, tClearCue)

    const baseDelay = STEP_MS * 4
    nextPattern.forEach((step, idx) => {
      const t = window.setTimeout(() => {
        playPercussionHit(idx === 0)
        setActiveFlash(true)
        window.setTimeout(() => setActiveFlash(false), 120)
      }, baseDelay + step * STEP_MS)
      timersRef.current.push(t)
    })

    const lastStep = nextPattern[nextPattern.length - 1] ?? 0
    const endTimer = window.setTimeout(() => {
      setPhase('repeating')
      setStatusMsg('Your turn! Tap Space, click Pad, or press any MIDI key.')
    }, baseDelay + lastStep * STEP_MS + 380)
    timersRef.current.push(endTimer)
  }, [])

  const startGame = useCallback(() => {
    const p = generatePattern(1)
    setRound(1)
    setPattern(p)
    playRoundPattern(1, p)
  }, [playRoundPattern])

  const handleTap = useCallback(() => {
    if (phase !== 'repeating') return
    const now = performance.now()
    playPercussionHit(tapTimesRef.current.length === 0)
    setActiveFlash(true)
    setTimeout(() => setActiveFlash(false), 110)

    const nextTimes = [...tapTimesRef.current, now]
    tapTimesRef.current = nextTimes
    setUserTaps(nextTimes)

    const idx = nextTimes.length - 1
    if (idx > 0) {
      const expectedGap = (pattern[idx] - pattern[idx - 1]) * STEP_MS
      const actualGap = nextTimes[idx] - nextTimes[idx - 1]
      if (Math.abs(actualGap - expectedGap) > 210) {
        setPhase('gameover')
        setStatusMsg(`Off beat on tap ${idx + 1}! Made it to Round ${round}.`)
        if (round > bestRound) {
          setBestRound(round)
          try {
            localStorage.setItem(BEST_KEY, String(round))
          } catch {}
        }
        return
      }
    }

    if (nextTimes.length === pattern.length) {
      const nextRound = round + 1
      const nextPattern = generatePattern(nextRound)
      setRound(nextRound)
      setPattern(nextPattern)
      if (round > bestRound) {
        setBestRound(round)
        try {
          localStorage.setItem(BEST_KEY, String(round))
        } catch {}
      }
      setStatusMsg('Nice! Next round coming up...')
      setPhase('listening')
      const t = window.setTimeout(() => playRoundPattern(nextRound, nextPattern), 700)
      timersRef.current.push(t)
    }
  }, [phase, pattern, round, bestRound, playRoundPattern])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault()
        handleTap()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleTap])

  useMidiNoteListener(() => {
    handleTap()
  })

  return (
    <>
      <title>Beat Echo | Leitmotif</title>
      <div className="lm-studio-bg flex min-h-screen flex-col text-sr-ink">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Beat Echo"
            subtitle="Listen to the rhythm and echo it back. Each round gets harder until you miss."
            badges={
              <>
                <span className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1 text-indigo-600 dark:text-indigo-300">
                  Round {round}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-3 py-1 text-amber-600 dark:text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Best: {bestRound}
                </span>
              </>
            }
          />

          <div className="flex flex-col items-center justify-center gap-6 rounded-[28px] border border-sr-line bg-sr-surface-2/90 p-10 text-center">
            <div className="flex items-center gap-2 text-sm font-medium text-sr-ink">
              <Ear className="h-4 w-4 text-sr-accent" />
              <span>{statusMsg}</span>
              {countdownStep !== null && (
                <span className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#30b0c7]/20 font-mono text-xs font-bold text-[#30b0c7] animate-pulse">
                  {countdownStep}
                </span>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {pattern.map((_, idx) => {
                const done = idx < userTaps.length
                return (
                  <div
                    key={idx}
                    className={`h-3.5 w-3.5 rounded-full transition ${
                      done ? 'bg-emerald-500' : 'bg-sr-line-2'
                    }`}
                  />
                )
              })}
            </div>

            <button
              type="button"
              onPointerDown={handleTap}
              disabled={phase !== 'repeating'}
              className={`flex h-40 w-40 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-sm font-semibold transition select-none ${
                activeFlash
                  ? 'scale-95 border-sr-accent bg-sr-accent/20 text-sr-ink'
                  : phase === 'repeating'
                    ? 'border-sr-line-2 bg-sr-surface text-sr-ink shadow-sm hover:bg-sr-surface-3 active:scale-95'
                    : 'cursor-not-allowed border-sr-line bg-sr-surface/50 text-sr-ink-3'
              }`}
            >
              <span>TAP</span>
              <span className="mt-1 text-[11px] font-normal text-sr-ink-2">Space / Click / MIDI</span>
            </button>

            <button
              type="button"
              onClick={startGame}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-5 py-2 text-xs font-semibold text-sr-surface transition hover:opacity-90"
            >
              {phase === 'ready' ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Start Game
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  {phase === 'gameover' ? 'Try Again' : 'Restart'}
                </>
              )}
            </button>
          </div>
        </main>
      </div>
    </>
  )
}
