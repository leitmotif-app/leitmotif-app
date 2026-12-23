import { AppBar } from '@/components'
import { RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ALL_SCALES,
  ClefMode,
  ClefToggle,
  GameHeader,
  OnScreenPiano,
  playMetronomeClick,
  StaffCanvas,
  useMidiNoteListener,
} from '../shared'

export default function ScalePracticePage() {
  const [clef, setClef] = useState<ClefMode>('treble')
  const [scaleId, setScaleId] = useState(ALL_SCALES[0].id)
  const [noteIdx, setNoteIdx] = useState(0)
  const [completedCount, setCompletedCount] = useState(0)
  const [showLabels, setShowLabels] = useState(true)
  const [metronomeOn, setMetronomeOn] = useState(false)
  const [bpm, setBpm] = useState(80)
  const [feedback, setFeedback] = useState<'hit' | 'miss' | null>(null)

  const baseScale = useMemo(
    () => ALL_SCALES.find((s) => s.id === scaleId) ?? ALL_SCALES[0],
    [scaleId],
  )

  const notes = useMemo(
    () => (clef === 'bass' ? baseScale.notes.map((n) => n - 24) : baseScale.notes),
    [baseScale, clef],
  )

  useEffect(() => {
    setNoteIdx(0)
    setFeedback(null)
  }, [scaleId, clef])

  useEffect(() => {
    if (!metronomeOn) return
    let beat = 0
    playMetronomeClick(true)
    const id = setInterval(
      () => {
        beat = (beat + 1) % 4
        playMetronomeClick(beat === 0)
      },
      (60 / bpm) * 1000,
    )
    return () => clearInterval(id)
  }, [metronomeOn, bpm])

  const handleNote = useCallback(
    (midi: number) => {
      const target = notes[noteIdx]
      if (midi === target) {
        setFeedback('hit')
        const nextIdx = noteIdx + 1
        if (nextIdx >= notes.length) {
          setCompletedCount((c) => c + 1)
          setNoteIdx(0)
        } else {
          setNoteIdx(nextIdx)
        }
      } else {
        setFeedback('miss')
      }
      setTimeout(() => setFeedback(null), 180)
    },
    [notes, noteIdx],
  )

  useMidiNoteListener(handleNote)

  return (
    <>
      <title>Scale Studio | Leitmotif</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          <GameHeader
            title="Scale Studio"
            subtitle="Practice Major, Minor, and Chromatic scales across all keys with optional metronome sync."
            badges={
              <>
                <span className="border-sr-line bg-sr-surface-2 rounded-full border px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  Completed: {completedCount}
                </span>
                <span className="border-sr-line bg-sr-surface-2 text-sr-ink-2 rounded-full border px-3 py-1">
                  Note {noteIdx + 1} / {notes.length}
                </span>
              </>
            }
          />

          <div className="border-sr-line bg-sr-surface-2/90 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border p-4">
            <div className="flex flex-wrap items-center gap-3">
              <ClefToggle value={clef} onChange={setClef} includeGrand={false} />
              <select
                value={scaleId}
                onChange={(e) => setScaleId(e.target.value)}
                className="border-sr-line bg-sr-surface text-sr-ink rounded-full border px-3.5 py-1.5 text-xs font-medium"
              >
                {ALL_SCALES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setNoteIdx(0)}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>

              <label className="text-sr-ink-2 flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-sr-accent"
                />
                Labels
              </label>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMetronomeOn((m) => !m)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  metronomeOn
                    ? 'border-sr-accent/40 bg-sr-accent/15 text-sr-accent'
                    : 'border-sr-line bg-sr-surface text-sr-ink-2 hover:text-sr-ink'
                }`}
              >
                {metronomeOn ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                Metronome
              </button>
              <label className="text-sr-ink-2 flex items-center gap-2 font-mono text-xs">
                <span>{bpm}</span>
                <input
                  type="range"
                  min={40}
                  max={160}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="accent-sr-accent"
                />
              </label>
            </div>
          </div>

          <StaffCanvas
            notes={notes}
            activeIndex={noteIdx}
            feedback={feedback}
            showLabels={showLabels}
            clef={clef}
          />

          <OnScreenPiano
            onPress={handleNote}
            highlightMidi={notes[noteIdx]}
            showLabels={showLabels}
            defaultOctave={clef === 'bass' ? 2 : 4}
          />
        </main>
      </div>
    </>
  )
}
