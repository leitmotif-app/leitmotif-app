import { Slider } from '@/components'
import midiState, { useRecordMidi } from '@/features/midi'
import { usePersistedState } from '@/features/persist'
import { SongVisualizer } from '@/features/SongVisualization'
import { PIANO_ROLL_PALETTES, resolveHandColors } from '@/features/SongVisualization/handColors'
import { DEFAULT_PIANO_ROLL_OPTIONS } from '@/features/SongVisualization/utils'
import { applyPedalEvent, gmInstruments, InstrumentName, useSynth } from '@/features/synth'
import { NOTE_LABELS } from '@/features/theory'
import { useEventListener, useLazyStableRef } from '@/hooks'
import { MidiModal } from '@/pages/play/components/MidiModal'
import {
  MidiStateEvent,
  PianoRollOptions,
  PianoRollPaletteId,
  PianoStyle,
  SongConfig,
} from '@/types'
import { bytesToBase64 } from '@/utils'
import { Volume2, VolumeX, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import RecordingModal from './components/RecordingModal'
import TopBar from './components/TopBar'
import FreePlayer from './utils/free-player'

const PIANO_STYLE_ITEMS: Array<{ id: PianoStyle; name: string }> = [
  { id: 'studio', name: 'Studio' },
  { id: 'classic', name: 'Classic' },
  { id: 'minimal', name: 'Minimal flat' },
  { id: 'midnight', name: 'Midnight dark' },
]

const PIANO_PALETTE_ITEMS: Array<{ id: PianoRollPaletteId; name: string }> = [
  ...Object.entries(PIANO_ROLL_PALETTES).map(([id, entry]) => ({
    id: id as PianoRollPaletteId,
    name: entry.label,
  })),
  { id: 'custom', name: 'Custom' },
]

const DEFAULT_FREEPLAY_CONFIG: SongConfig = {
  visualization: 'falling-notes',
  noteLabels: 'none',
  coloredNotes: true,
  countdownEnabled: false,
  keySignature: 'C',
  transpose: 0,
  waiting: false,
  skipMissedNotes: false,
  left: true,
  right: true,
  tracks: {},
  loop: {
    enabled: false,
    range: { start: 0, end: 0 },
  },
  metronome: {
    enabled: false,
    volume: 0.6,
    speed: 1,
    emphasizeFirst: true,
  },
  pianoRollOptions: { ...DEFAULT_PIANO_ROLL_OPTIONS },
}

export default function FreePlay() {
  const navigate = useNavigate()
  const [instrumentName, setInstrumentName] = useState<InstrumentName>('acoustic_grand_piano')
  const [volume, setVolume] = usePersistedState<number>('leitmotif:freeplay-volume', 1)
  const [songConfig, setSongConfig] = usePersistedState<SongConfig>(
    'leitmotif:freeplay-config',
    DEFAULT_FREEPLAY_CONFIG,
  )
  const prevVolumeRef = useRef(1)
  const synthState = useSynth(instrumentName)

  useEffect(() => {
    const program = gmInstruments.indexOf(instrumentName)
    if (program >= 0) {
      midiState.sendProgramChangeOutput(program)
    }
  }, [instrumentName])
  const freePlayer = useLazyStableRef(() => new FreePlayer())
  const [isMidiModalOpen, setMidiModal] = useState(false)
  const [isSettingsOpen, setSettingsOpen] = useState(false)
  const { isRecording, startRecording, stopRecording } = useRecordMidi(midiState)
  const [recordingPreview, setRecordingPreview] = useState('')
  const [recordedBytes, setRecordedBytes] = useState<Uint8Array | null>(null)
  const [emptyNotice, setEmptyNotice] = useState(false)
  const hasModalOpen = isMidiModalOpen || recordingPreview.length > 0

  // Always force falling-notes in Free Play so an older saved config can never blank the screen
  const activeConfig: SongConfig = {
    ...DEFAULT_FREEPLAY_CONFIG,
    ...songConfig,
    visualization: 'falling-notes',
    pianoRollOptions: {
      ...DEFAULT_PIANO_ROLL_OPTIONS,
      ...songConfig.pianoRollOptions,
    },
  }
  const pianoRollOptions = activeConfig.pianoRollOptions!
  const activeHandColors = resolveHandColors(pianoRollOptions)

  const updatePianoRollOptions = (patch: Partial<PianoRollOptions>) => {
    setSongConfig({
      ...activeConfig,
      pianoRollOptions: {
        ...pianoRollOptions,
        ...patch,
      },
    })
  }

  useEffect(() => {
    synthState.synth.setMasterVolume(volume)
  }, [synthState.synth, synthState.loading, volume])

  useEventListener<KeyboardEvent>('keydown', (event) => {
    if (event.key !== 'Escape') return
    const target = event.target as HTMLElement | null
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      target.blur()
      return
    }
    if (isSettingsOpen) {
      event.preventDefault()
      setSettingsOpen(false)
      return
    }
    if (hasModalOpen) return
    event.preventDefault()
    navigate('/')
  })

  const handleNoteDown = useCallback(
    (note: number, velocity: number = 80) => {
      synthState.synth.playNote(note, velocity)
      freePlayer.addNote(note, velocity)
    },
    [freePlayer, synthState.synth],
  )

  const handleNoteUp = useCallback(
    (note: number) => {
      synthState.synth.stopNote(note)
      freePlayer.releaseNote(note)
    },
    [freePlayer, synthState.synth],
  )

  useEffect(() => {
    const handleMidiStateEvent = (e: MidiStateEvent) => {
      if (e.type === 'sustain') {
        applyPedalEvent(synthState.synth, e.note, Boolean(e.sustain))
        return
      }
      if (e.type === 'up') {
        handleNoteUp(e.note)
      } else {
        handleNoteDown(e.note, e.velocity)
      }
    }
    midiState.subscribe(handleMidiStateEvent)
    return () => {
      midiState.unsubscribe(handleMidiStateEvent)
    }
  }, [handleNoteDown, handleNoteUp, synthState.synth])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => midiState.handleKeyDown(e)
    const onKeyUp = (e: KeyboardEvent) => midiState.handleKeyUp(e)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  return (
    <>
      <title>Free Play</title>
      <div
        className="flex h-screen w-screen flex-col overflow-hidden outline-none select-none"
        autoFocus
      >
        <TopBar
          isSettingsOpen={isSettingsOpen}
          onToggleSettings={() => setSettingsOpen((prev) => !prev)}
          onClickMidi={(e) => {
            e.stopPropagation()
            setMidiModal(!isMidiModalOpen)
          }}
          onClickRecord={(e) => {
            e.stopPropagation()
            if (!isRecording) {
              setEmptyNotice(false)
              startRecording()
            } else {
              const midiBytes = stopRecording()
              if (midiBytes && midiBytes.length > 0) {
                const base64MidiData = bytesToBase64(midiBytes)
                setRecordedBytes(midiBytes)
                setRecordingPreview(base64MidiData)
              } else {
                setEmptyNotice(true)
                window.setTimeout(() => setEmptyNotice(false), 3000)
              }
            }
          }}
          isRecordingAudio={isRecording}
          isLoading={synthState.loading}
          isError={synthState.error}
          value={instrumentName}
          onChange={(name) => setInstrumentName(name)}
        />
        {emptyNotice && (
          <div className="border-sr-line bg-sr-surface-2 text-sr-ink pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md">
            No notes recorded yet. Play some keys before stopping.
          </div>
        )}
        <MidiModal isOpen={isMidiModalOpen} onClose={() => setMidiModal(false)} />
        <RecordingModal
          show={recordingPreview.length > 0}
          onClose={() => {
            setRecordingPreview('')
            setRecordedBytes(null)
          }}
          songMeta={{ source: 'base64', id: recordingPreview }}
          midiBytes={recordedBytes ?? undefined}
          instrument={instrumentName}
        />

        <div className="relative grow">
          <SongVisualizer
            song={freePlayer.song}
            config={activeConfig}
            hand="both"
            handSettings={{ 1: { hand: 'right' } }}
            getTime={() => freePlayer.getTime()}
            constrictView={false}
            interactive={!hasModalOpen}
          />

          {/* Focused Free Play Settings Drawer (only settings that actually apply to live play) */}
          {isSettingsOpen && (
            <div className="border-sr-line bg-sr-surface/95 fixed top-14 right-0 bottom-0 z-30 flex w-[min(300px,90vw)] flex-col overflow-y-auto border-l shadow-2xl backdrop-blur-xl">
              <div className="border-sr-line flex items-center justify-between border-b px-4 py-3">
                <span className="text-sr-ink text-sm font-semibold tracking-tight">Settings</span>
                <button
                  type="button"
                  aria-label="Close settings"
                  onClick={() => setSettingsOpen(false)}
                  className="text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-1 flex-col gap-5 px-4 py-4">
                {/* Piano style */}
                <label className="flex flex-col gap-1.5">
                  <span className="text-sr-ink-2 text-xs font-medium">Piano style</span>
                  <select
                    value={pianoRollOptions.pianoStyle}
                    onChange={(e) =>
                      updatePianoRollOptions({ pianoStyle: e.target.value as PianoStyle })
                    }
                    className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-ink/40 h-9 rounded-xl border px-3 text-xs outline-none"
                  >
                    {PIANO_STYLE_ITEMS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Note colors */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sr-ink-2 text-xs font-medium" htmlFor="fp-palette">
                    Note colors
                  </label>
                  <select
                    id="fp-palette"
                    value={pianoRollOptions.colorPreset}
                    onChange={(e) =>
                      updatePianoRollOptions({ colorPreset: e.target.value as PianoRollPaletteId })
                    }
                    className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-ink/40 h-9 rounded-xl border px-3 text-xs outline-none"
                  >
                    {PIANO_PALETTE_ITEMS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  {pianoRollOptions.colorPreset === 'custom' && (
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <label className="border-sr-line bg-sr-surface-2 text-sr-ink-2 flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px]">
                        <span>Left</span>
                        <input
                          type="color"
                          value={activeHandColors.left.white}
                          onChange={(e) =>
                            updatePianoRollOptions({
                              customColors: {
                                left: e.target.value,
                                right:
                                  pianoRollOptions.customColors?.right ??
                                  activeHandColors.right.white,
                              },
                            })
                          }
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                      <label className="border-sr-line bg-sr-surface-2 text-sr-ink-2 flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px]">
                        <span>Right</span>
                        <input
                          type="color"
                          value={activeHandColors.right.white}
                          onChange={(e) =>
                            updatePianoRollOptions({
                              customColors: {
                                left:
                                  pianoRollOptions.customColors?.left ??
                                  activeHandColors.left.white,
                                right: e.target.value,
                              },
                            })
                          }
                          className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Note labels */}
                <label className="flex flex-col gap-1.5">
                  <span className="text-sr-ink-2 text-xs font-medium">Note labels</span>
                  <select
                    value={activeConfig.noteLabels}
                    onChange={(e) =>
                      setSongConfig({
                        ...activeConfig,
                        noteLabels: e.target.value as NOTE_LABELS,
                      })
                    }
                    className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-ink/40 h-9 rounded-xl border px-3 text-xs outline-none"
                  >
                    <option value="none">None</option>
                    <option value="alphabetical">Alphabet (C, D, E)</option>
                    <option value="fixed-do">Fixed Do (Do, Re, Mi)</option>
                  </select>
                </label>

                {/* Output volume */}
                <div className="border-sr-line mt-auto space-y-2 border-t pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 text-xs font-medium">Output volume</span>
                    <span className="text-sr-ink font-mono text-[11px] font-medium tabular-nums">
                      {Math.round(volume * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                      onClick={() => {
                        if (volume === 0) {
                          setVolume(prevVolumeRef.current > 0 ? prevVolumeRef.current : 1)
                        } else {
                          prevVolumeRef.current = volume
                          setVolume(0)
                        }
                      }}
                      className="text-sr-ink-2 hover:text-sr-ink flex cursor-pointer items-center justify-center transition"
                    >
                      {volume === 0 ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    <Slider
                      orientation="horizontal"
                      min={0}
                      max={1}
                      step={0.01}
                      value={[volume]}
                      onValueChange={(val) => setVolume(val[0])}
                      className="h-2 flex-1"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
