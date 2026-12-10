import { AppBar } from '@/components'
import midiState from '@/features/midi'
import { getSynthStub } from '@/features/synth'
import { getKey, glyphs, KEY_SIGNATURE } from '@/features/theory'
import { useLazyStableRef } from '@/hooks'
import { MidiStateEvent } from '@/types'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type RangePreset = { id: string; label: string; min: number; max: number }

const RANGE_PRESETS: RangePreset[] = [
  { id: 'c4-c5', label: 'C4 – C5 (1 Octave)', min: 60, max: 72 },
  { id: 'c3-c5', label: 'C3 – C5 (2 Octaves)', min: 48, max: 72 },
  { id: 'f3-g5', label: 'F3 – G5 (Grand Staff)', min: 53, max: 79 },
  { id: 'c3-c6', label: 'C3 – C6 (Wide)', min: 48, max: 84 },
]

// White-key MIDI offsets within an octave
const WHITE_OFFSETS = new Set([0, 2, 4, 5, 7, 9, 11])

function getWhiteKeysInRange(min: number, max: number): number[] {
  const keys: number[] = []
  for (let m = min; m <= max; m++) {
    if (WHITE_OFFSETS.has(m % 12)) keys.push(m)
  }
  return keys.length > 0 ? keys : [60]
}

function midiToTrebleRow(midi: number): number {
  const stepMap: Record<number, number> = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 }
  const octave = Math.floor(midi / 12) - 1
  const step = stepMap[midi % 12] ?? 0
  // E4 (midi 64) is bottom line = row 8; F5 (midi 77) is top line = row 0
  const diatonic = octave * 7 + step
  const f5Diatonic = 5 * 7 + 3
  return f5Diatonic - diatonic
}

export default function SightreadGamePage() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [bpm, setBpm] = useState(45)
  const [rangeId, setRangeId] = useState<string>('c4-c5')
  const [showLabels, setShowLabels] = useState(false)
  const [waitMode, setWaitMode] = useState(true)
  const [isRunning, setIsRunning] = useState(false)
  const [queue, setQueue] = useState<number[]>([])
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [misses, setMisses] = useState(0)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const range = useMemo(
    () => RANGE_PRESETS.find((r) => r.id === rangeId) ?? RANGE_PRESETS[0],
    [rangeId],
  )
  const pool = useMemo(() => getWhiteKeysInRange(range.min, range.max), [range])

  const pickRandomNote = useCallback(
    (avoid?: number) => {
      if (pool.length === 1) return pool[0]
      let next = pool[Math.floor(Math.random() * pool.length)]
      if (next === avoid) {
        next = pool[(pool.indexOf(next) + 1) % pool.length]
      }
      return next
    },
    [pool],
  )

  const resetGame = useCallback(() => {
    const initial: number[] = []
    for (let i = 0; i < 8; i++) {
      initial.push(pickRandomNote(initial[i - 1]))
    }
    setQueue(initial)
    setScore(0)
    setStreak(0)
    setMisses(0)
    setFeedback(null)
  }, [pickRandomNote])

  useEffect(() => {
    resetGame()
  }, [resetGame])

  // Advance beat timer when running (unless Wait Mode is enabled)
  useEffect(() => {
    if (!isRunning || waitMode) return
    const intervalMs = Math.max(250, Math.round((60 / bpm) * 1000))
    const id = window.setInterval(() => {
      setMisses((m) => m + 1)
      setStreak(0)
      setFeedback('miss')
      setQueue((prev) => {
        const rest = prev.slice(1)
        return [...rest, pickRandomNote(rest[rest.length - 1])]
      })
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [isRunning, waitMode, bpm, pickRandomNote])

  // Listen to MIDI / Microphone input
  useEffect(() => {
    const handleMidi = ({ type, note }: MidiStateEvent) => {
      if (type !== 'down') return
      setQueue((prev) => {
        if (prev.length === 0) return prev
        const target = prev[0]
        if (note === target) {
          setScore((s) => s + 1)
          setStreak((st) => st + 1)
          setFeedback('hit')
          const rest = prev.slice(1)
          return [...rest, pickRandomNote(rest[rest.length - 1])]
        }
        setMisses((m) => m + 1)
        setStreak(0)
        setFeedback('miss')
        return prev
      })
    }
    midiState.subscribe(handleMidi)
    return () => midiState.unsubscribe(handleMidi)
  }, [pickRandomNote])

  // Draw staff + upcoming notes on canvas
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    ctx.fillStyle = '#faf7f0'
    ctx.fillRect(0, 0, w, h)

    const staffSpace = 14
    const halfSpace = staffSpace / 2
    const staffTopY = h / 2 - staffSpace * 2

    // 5 staff lines
    ctx.strokeStyle = '#27272a'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let i = 0; i < 5; i++) {
      const y = staffTopY + i * staffSpace
      ctx.moveTo(24, y)
      ctx.lineTo(w - 24, y)
    }
    ctx.stroke()

    // Treble clef
    ctx.fillStyle = '#111111'
    ctx.font = `${staffSpace * 4}px Leland`
    ctx.fillText(glyphs.gClef, 34, staffTopY + staffSpace * 3)

    // Active target highlight band
    const targetX = 128
    ctx.fillStyle =
      feedback === 'hit'
        ? 'rgba(34, 197, 94, 0.28)'
        : feedback === 'miss'
          ? 'rgba(239, 68, 68, 0.28)'
          : 'rgba(121, 74, 227, 0.28)'
    ctx.beginPath()
    ctx.roundRect(targetX - 14, staffTopY - 18, 28, staffSpace * 4 + 36, 4)
    ctx.fill()

    // Draw queued notes
    queue.forEach((midi, idx) => {
      const x = targetX + idx * 78
      if (x > w - 36) return
      const row = midiToTrebleRow(midi)
      const y = staffTopY + row * halfSpace

      // Ledger lines
      if (row < 0 || row > 8) {
        ctx.strokeStyle = '#111111'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        if (row < 0) {
          for (let r = row % 2 === 0 ? row : row + 1; r <= -2; r += 2) {
            const ly = staffTopY + r * halfSpace
            ctx.moveTo(x - 12, ly)
            ctx.lineTo(x + 12, ly)
          }
        } else {
          for (let r = 10; r <= (row % 2 === 0 ? row : row - 1); r += 2) {
            const ly = staffTopY + r * halfSpace
            ctx.moveTo(x - 12, ly)
            ctx.lineTo(x + 12, ly)
          }
        }
        ctx.stroke()
      }

      ctx.fillStyle = idx === 0 ? '#111111' : '#52525b'
      ctx.font = `${staffSpace * 4}px Leland`
      ctx.fillText(glyphs.noteheadBlack, x - 7, y)

      if (showLabels) {
        const label = getKey(midi, 'C' as KEY_SIGNATURE)
        ctx.save()
        ctx.fillStyle = idx === 0 ? '#794ae3' : '#52525b'
        ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(label, x, Math.min(staffTopY - 14, y - 14))
        ctx.restore()
      }
    })
  }, [queue, feedback, showLabels])

  const targetMidi = queue[0] ?? 60
  const targetName = getKey(targetMidi, 'C' as KEY_SIGNATURE)

  return (
    <>
      <title>Sightread</title>
      <div className="flex min-h-screen flex-col bg-[#0b0b0e] text-zinc-100">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white">Sightread</h1>
              <p className="text-xs text-zinc-400">
                Play the highlighted note on your MIDI keyboard, microphone, or keys below.
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs">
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

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-zinc-200"
              >
                {isRunning ? <Pause size={14} /> : <Play size={14} />}
                <span>{isRunning ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={resetGame}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <span className="font-medium">BPM: {bpm}</span>
                <input
                  type="range"
                  min={20}
                  max={140}
                  step={5}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-28 accent-violet-400"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={waitMode}
                  onChange={(e) => setWaitMode(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
                <span>Wait for note</span>
              </label>

              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="h-3.5 w-3.5 accent-violet-400"
                />
                <span>Note names</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <span className="font-medium">Range</span>
                <select
                  value={rangeId}
                  onChange={(e) => setRangeId(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0b0b0e] px-2.5 py-1 text-xs text-white outline-none"
                >
                  {RANGE_PRESETS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Staff Canvas */}
          <div
            className={`overflow-hidden rounded-2xl border shadow-xl transition ${
              feedback === 'hit'
                ? 'border-emerald-400/60 shadow-[0_0_24px_rgba(52,211,153,0.25)]'
                : feedback === 'miss'
                  ? 'border-red-400/60'
                  : 'border-white/10'
            }`}
          >
            <canvas ref={canvasRef} width={832} height={240} className="h-auto w-full" />
          </div>

          <div className="flex h-6 items-center justify-center">
            {feedback === 'hit' && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-0.5 text-xs font-semibold text-emerald-300">
                Correct!
              </span>
            )}
            {feedback === 'miss' && (
              <span className="rounded-full border border-red-400/40 bg-red-500/20 px-3 py-0.5 text-xs font-semibold text-red-300">
                Miss
              </span>
            )}
          </div>

          {/* On-screen clickable piano keys */}
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/10 bg-[#0c0c0f] p-3 shadow-inner">
            {pool.map((midi) => {
              const label = getKey(midi, 'C' as KEY_SIGNATURE)
              return (
                <button
                  key={midi}
                  type="button"
                  onPointerDown={() => {
                    synth.playNote(midi, 85)
                    midiState.press(midi, 85)
                  }}
                  onPointerUp={() => {
                    synth.stopNote(midi)
                    midiState.release(midi)
                  }}
                  className="flex h-20 w-10 cursor-pointer flex-col items-center justify-end rounded-b-lg bg-[#f4f4f6] pb-2 text-[11px] font-semibold text-black/65 shadow-sm transition-all duration-100 hover:bg-white active:translate-y-[2px] active:bg-[#38bdf8] active:text-black"
                >
                  {label}
                </button>
              )
            })}
          </div>
          <p className="text-center font-mono text-[11px] text-zinc-500">
            Current target: {targetName}
          </p>
        </main>
      </div>
    </>
  )
}
