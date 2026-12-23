import midiState from '@/features/midi'
import { getSynthStub } from '@/features/synth'
import { glyphs } from '@/features/theory'
import { useLazyStableRef } from '@/hooks'
import { MidiStateEvent } from '@/types'
import { isBrowser } from '@/utils'
import clsx from 'clsx'
import { ChevronLeft } from 'lucide-react'
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const DIATONIC_STEPS: Array<{ step: number; accidental: '#' | 'b' | null }> = [
  { step: 0, accidental: null }, // C
  { step: 0, accidental: '#' }, // C#
  { step: 1, accidental: null }, // D
  { step: 2, accidental: 'b' }, // Eb
  { step: 2, accidental: null }, // E
  { step: 3, accidental: null }, // F
  { step: 3, accidental: '#' }, // F#
  { step: 4, accidental: null }, // G
  { step: 5, accidental: 'b' }, // Ab
  { step: 5, accidental: null }, // A
  { step: 6, accidental: 'b' }, // Bb
  { step: 6, accidental: null }, // B
]

export function formatMidiNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`
}

export type ClefMode = 'treble' | 'bass' | 'grand'

export function midiToTrebleRow(midi: number): { row: number; accidental: '#' | 'b' | null } {
  const octave = Math.floor(midi / 12) - 1
  const pc = ((midi % 12) + 12) % 12
  const { step, accidental } = DIATONIC_STEPS[pc]
  // F5 (midi 77) is top line = row 0; E4 (midi 64) is bottom line = row 8
  const diatonic = octave * 7 + step
  const f5Diatonic = 5 * 7 + 3
  return { row: f5Diatonic - diatonic, accidental }
}

export function midiToBassRow(midi: number): { row: number; accidental: '#' | 'b' | null } {
  const octave = Math.floor(midi / 12) - 1
  const pc = ((midi % 12) + 12) % 12
  const { step, accidental } = DIATONIC_STEPS[pc]
  // A3 (midi 57) is top line = row 0; G2 (midi 43) is bottom line = row 8
  const diatonic = octave * 7 + step
  const a3Diatonic = 3 * 7 + 5
  return { row: a3Diatonic - diatonic, accidental }
}

export function ClefToggle({
  value,
  onChange,
  includeGrand = true,
}: {
  value: ClefMode
  onChange: (clef: ClefMode) => void
  includeGrand?: boolean
}) {
  const options: Array<{ id: ClefMode; label: string }> = includeGrand
    ? [
        { id: 'treble', label: 'Treble' },
        { id: 'bass', label: 'Bass' },
        { id: 'grand', label: 'Grand' },
      ]
    : [
        { id: 'treble', label: 'Treble' },
        { id: 'bass', label: 'Bass' },
      ]
  return (
    <div className="border-sr-line bg-sr-surface inline-flex items-center rounded-full border p-0.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={clsx(
            'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition',
            value === opt.id
              ? 'bg-sr-ink text-sr-surface shadow-xs'
              : 'text-sr-ink-2 hover:text-sr-ink',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

export function getDailyDateKey(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getDailySeed(): number {
  const key = getDailyDateKey()
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

let sharedAudioCtx: AudioContext | null = null
function getAudioCtx(): AudioContext | null {
  if (!isBrowser()) return null
  if (!sharedAudioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (Ctx) sharedAudioCtx = new Ctx()
  }
  if (sharedAudioCtx?.state === 'suspended') {
    void sharedAudioCtx.resume()
  }
  return sharedAudioCtx
}

export function playMetronomeClick(accent = false): void {
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(accent ? 1100 : 780, now)
  gain.gain.setValueAtTime(accent ? 0.2 : 0.12, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.06)
}

export function playPercussionHit(accent = false): void {
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(accent ? 520 : 390, now)
  osc.frequency.exponentialRampToValueAtTime(140, now + 0.08)
  gain.gain.setValueAtTime(0.28, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.095)
}

export function useMidiNoteListener(onNoteDown: (midi: number) => void): void {
  const cbRef = useRef(onNoteDown)
  cbRef.current = onNoteDown

  useEffect(() => {
    const handler = (ev: MidiStateEvent) => {
      if (ev.type === 'down') {
        cbRef.current(ev.note)
      }
    }
    midiState.subscribe(handler)
    return () => {
      midiState.unsubscribe(handler)
    }
  }, [])
}

export function GameHeader({
  title,
  subtitle,
  badges,
}: {
  title: string
  subtitle: string
  badges?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <Link
          to="/games"
          className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:text-sr-ink inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Games</span>
        </Link>
        <h1 className="text-sr-ink mt-2.5 text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
          {title}
        </h1>
        <p className="text-sr-ink-2 mt-1 text-[13px]">{subtitle}</p>
      </div>
      {badges && (
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">{badges}</div>
      )}
    </div>
  )
}

export interface StaffCanvasProps {
  notes: number[]
  activeIndex?: number
  feedback?: 'hit' | 'miss' | null
  showLabels?: boolean
  completedMask?: boolean[]
  clef?: ClefMode
  chordNotes?: number[]
}

function drawNoteWithLedgers(
  ctx: CanvasRenderingContext2D,
  midi: number,
  x: number,
  staffTopY: number,
  staffSpace: number,
  useBass: boolean,
  color: string,
  labelColor?: string,
) {
  const halfSpace = staffSpace / 2
  const { row, accidental } = useBass ? midiToBassRow(midi) : midiToTrebleRow(midi)
  const y = staffTopY + row * halfSpace

  if (row < 0 || row > 8) {
    ctx.strokeStyle = '#111111'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    if (row < 0) {
      for (let r = row % 2 === 0 ? row : row + 1; r <= -2; r += 2) {
        const ly = staffTopY + r * halfSpace
        ctx.moveTo(x - 13, ly)
        ctx.lineTo(x + 13, ly)
      }
    } else {
      for (let r = 10; r <= (row % 2 === 0 ? row : row - 1); r += 2) {
        const ly = staffTopY + r * halfSpace
        ctx.moveTo(x - 13, ly)
        ctx.lineTo(x + 13, ly)
      }
    }
    ctx.stroke()
  }

  ctx.fillStyle = color
  if (accidental) {
    ctx.font = `${staffSpace * 3.4}px Leland`
    ctx.fillText(accidental === '#' ? glyphs.accidentalSharp : glyphs.accidentalFlat, x - 20, y)
  }

  ctx.font = `${staffSpace * 4}px Leland`
  ctx.fillText(glyphs.noteheadBlack, x - 7, y)

  if (labelColor) {
    ctx.save()
    ctx.fillStyle = labelColor
    ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(formatMidiNote(midi), x, Math.min(staffTopY - 14, y - 14))
    ctx.restore()
  }
}

export function StaffCanvas({
  notes,
  activeIndex = 0,
  feedback = null,
  showLabels = false,
  completedMask,
  clef = 'treble',
  chordNotes,
}: StaffCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const canvasHeight = clef === 'grand' ? 270 : 210

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let cancelled = false

    const draw = () => {
      if (cancelled) return
      const w = canvas.width
      const h = canvas.height
      ctx.fillStyle = '#faf7f0'
      ctx.fillRect(0, 0, w, h)

      const staffSpace = clef === 'grand' ? 12 : 15
      const trebleTopY = clef === 'grand' ? 42 : h / 2 - staffSpace * 2
      const bassTopY = clef === 'grand' ? trebleTopY + staffSpace * 4 + 54 : h / 2 - staffSpace * 2

      const drawFiveLines = (topY: number) => {
        ctx.strokeStyle = '#27272a'
        ctx.lineWidth = 1.25
        ctx.beginPath()
        for (let i = 0; i < 5; i++) {
          const y = topY + i * staffSpace
          ctx.moveTo(28, y)
          ctx.lineTo(w - 24, y)
        }
        ctx.stroke()
      }

      if (clef === 'treble' || clef === 'grand') {
        drawFiveLines(trebleTopY)
        ctx.fillStyle = '#111111'
        ctx.font = `${staffSpace * 4}px Leland`
        ctx.fillText(glyphs.gClef, 36, trebleTopY + staffSpace * 3)
      }

      if (clef === 'bass' || clef === 'grand') {
        drawFiveLines(bassTopY)
        ctx.fillStyle = '#111111'
        ctx.font = `${staffSpace * 4}px Leland`
        ctx.fillText(glyphs.fClef, 36, bassTopY + staffSpace)
      }

      if (clef === 'grand') {
        ctx.strokeStyle = '#27272a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(28, trebleTopY)
        ctx.lineTo(28, bassTopY + staffSpace * 4)
        ctx.stroke()
      }

      const startX = 132

      if (chordNotes && chordNotes.length > 0) {
        const bandTop = clef === 'grand' ? trebleTopY - 18 : trebleTopY - 22
        const bandHeight =
          clef === 'grand' ? bassTopY + staffSpace * 4 - trebleTopY + 36 : staffSpace * 4 + 44
        ctx.fillStyle =
          feedback === 'hit'
            ? 'rgba(34, 197, 94, 0.26)'
            : feedback === 'miss'
              ? 'rgba(239, 68, 68, 0.26)'
              : 'rgba(56, 189, 248, 0.22)'
        ctx.beginPath()
        ctx.roundRect(w / 2 - 34, bandTop, 68, bandHeight, 8)
        ctx.fill()

        const sorted = [...chordNotes].sort((a, b) => a - b)
        sorted.forEach((midi, idx) => {
          const useBass = clef === 'bass' || (clef === 'grand' && midi < 60)
          const targetTopY = useBass ? bassTopY : trebleTopY
          const offsetX = idx > 0 && Math.abs(midi - sorted[idx - 1]) <= 2 ? 15 : 0
          drawNoteWithLedgers(
            ctx,
            midi,
            w / 2 + offsetX,
            targetTopY,
            staffSpace,
            useBass,
            '#111111',
            showLabels ? '#0a84ff' : undefined,
          )
        })
        return
      }

      const visibleNotes = notes.slice(activeIndex, activeIndex + 8)
      const stepX = Math.min(82, (w - startX - 40) / Math.max(1, visibleNotes.length))

      const bandTop = trebleTopY - 20
      const bandHeight =
        clef === 'grand' ? bassTopY + staffSpace * 4 - trebleTopY + 40 : staffSpace * 4 + 40
      ctx.fillStyle =
        feedback === 'hit'
          ? 'rgba(34, 197, 94, 0.26)'
          : feedback === 'miss'
            ? 'rgba(239, 68, 68, 0.26)'
            : 'rgba(56, 189, 248, 0.22)'
      ctx.beginPath()
      ctx.roundRect(startX - 16, bandTop, 32, bandHeight, 6)
      ctx.fill()

      visibleNotes.forEach((midi, idx) => {
        const x = startX + idx * stepX
        const useBass = clef === 'bass' || (clef === 'grand' && midi < 60)
        const targetTopY = useBass ? bassTopY : trebleTopY
        const globalIdx = activeIndex + idx
        const isDone = completedMask?.[globalIdx]
        const noteColor = isDone ? '#16a34a' : idx === 0 ? '#111111' : '#71717a'
        const labelColor = showLabels ? (idx === 0 ? '#0a84ff' : '#52525b') : undefined
        drawNoteWithLedgers(ctx, midi, x, targetTopY, staffSpace, useBass, noteColor, labelColor)
      })
    }

    draw()

    // Redraw once Leland SMuFL font finishes loading to prevent missing-glyph boxes on initial load
    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.load('48px Leland').then(() => {
        if (!cancelled) draw()
      })
      void document.fonts.ready.then(() => {
        if (!cancelled) draw()
      })
    }

    return () => {
      cancelled = true
    }
  }, [notes, activeIndex, feedback, showLabels, completedMask, clef, chordNotes])

  return (
    <div className="border-sr-line overflow-hidden rounded-[22px] border bg-[#faf7f0] shadow-sm">
      <canvas ref={canvasRef} width={820} height={canvasHeight} className="h-auto w-full" />
    </div>
  )
}

const WHITE_KEY_OFFSETS = [0, 2, 4, 5, 7, 9, 11]
const WHITE_KEY_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const BLACK_KEY_DEFS = [
  { offset: 1, afterIdx: 0 },
  { offset: 3, afterIdx: 1 },
  { offset: 6, afterIdx: 3 },
  { offset: 8, afterIdx: 4 },
  { offset: 10, afterIdx: 5 },
]

// Physical key codes keep piano fingerings identical across QWERTY, QWERTZ (DE), AZERTY (FR), etc.
const PIANO_CODE_REL: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyI: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
  BracketRight: 18,
}

export function OnScreenPiano({
  onPress,
  onRelease,
  highlightMidi,
  highlightMidis,
  showLabels = false,
  defaultOctave = 4,
}: {
  onPress: (midi: number) => void
  onRelease?: (midi: number) => void
  highlightMidi?: number | null
  highlightMidis?: Set<number>
  showLabels?: boolean
  defaultOctave?: number
}) {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [baseOctave, setBaseOctave] = useState(defaultOctave)
  const [pressedMidis, setPressedMidis] = useState<Set<number>>(() => new Set())
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress
  const onReleaseRef = useRef(onRelease)
  onReleaseRef.current = onRelease

  useEffect(() => {
    setBaseOctave(defaultOctave)
  }, [defaultOctave])

  const baseMidi = (baseOctave + 1) * 12

  const whiteKeys = Array.from({ length: 15 }, (_, i) => {
    const octShift = Math.floor(i / 7)
    const idx = i % 7
    const oct = baseOctave + octShift
    return {
      midi: baseMidi + octShift * 12 + WHITE_KEY_OFFSETS[idx],
      label: `${WHITE_KEY_NAMES[idx]}${oct}`,
    }
  })

  const blackKeys = [0, 1].flatMap((octShift) =>
    BLACK_KEY_DEFS.map((bk) => ({
      midi: baseMidi + octShift * 12 + bk.offset,
      afterWhiteIdx: octShift * 7 + bk.afterIdx,
    })),
  )

  const triggerDown = useCallback(
    (midi: number) => {
      setPressedMidis((prev) => {
        if (prev.has(midi)) return prev
        const next = new Set(prev)
        next.add(midi)
        return next
      })
      synth.playNote(midi, 90)
      onPressRef.current(midi)
    },
    [synth],
  )

  const triggerUp = useCallback(
    (midi: number) => {
      setPressedMidis((prev) => {
        if (!prev.has(midi)) return prev
        const next = new Set(prev)
        next.delete(midi)
        return next
      })
      synth.stopNote(midi)
      onReleaseRef.current?.(midi)
    },
    [synth],
  )

  useEffect(() => {
    const releaseAllPressed = () => {
      setPressedMidis((prev) => {
        prev.forEach((m) => synth.stopNote(m))
        return prev.size > 0 ? new Set() : prev
      })
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.code === 'KeyZ' || e.key === 'ArrowDown') {
        if (e.key === 'ArrowDown') e.preventDefault()
        releaseAllPressed()
        setBaseOctave((o) => Math.max(1, o - 1))
        return
      }
      if (e.code === 'KeyX' || e.key === 'ArrowUp') {
        if (e.key === 'ArrowUp') e.preventDefault()
        releaseAllPressed()
        setBaseOctave((o) => Math.min(5, o + 1))
        return
      }
      const rel = PIANO_CODE_REL[e.code]
      if (rel !== undefined) {
        triggerDown(baseMidi + rel)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const rel = PIANO_CODE_REL[e.code]
      if (rel !== undefined) {
        triggerUp(baseMidi + rel)
      }
    }
    const onBlur = () => releaseAllPressed()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [baseMidi, synth, triggerDown, triggerUp])

  return (
    <div className="flex flex-col gap-2">
      <div className="text-sr-ink-2 flex items-center justify-between px-1 text-[11px]">
        <span>
          Range:{' '}
          <strong className="text-sr-ink font-mono">
            C{baseOctave}-C{baseOctave + 2}
          </strong>{' '}
          (↑/↓ or bottom-left keys shift octave)
        </span>
        <div className="border-sr-line bg-sr-surface-2 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5">
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.max(1, o - 1))}
            className="text-sr-ink-2 hover:bg-sr-surface hover:text-sr-ink cursor-pointer rounded-full px-2 py-0.5 font-mono text-[11px]"
          >
            Oct -
          </button>
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.min(5, o + 1))}
            className="text-sr-ink-2 hover:bg-sr-surface hover:text-sr-ink cursor-pointer rounded-full px-2 py-0.5 font-mono text-[11px]"
          >
            Oct +
          </button>
        </div>
      </div>

      <div className="border-sr-line bg-sr-surface-2 relative h-36 w-full overflow-hidden rounded-[22px] border p-2 shadow-inner select-none">
        <div className="relative flex h-full w-full gap-1">
          {whiteKeys.map((k) => {
            const isPressed = pressedMidis.has(k.midi)
            const isHinted = highlightMidi === k.midi || Boolean(highlightMidis?.has(k.midi))
            return (
              <button
                key={k.midi}
                type="button"
                onPointerDown={() => triggerDown(k.midi)}
                onPointerUp={() => triggerUp(k.midi)}
                onPointerLeave={() => isPressed && triggerUp(k.midi)}
                onPointerCancel={() => isPressed && triggerUp(k.midi)}
                className={clsx(
                  'relative flex h-full flex-1 cursor-pointer items-end justify-center rounded-b-lg border border-black/8 pb-2 text-[10px] font-semibold transition outline-none',
                  isPressed
                    ? 'translate-y-[1px] bg-[#8e8e93] text-white shadow-inner'
                    : isHinted
                      ? 'bg-sky-200 text-sky-950'
                      : 'bg-white text-zinc-500 hover:bg-zinc-50',
                )}
              >
                {showLabels || k.label.startsWith('C') ? k.label : ''}
              </button>
            )
          })}

          {blackKeys.map((bk) => {
            const isPressed = pressedMidis.has(bk.midi)
            const isHinted = highlightMidi === bk.midi || Boolean(highlightMidis?.has(bk.midi))
            const leftPct = ((bk.afterWhiteIdx + 0.68) / whiteKeys.length) * 100
            const widthPct = (0.64 / whiteKeys.length) * 100
            return (
              <button
                key={bk.midi}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation()
                  triggerDown(bk.midi)
                }}
                onPointerUp={(e) => {
                  e.stopPropagation()
                  triggerUp(bk.midi)
                }}
                onPointerLeave={() => isPressed && triggerUp(bk.midi)}
                onPointerCancel={() => isPressed && triggerUp(bk.midi)}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                className={clsx(
                  'absolute top-0 z-10 h-[58%] cursor-pointer rounded-b-md border border-black/60 shadow-md transition outline-none',
                  isPressed
                    ? 'translate-y-[1px] bg-[#3a3a3c] shadow-inner'
                    : isHinted
                      ? 'bg-[#0a84ff]'
                      : 'bg-zinc-900 hover:bg-zinc-800',
                )}
                aria-label={formatMidiNote(bk.midi)}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}

export interface ScaleDefinition {
  id: string
  name: string
  type: 'Major' | 'Minor' | 'Chromatic'
  notes: number[]
}

const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11, 12]
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10, 12]
const CHROMATIC_INTERVALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

export const ALL_SCALES: ScaleDefinition[] = [
  ...NOTE_NAMES.map((name, idx) => ({
    id: `maj-${name}`,
    name: `${name} Major`,
    type: 'Major' as const,
    notes: MAJOR_INTERVALS.map((iv) => 60 + idx + iv),
  })),
  ...NOTE_NAMES.map((name, idx) => ({
    id: `min-${name}`,
    name: `${name} Minor`,
    type: 'Minor' as const,
    notes: MINOR_INTERVALS.map((iv) => 60 + idx + iv),
  })),
  {
    id: 'chromatic-C',
    name: 'C Chromatic',
    type: 'Chromatic' as const,
    notes: CHROMATIC_INTERVALS.map((iv) => 60 + iv),
  },
]
