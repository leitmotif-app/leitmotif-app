import midiState, { useRecordMidi } from '@/features/midi'
import {
  loadRecordings,
  recordingsAtom,
  StoredRecording,
  usePersistedState,
} from '@/features/persist'
import { SongVisualizer } from '@/features/SongVisualization'
import { applyPedalEvent, InstrumentName, useSynth } from '@/features/synth'
import { useEventListener, useLazyStableRef } from '@/hooks'
import { MidiModal } from '@/pages/play/components/MidiModal'
import { MidiStateEvent, SongConfig } from '@/types'
import { bytesToBase64 } from '@/utils'
import { useAtomValue } from 'jotai'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import RecordingModal from './components/RecordingModal'
import SavedRecordingsModal from './components/SavedRecordingsModal'
import TopBar from './components/TopBar'
import FreePlayer from './utils/free-player'

export default function FreePlay() {
  const navigate = useNavigate()
  const [instrumentName, setInstrumentName] = useState<InstrumentName>('acoustic_grand_piano')
  const [volume, setVolume] = usePersistedState<number>('leitmotif:freeplay-volume', 1)
  const synthState = useSynth(instrumentName)
  const freePlayer = useLazyStableRef(() => new FreePlayer())
  const [isMidiModalOpen, setMidiModal] = useState(false)
  const [isReplaysModalOpen, setReplaysModal] = useState(false)
  const { isRecording, startRecording, stopRecording } = useRecordMidi(midiState)
  const [recordingPreview, setRecordingPreview] = useState('')
  const [recordedBytes, setRecordedBytes] = useState<Uint8Array | null>(null)
  const [activeSavedReplay, setActiveSavedReplay] = useState<StoredRecording | null>(null)
  const [emptyNotice, setEmptyNotice] = useState(false)
  const recordings = useAtomValue(recordingsAtom)
  const hasModalOpen =
    isMidiModalOpen ||
    isReplaysModalOpen ||
    recordingPreview.length > 0 ||
    activeSavedReplay !== null

  useEffect(() => {
    void loadRecordings()
  }, [])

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

  return (
    <>
      <title>Free Play</title>
      <div
        className="flex h-screen w-screen flex-col outline-none"
        {...midiState.getListenerProps()}
        autoFocus
      >
        <TopBar
          onClickMidi={(e) => {
            e.stopPropagation()
            setMidiModal(!isMidiModalOpen)
          }}
          onClickReplays={(e) => {
            e.stopPropagation()
            setReplaysModal(true)
          }}
          replaysCount={recordings.length}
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
          volume={volume}
          onChangeVolume={setVolume}
        />
        {emptyNotice && (
          <div className="pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2 rounded-full border border-sr-line bg-sr-surface-2 px-4 py-1.5 text-xs font-medium text-sr-ink shadow-lg backdrop-blur-md">
            No notes recorded yet. Play some keys before stopping.
          </div>
        )}
        <MidiModal isOpen={isMidiModalOpen} onClose={() => setMidiModal(false)} />
        <RecordingModal
          show={recordingPreview.length > 0 || activeSavedReplay !== null}
          onClose={() => {
            setRecordingPreview('')
            setRecordedBytes(null)
            setActiveSavedReplay(null)
          }}
          songMeta={
            activeSavedReplay
              ? { source: 'recording', id: activeSavedReplay.id }
              : { source: 'base64', id: recordingPreview }
          }
          midiBytes={activeSavedReplay ? activeSavedReplay.bytes : (recordedBytes ?? undefined)}
          instrument={activeSavedReplay ? activeSavedReplay.instrument : instrumentName}
          existingRecordingId={activeSavedReplay?.id}
          initialTitle={activeSavedReplay?.title}
        />
        <SavedRecordingsModal
          show={isReplaysModalOpen}
          onClose={() => setReplaysModal(false)}
          onReplay={(recording) => {
            setReplaysModal(false)
            setActiveSavedReplay(recording)
          }}
        />
        <div className="relative grow">
          <SongVisualizer
            song={freePlayer.song}
            config={
              {
                visualization: 'falling-notes',
                noteLabels: 'none',
                countdownEnabled: false,
                transpose: 0,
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
              } as SongConfig
            }
            hand="both"
            handSettings={{ 1: { hand: 'right' } }}
            getTime={() => freePlayer.getTime()}
            constrictView={false}
            interactive={!hasModalOpen}
          />
        </div>
      </div>
    </>
  )
}
