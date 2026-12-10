import { AppBar, Canvas, Sizer } from '@/components'
import midiState from '@/features/midi'
import { usePersistedState } from '@/features/persist'
import { getSynthStub, Synth } from '@/features/synth'
import { getRandomNote, KEY_SIGNATURE } from '@/features/theory'
import { useLazyStableRef } from '@/hooks'
import { Clef, MidiStateEvent } from '@/types'
import { round } from '@/utils'
import React, { useEffect, useState } from 'react'
import { playFailSound } from '../sound-effects'
import { render } from './canvas'

export type Props = {}

export interface SpeedTrainingConfig {
  clef: Clef
  displayLetter: boolean
  generator: 'excerpts' | 'random'
  keySignature: KEY_SIGNATURE
}
export interface SpeedState {
  title: string
  notes: number[]
  currentNoteIndex: number
  complete: boolean
  speed: number
  correct: number
  startTime: Date
  lastNoteHitTime: Date
}

export default function SpeedTraining({}: Props) {
  const [sidebar, setSidebar] = useState(false)
  const [soundOff, setSoundOff] = useState(false)
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [speedConfig, setSpeedConfig] = usePersistedState<SpeedTrainingConfig>('speedConfig', {
    clef: 'treble',
    displayLetter: false,
    generator: 'random',
    keySignature: 'C',
  })
  const [speedState, setSpeedState] = useState<SpeedState>(() => ({
    title: 'Random Notes',
    notes: generateRandomNotes(speedConfig.clef, speedConfig.keySignature),
    currentNoteIndex: 0,
    complete: false,
    speed: 2,
    correct: 0,
    startTime: new Date(),
    lastNoteHitTime: new Date(),
  }))

  useEffect(() => {
    const handleMidiEvent = (midiEvent: MidiStateEvent) => {
      advanceGame(speedState, setSpeedState, synth, midiEvent, soundOff)
    }

    midiState.subscribe(handleMidiEvent)
    return function cleanup() {
      midiState.unsubscribe(handleMidiEvent)
    }
  }, [synth, soundOff, setSpeedState, speedState])

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0b0e] text-zinc-100">
      <title>Speed Training</title>
      <AppBar />

      <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              {speedState.title}
            </h1>
            <p className="text-xs text-zinc-400">
              Play each note in sequence on your MIDI keyboard or microphone.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              className="cursor-pointer rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-zinc-200"
              onClick={() =>
                setSpeedState({
                  ...speedState,
                  complete: false,
                  currentNoteIndex: 0,
                  startTime: new Date(),
                  lastNoteHitTime: new Date(),
                  correct: 0,
                  speed: 0,
                })
              }
            >
              Restart
            </button>
            <button
              type="button"
              className="cursor-pointer rounded-full border border-white/15 px-4 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
              onClick={() =>
                setSpeedState({
                  complete: false,
                  notes: generateRandomNotes(speedConfig.clef, speedConfig.keySignature),
                  currentNoteIndex: 0,
                  startTime: new Date(),
                  lastNoteHitTime: new Date(),
                  correct: 0,
                  title: 'Random',
                  speed: 0,
                })
              }
            >
              Next
            </button>
          </div>
        </div>

        <div className="relative h-[280px] overflow-hidden rounded-2xl border border-white/10 bg-[#faf7f0] shadow-xl">
          <Canvas
            render={(ctx: CanvasRenderingContext2D, size: any) => {
              const state = { ctx, canvasSize: size, speedState, speedConfig }
              render(state)
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-400">Clef:</span>
            {(['treble', 'bass'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  const nextConfig = { ...speedConfig, clef: c }
                  setSpeedConfig(nextConfig)
                  setSpeedState({
                    complete: false,
                    notes: generateRandomNotes(c, nextConfig.keySignature),
                    currentNoteIndex: 0,
                    startTime: new Date(),
                    lastNoteHitTime: new Date(),
                    correct: 0,
                    title: 'Random',
                    speed: 0,
                  })
                }}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                  speedConfig.clef === c
                    ? 'bg-white text-black'
                    : 'border border-white/15 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-400">Mode:</span>
            {(['random', 'excerpts'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSpeedConfig({ ...speedConfig, generator: g })}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition ${
                  speedConfig.generator === g
                    ? 'bg-white text-black'
                    : 'border border-white/15 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {g === 'random' ? 'Random' : 'Sheet'}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={speedConfig.displayLetter}
              onChange={() =>
                setSpeedConfig({ ...speedConfig, displayLetter: !speedConfig.displayLetter })
              }
              className="h-3.5 w-3.5 accent-violet-400"
            />
            <span>Note letters</span>
          </label>
        </div>

        <div className="flex justify-center">
          <ScoreInfo speedState={speedState} />
        </div>
      </main>
    </div>
  )
}

function ScoreInfo({ speedState }: { speedState: SpeedState }) {
  const { correct, currentNoteIndex, lastNoteHitTime, startTime } = speedState
  const accuracy = round(100 * (correct / currentNoteIndex), 2)
  const npm = round(
    (currentNoteIndex / (lastNoteHitTime.getTime() - startTime.getTime())) * 1000 * 60,
    2,
  )
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        visibility: speedState.complete ? 'visible' : 'hidden',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', width: 200 }}>
        <span style={{ fontSize: 32 }}>Speed</span>
        <Sizer height={8} />
        <span>{npm} notes/minute</span>
        {/* <span>Mx BPM</span> */}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', width: 200 }}>
        <span style={{ fontSize: 32 }}>Accuracy</span>
        <Sizer height={8} />
        <span>{accuracy}%</span>
      </div>
    </div>
  )
}

function advanceGame(
  speedState: SpeedState,
  setSpeedState: (s: SpeedState) => void,
  synth: Synth,
  midiEvent: MidiStateEvent,
  soundOff: boolean,
) {
  if (speedState.complete) {
    return
  }
  const { note: midiNote, type, velocity } = midiEvent
  if (type === 'up') {
    synth.stopNote(midiNote, velocity)
    return
  }
  const currentNote = speedState.notes[speedState.currentNoteIndex]
  const complete = speedState.currentNoteIndex >= speedState.notes.length - 1
  if (midiNote === currentNote) {
    if (type === 'down' && !soundOff) {
      synth.playNote(midiNote, velocity)
    }
    setSpeedState({
      ...speedState,
      currentNoteIndex: speedState.currentNoteIndex + 1,
      correct: speedState.correct + 1,
      lastNoteHitTime: new Date(),
      complete,
    })
  } else {
    playFailSound()
    setSpeedState({
      ...speedState,
      currentNoteIndex: speedState.currentNoteIndex + 1,
      lastNoteHitTime: new Date(),
      complete,
    })
  }
}

function generateRandomNotes(clef: Clef, _keySignature: KEY_SIGNATURE) {
  let minOctave = 4
  let maxOctave = 5
  if (clef === 'bass') {
    minOctave = 2
    maxOctave = 3
  }

  return Array.from({ length: 20 }).map(() => {
    return getRandomNote(minOctave, maxOctave, 'C')
  })
}
