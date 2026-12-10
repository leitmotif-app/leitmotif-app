import { AppBar } from '@/components'
import midiState from '@/features/midi'
import { getSynthStub } from '@/features/synth'
import { getKey, glyphs, KEY_SIGNATURE } from '@/features/theory'
import { useLazyStableRef } from '@/hooks'
import { MidiStateEvent } from '@/types'
import { Ear, Eye, RotateCcw, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Difficulty = 'easy' | 'medium' | 'hard'

const WHITE_OFFSETS = new Set([0, 2, 4, 5, 7, 9, 11])

function getPool(difficulty: Difficulty): number[] {
  const min = difficulty === 'hard' ? 48 : 60
  const max = 72
  const notes: number[] = []
  for (let m = min; m <= max; m++) {
    if (difficulty === 'easy' && !WHITE_OFFSETS.has(m % 12)) continue
    notes.push(m)
  }
  return notes
}

function midiToTrebleRow(midi: number): number {
  const stepMap: Record<number, number> = {
    0: 0,
    1: 0,
    2: 1,
    3: 1,
    4: 2,
    5: 3,
    6: 3,
    7: 4,
    8: 4,
    9: 5,
    10: 5,
    11: 6,
  }
  const octave = Math.floor(midi / 12) - 1
  const step = stepMap[midi % 12] ?? 0
  return 5 * 7 + 3 - (octave * 7 + step)
}

export default function GuessNotePage() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [difficulty, setDifficulty] = useState<Difficulty>('easy')
  const [audioOnly, setAudioOnly] = useState(false)
  const [target, setTarget] = useState<number>(60)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [misses, setMisses] = useState(0)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const pool = useMemo(() => getPool(difficulty), [difficulty])

  const playTarget = useCallback(
    (midi: number) => {
      synth.playNote(midi, 90)
      window.setTimeout(() => synth.stopNote(midi), 650)
    },
    [synth],
  )

  const nextRound = useCallback(
    (avoid?: number) => {
      let next = pool[Math.floor(Math.random() * pool.length)]
      if (pool.length > 1 && next === avoid) {
        next = pool[(pool.indexOf(next) + 1) % pool.length]
      }
      setTarget(next)
      playTarget(next)
    },
    [pool, playTarget],
  )

  useEffect(() => {
    const t = window.setTimeout(() => {
      nextRound()
    }, 120)
    return () => window.clearTimeout(t)
  }, [difficulty]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleGuess = useCallback(
    (midi: number) => {
      if (midi === target || (audioOnly && midi % 12 === target % 12)) {
        setScore((s) => s + 1)
        setStreak((st) => st + 1)
        setFeedback('hit')
        window.setTimeout(() => {
          synth.stopNote(midi)
          setFeedback(null)
          nextRound(target)
        }, 900)
      } else {
        setMisses((m) => m + 1)
        setStreak(0)
        setFeedback('miss')
      }
    },
    [target, audioOnly, nextRound, synth],
  )

  useEffect(() => {
    const onMidi = ({ type, note }: MidiStateEvent) => {
      if (type === 'down') handleGuess(note)
    }
    midiState.subscribe(onMidi)
    return () => midiState.unsubscribe(onMidi)
  }, [handleGuess])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    ctx.fillStyle = audioOnly ? '#141418' : '#faf7f0'
    ctx.fillRect(0, 0, w, h)

    if (audioOnly) {
      ctx.fillStyle = '#a1a1aa'
      ctx.font = '600 15px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Audio Only — Listen & guess the note!', w / 2, h / 2)
      return
    }

    const staffSpace = 14
    const halfSpace = staffSpace / 2
    const staffTopY = h / 2 - staffSpace * 2

    if (difficulty !== 'hard') {
      const lineIndices = difficulty === 'medium' ? [0, 4] : [0, 1, 2, 3, 4]
      ctx.strokeStyle = '#27272a'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (const i of lineIndices) {
        const y = staffTopY + i * staffSpace
        ctx.moveTo(40, y)
        ctx.lineTo(w - 40, y)
      }
      ctx.stroke()
    }

    ctx.fillStyle = '#111111'
    ctx.font = `${staffSpace * 4}px Leland`
    ctx.fillText(glyphs.gClef, 54, staffTopY + staffSpace * 3)

    const x = w / 2
    const row = midiToTrebleRow(target)
    const y = staffTopY + row * halfSpace

    if (row < 0 || row > 8) {
      ctx.strokeStyle = '#111111'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      if (row < 0) {
        for (let r = row % 2 === 0 ? row : row + 1; r <= -2; r += 2) {
          const ly = staffTopY + r * halfSpace
          ctx.moveTo(x - 14, ly)
          ctx.lineTo(x + 14, ly)
        }
      } else {
        for (let r = 10; r <= (row % 2 === 0 ? row : row - 1); r += 2) {
          const ly = staffTopY + r * halfSpace
          ctx.moveTo(x - 14, ly)
          ctx.lineTo(x + 14, ly)
        }
      }
      ctx.stroke()
    }

    ctx.fillStyle =
      feedback === 'hit' ? '#16a34a' : feedback === 'miss' ? '#dc2626' : '#111111'
    ctx.font = `${staffSpace * 4}px Leland`
    ctx.fillText(glyphs.noteheadBlack, x - 7, y)
  }, [target, audioOnly, difficulty, feedback])

  return (
    <>
      <title>Guess the Note</title>
      <div className="flex min-h-screen flex-col bg-[#0b0b0e] text-zinc-100">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white">Guess the Note</h1>
              <p className="text-xs text-zinc-400">
                Identify the note by sight or switch to Audio Only for perfect-pitch ear training.
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs">
              <span className="rounded-full border border-white/10 bg-[#141418] px-3 py-1 text-emerald-400">
                Score: {score}
              </span>
              <span className="rounded-full border border-white/10 bg-[#141418] px-3 py-1 text-violet-300">
                Streak: {streak}
              </span>
              <span className="rounded-full border border-white/10 bg-[#141418] px-3 py-1 text-red-400">
                Misses: {misses}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-4">
            <div className="flex items-center gap-2">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                    difficulty === d
                      ? 'bg-white text-black'
                      : 'border border-white/15 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => playTarget(60)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              >
                <span>Ref C4</span>
              </button>
              <button
                type="button"
                onClick={() => playTarget(target)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              >
                <Volume2 size={14} />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => setAudioOnly((a) => !a)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  audioOnly
                    ? 'bg-violet-500 text-white'
                    : 'border border-white/15 text-zinc-200 hover:bg-white/10'
                }`}
              >
                {audioOnly ? <Ear size={14} /> : <Eye size={14} />}
                <span>{audioOnly ? 'Audio Only' : 'Visual + Audio'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setScore(0)
                  setStreak(0)
                  setMisses(0)
                  nextRound()
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div
            className={`overflow-hidden rounded-2xl border shadow-xl transition ${
              feedback === 'hit'
                ? 'border-emerald-400/60 shadow-[0_0_24px_rgba(52,211,153,0.25)]'
                : feedback === 'miss'
                  ? 'border-red-400/60'
                  : 'border-white/10'
            }`}
          >
            <canvas ref={canvasRef} width={832} height={220} className="h-auto w-full" />
          </div>

          <div className="flex h-6 items-center justify-center">
            {feedback === 'hit' && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-0.5 text-xs font-semibold text-emerald-300">
                Correct!
              </span>
            )}
            {feedback === 'miss' && (
              <span className="rounded-full border border-red-400/40 bg-red-500/20 px-3 py-0.5 text-xs font-semibold text-red-300">
                Try again
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/10 bg-[#0c0c0f] p-3 shadow-inner">
            {pool.map((midi) => {
              const label = getKey(midi, 'C' as KEY_SIGNATURE)
              const isSharp = label.includes('#')
              return (
                <button
                  key={midi}
                  type="button"
                  onPointerDown={() => {
                    synth.playNote(midi, 85)
                    handleGuess(midi)
                  }}
                  onPointerUp={() => synth.stopNote(midi)}
                  className={`cursor-pointer rounded-b-lg font-semibold shadow-sm transition-all duration-100 active:translate-y-[2px] active:bg-[#38bdf8] active:text-black ${
                    isSharp
                      ? 'flex h-14 w-8 flex-col items-center justify-end bg-[#1c1c24] pb-1.5 text-[10px] text-zinc-200 hover:bg-[#2a2a36]'
                      : 'flex h-20 w-10 flex-col items-center justify-end bg-[#f4f4f6] pb-2 text-[11px] text-black/70 hover:bg-white'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </main>
      </div>
    </>
  )
}
