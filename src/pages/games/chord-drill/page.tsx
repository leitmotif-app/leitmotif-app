import { AppBar } from '@/components'
import midiState from '@/features/midi'
import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import { MidiStateEvent } from '@/types'
import { CheckCircle2, Layers, RotateCcw, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { formatMidiNote, GameHeader, NOTE_NAMES, OnScreenPiano, StaffCanvas } from '../shared'

interface ChordPrompt {
  id: string
  label: string
  inversionLabel: string
  notes: number[]
  targetBassPc: number
  targetPcs: Set<number>
}

const CHORD_SPECS: Array<{ suffix: string; intervals: number[]; allow7th?: boolean }> = [
  { suffix: 'Major', intervals: [0, 4, 7] },
  { suffix: 'Minor', intervals: [0, 3, 7] },
  { suffix: '7', intervals: [0, 4, 7, 10], allow7th: true },
  { suffix: 'Maj7', intervals: [0, 4, 7, 11], allow7th: true },
  { suffix: 'Min7', intervals: [0, 3, 7, 10], allow7th: true },
]

function buildRandomChord(includeInversions: boolean): ChordPrompt {
  const rootIdx = Math.floor(Math.random() * 12)
  const spec = CHORD_SPECS[Math.floor(Math.random() * CHORD_SPECS.length)]
  const rootMidi = 60 + rootIdx // C4-B4
  const baseNotes = spec.intervals.map((iv) => rootMidi + iv)

  const maxInv = includeInversions ? 2 : 0
  const inv = Math.floor(Math.random() * (maxInv + 1))

  const voiced = [...baseNotes]
  for (let i = 0; i < inv; i++) {
    const lowest = voiced.shift()
    if (lowest !== undefined) voiced.push(lowest + 12)
  }
  voiced.sort((a, b) => a - b)

  const inversionLabel = inv === 0 ? 'Root position' : inv === 1 ? '1st inversion' : '2nd inversion'

  return {
    id: `${rootIdx}-${spec.suffix}-${inv}-${Math.random()}`,
    label: `${NOTE_NAMES[rootIdx]} ${spec.suffix}`,
    inversionLabel,
    notes: voiced,
    targetBassPc: voiced[0] % 12,
    targetPcs: new Set(voiced.map((n) => ((n % 12) + 12) % 12)),
  }
}

export default function ChordDrillPage() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [includeInversions, setIncludeInversions] = useState(true)
  const [showHint, setShowHint] = useState(false)
  const [prompt, setPrompt] = useState<ChordPrompt>(() => buildRandomChord(true))
  const [heldNotes, setHeldNotes] = useState<Set<number>>(() => new Set())
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)

  const nextChord = useCallback(
    (inv = includeInversions) => {
      setPrompt(buildRandomChord(inv))
      setHeldNotes(new Set())
      setFeedback(null)
    },
    [includeInversions],
  )

  const playPromptChord = useCallback(() => {
    prompt.notes.forEach((m) => {
      synth.playNote(m, 80)
      setTimeout(() => synth.stopNote(m), 650)
    })
  }, [prompt, synth])

  // Check if currently held notes satisfy the chord + inversion
  useEffect(() => {
    if (heldNotes.size === 0 || feedback === 'hit') return
    const sorted = Array.from(heldNotes).sort((a, b) => a - b)
    const heldPcs = new Set(sorted.map((n) => ((n % 12) + 12) % 12))
    const allPresent = Array.from(prompt.targetPcs).every((pc) => heldPcs.has(pc))
    const noExtra = Array.from(heldPcs).every((pc) => prompt.targetPcs.has(pc))
    const bassMatches = !includeInversions || ((sorted[0] % 12) + 12) % 12 === prompt.targetBassPc

    if (allPresent && noExtra && bassMatches) {
      setFeedback('hit')
      setScore((s) => s + 1)
      setStreak((st) => st + 1)
      const t = window.setTimeout(() => nextChord(), 520)
      return () => window.clearTimeout(t)
    }
  }, [heldNotes, prompt, includeInversions, feedback, nextChord])

  // Listen to physical MIDI / Mic
  useEffect(() => {
    const handler = (ev: MidiStateEvent) => {
      if (ev.type === 'down') {
        setHeldNotes((prev) => {
          const next = new Set(prev)
          next.add(ev.note)
          return next
        })
      } else if (ev.type === 'up') {
        setHeldNotes((prev) => {
          if (!prev.has(ev.note)) return prev
          const next = new Set(prev)
          next.delete(ev.note)
          return next
        })
      }
    }
    midiState.subscribe(handler)
    return () => midiState.unsubscribe(handler)
  }, [])

  const handlePianoDown = useCallback((midi: number) => {
    setHeldNotes((prev) => {
      const next = new Set(prev)
      next.add(midi)
      return next
    })
  }, [])

  const handlePianoUp = useCallback((midi: number) => {
    setHeldNotes((prev) => {
      if (!prev.has(midi)) return prev
      const next = new Set(prev)
      next.delete(midi)
      return next
    })
  }, [])

  const heldLabels = useMemo(
    () =>
      Array.from(heldNotes)
        .sort((a, b) => a - b)
        .map(formatMidiNote),
    [heldNotes],
  )

  return (
    <>
      <title>Chord Drill | Leitmotif</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Chord Drill"
            subtitle="Play all notes of the chord together on MIDI or hold multiple keys on A-K."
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
              <button
                type="button"
                onClick={playPromptChord}
                className="bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition hover:opacity-90"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Hear Chord
              </button>
              <button
                type="button"
                onClick={() => {
                  setStreak(0)
                  nextChord()
                }}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Skip
              </button>
              <label className="text-sr-ink-2 flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={includeInversions}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setIncludeInversions(checked)
                    nextChord(checked)
                  }}
                  className="accent-sr-accent"
                />
                Inversions
              </label>
              <label className="text-sr-ink-2 flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={showHint}
                  onChange={(e) => setShowHint(e.target.checked)}
                  className="accent-sr-accent"
                />
                Show voicing
              </label>
            </div>

            <span className="text-sr-ink-2 font-mono text-xs">
              Held: <strong className="text-sr-ink">{heldLabels.join(' · ') || 'None'}</strong>
            </span>
          </div>

          <div className="border-sr-line bg-sr-surface-2/90 flex flex-col items-center justify-between gap-4 rounded-[26px] border p-6 sm:flex-row">
            <div>
              <div className="text-sr-ink-2 inline-flex items-center gap-1.5 text-xs">
                <Layers className="h-3.5 w-3.5" />
                <span>{prompt.inversionLabel}</span>
              </div>
              <h2 className="text-sr-ink mt-1 text-3xl font-semibold tracking-tight">
                {prompt.label}
              </h2>
            </div>

            {feedback === 'hit' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm font-semibold text-emerald-500">
                <CheckCircle2 className="h-4 w-4" />
                Correct!
              </span>
            ) : (
              <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-3 py-1 font-mono text-xs">
                {showHint
                  ? prompt.notes.map(formatMidiNote).join(' · ')
                  : `${prompt.notes.length} notes`}
              </span>
            )}
          </div>

          <StaffCanvas
            notes={[]}
            chordNotes={showHint ? prompt.notes : Array.from(heldNotes)}
            feedback={feedback}
            showLabels={showHint}
            clef="grand"
          />

          <OnScreenPiano
            onPress={handlePianoDown}
            onRelease={handlePianoUp}
            highlightMidis={showHint ? new Set(prompt.notes) : heldNotes}
            showLabels={showHint}
          />
        </main>
      </div>
    </>
  )
}
