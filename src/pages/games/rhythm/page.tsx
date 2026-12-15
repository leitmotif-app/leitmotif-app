import { AppBar } from '@/components'
import { Pause, Play, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GameHeader, playMetronomeClick, playPercussionHit, useMidiNoteListener } from '../shared'

type Difficulty = 'basic' | 'eighths' | 'syncopated'

function generateBar(diff: Difficulty): number[] {
  // 16 sixteenth-note slots in a 4/4 bar
  if (diff === 'basic') {
    const options = [
      [0, 4, 8, 12],
      [0, 4, 8],
      [0, 8, 12],
    ]
    return options[Math.floor(Math.random() * options.length)]
  }
  if (diff === 'eighths') {
    const slots = [0]
    for (let s = 2; s < 16; s += 2) {
      if (Math.random() > 0.35) slots.push(s)
    }
    return slots
  }
  const slots = [0]
  for (let s = 1; s < 16; s++) {
    if (s % 4 === 0 || Math.random() > 0.65) slots.push(s)
  }
  return slots
}

export default function RhythmModePage() {
  const [bpm, setBpm] = useState(85)
  const [difficulty, setDifficulty] = useState<Difficulty>('eighths')
  const [isRunning, setIsRunning] = useState(false)
  const [targets, setTargets] = useState<number[]>(() => generateBar('eighths'))
  const [currentStep, setCurrentStep] = useState(-1)
  const [hitSteps, setHitSteps] = useState<number[]>([])
  const [lastJudgment, setLastJudgment] = useState<'Perfect' | 'Good' | 'Miss' | null>(null)
  const [stats, setStats] = useState({ hits: 0, misses: 0 })
  const barStartRef = useRef<number>(0)

  const stepMs = ((60 / bpm) * 1000) / 4 // 16th-note duration

  const regenerate = useCallback(() => {
    setTargets(generateBar(difficulty))
    setHitSteps([])
    setLastJudgment(null)
  }, [difficulty])

  useEffect(() => {
    regenerate()
  }, [regenerate])

  useEffect(() => {
    if (!isRunning) {
      setCurrentStep(-1)
      return
    }
    let step = 0
    barStartRef.current = performance.now()
    playMetronomeClick(true)
    setCurrentStep(0)

    const id = setInterval(() => {
      step = (step + 1) % 16
      if (step === 0) {
        barStartRef.current = performance.now()
        setHitSteps([])
      }
      if (step % 4 === 0) {
        playMetronomeClick(step === 0)
      }
      setCurrentStep(step)
    }, stepMs)

    return () => clearInterval(id)
  }, [isRunning, stepMs])

  const handleTap = useCallback(() => {
    if (!isRunning) return
    playPercussionHit(false)
    const elapsed = performance.now() - barStartRef.current
    const nearestStep = Math.round(elapsed / stepMs) % 16

    // Find closest target step
    let bestTarget = -1
    let minDiff = Infinity
    for (const t of targets) {
      const diff = Math.abs(t - nearestStep)
      if (diff < minDiff) {
        minDiff = diff
        bestTarget = t
      }
    }

    const timingDiffMs = Math.abs(elapsed - bestTarget * stepMs)
    if (bestTarget !== -1 && timingDiffMs <= Math.max(135, stepMs * 0.9) && !hitSteps.includes(bestTarget)) {
      setHitSteps((prev) => [...prev, bestTarget])
      setStats((s) => ({ ...s, hits: s.hits + 1 }))
      setLastJudgment(timingDiffMs <= 65 ? 'Perfect' : 'Good')
    } else {
      setStats((s) => ({ ...s, misses: s.misses + 1 }))
      setLastJudgment('Miss')
    }
  }, [isRunning, stepMs, targets, hitSteps])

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

  useMidiNoteListener(() => handleTap())

  return (
    <>
      <title>Pulse Lab | Leitmotif</title>
      <div className="lm-studio-bg flex min-h-screen flex-col text-sr-ink">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Pulse Lab"
            subtitle="Tap along with the highlighted beats using Spacebar, Tap Pad, or MIDI. No instrument required."
            badges={
              <>
                <span className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  Hits: {stats.hits}
                </span>
                <span className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1 text-red-500 dark:text-red-400">
                  Misses: {stats.misses}
                </span>
              </>
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-sr-line bg-sr-surface-2/90 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-4 py-1.5 text-xs font-semibold text-sr-surface transition hover:opacity-90"
              >
                {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isRunning ? 'Stop' : 'Start'}
              </button>
              <button
                type="button"
                onClick={regenerate}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface px-3.5 py-1.5 text-xs font-medium text-sr-ink transition hover:bg-sr-surface-3"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                New Pattern
              </button>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="rounded-full border border-sr-line bg-sr-surface px-3 py-1.5 text-xs text-sr-ink"
              >
                <option value="basic">Quarter &amp; Half</option>
                <option value="eighths">Eighth Notes</option>
                <option value="syncopated">Syncopated</option>
              </select>
            </div>

            <label className="flex items-center gap-2 font-mono text-xs text-sr-ink-2">
              <span>{bpm} BPM</span>
              <input
                type="range"
                min={60}
                max={140}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="accent-sr-accent"
              />
            </label>
          </div>

          {/* 16-Step Visual Beat Grid */}
          <div className="rounded-[24px] border border-sr-line bg-sr-surface-2/90 p-6">
            <div className="mb-3 flex items-center justify-between text-xs text-sr-ink-2">
              <span>4/4 Measure (16th grid)</span>
              {lastJudgment && (
                <span
                  className={
                    lastJudgment === 'Perfect'
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : lastJudgment === 'Good'
                        ? 'font-semibold text-indigo-600 dark:text-indigo-300'
                        : 'font-semibold text-red-500 dark:text-red-400'
                  }
                >
                  {lastJudgment}
                </span>
              )}
            </div>
            <div className="grid grid-cols-16 gap-1.5">
              {Array.from({ length: 16 }).map((_, step) => {
                const isTarget = targets.includes(step)
                const isHit = hitSteps.includes(step)
                const isPlayhead = currentStep === step
                return (
                  <div
                    key={step}
                    className={`flex h-16 flex-col items-center justify-between rounded-xl border p-1.5 transition ${
                      isPlayhead
                        ? 'border-sr-ink bg-sr-surface shadow-sm'
                        : step % 4 === 0
                          ? 'border-sr-line-2 bg-sr-surface/70'
                          : 'border-sr-line bg-sr-surface/40'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-sr-ink-3">
                      {step % 4 === 0 ? step / 4 + 1 : '·'}
                    </span>
                    <div
                      className={`h-4 w-4 rounded-full ${
                        isHit
                          ? 'bg-emerald-500'
                          : isTarget
                            ? 'bg-sr-accent'
                            : 'bg-sr-line'
                      }`}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          <button
            type="button"
            onPointerDown={handleTap}
            disabled={!isRunning}
            className="mx-auto flex h-24 w-full max-w-sm cursor-pointer items-center justify-center rounded-[22px] border border-sr-line bg-sr-surface-2 text-sm font-semibold text-sr-ink shadow-sm transition hover:bg-sr-surface-3 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Tap Here (or Press Spacebar)
          </button>
        </main>
      </div>
    </>
  )
}
