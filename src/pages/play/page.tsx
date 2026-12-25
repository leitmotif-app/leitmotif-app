import Toast from '@/components/Toast'
import { useSong } from '@/features/data'
import { useSongMetadata } from '@/features/data/library'
import { findMatchingLocalSong } from '@/features/data/share'
import midiState, { midiInputVolumeAtom, muteMidiInputAtom } from '@/features/midi'
import {
  applySongEdits,
  clearSongEdits,
  deleteUploadedSong,
  isUploadedSongId,
  loadAllSongEdits,
  loadAllSongMastery,
  masteryMapAtom,
  PracticeHand,
  recordBarMasteryResult,
  saveSongNoteEdit,
  songEditsMapAtom,
} from '@/features/persist'
import { requiresPermissionAtom, scanFolders } from '@/features/persist/persistence'
import { usePlayer } from '@/features/player'
import {
  DEFAULT_PRACTICE_OPTIONS,
  getDefaultSongSettings,
  getHandSettings,
  getSongSettings,
  SongVisualizer,
} from '@/features/SongVisualization'
import type { ScoreNoteHit } from '@/features/SongVisualization/score'
import { rebalanceSongAccompanimentHands } from '@/features/SongVisualization/score-model'
import { saveLastSongSettings } from '@/features/SongVisualization/utils'
import { applyPedalEvent, getSynthStub } from '@/features/synth'
import { getKey, getOctave } from '@/features/theory'
import {
  useEventListener,
  useLazyStableRef,
  useOnUnmount,
  usePlayerState,
  useSongSettings,
  useWakeLock,
} from '@/hooks'
import { MidiStateEvent, SongSource } from '@/types'
import { round } from '@/utils'
import * as RadixToast from '@radix-ui/react-toast'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { SettingsPanel, TopBar } from './components'
import CountdownOverlay from './components/CountdownOverlay'
import { MidiModal } from './components/MidiModal'
import { StatsPopup } from './components/StatsPopup'
import TimelineStrip from './components/TimelineStrip'
import TransportBar from './components/TransportBar'

function RequiresPermissionPrompt({
  onGrantPermission,
  onGoBack,
}: {
  onGrantPermission: () => void
  onGoBack: () => void
}) {
  return (
    <div className="flex h-screen items-center justify-center bg-gray-50">
      <div className="mx-auto max-w-md rounded-lg bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center gap-3">
          <AlertCircle className="h-6 w-6 text-orange-500" />
          <h2 className="text-lg font-medium text-gray-900">Permission Required</h2>
        </div>
        <p className="mb-6 text-sm text-gray-600">
          We need permission to access your music files. Please grant access to continue playing
          this song.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onGoBack}
            className="flex items-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Go Back
          </button>
          <button
            onClick={onGrantPermission}
            className="flex items-center gap-2 rounded-md bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-800"
          >
            <RefreshCw className="h-4 w-4" />
            Grant Permission
          </button>
        </div>
      </div>
    </div>
  )
}

function SongNotFound({ songTitle, onGoBack }: { songTitle?: string; onGoBack: () => void }) {
  return (
    <div className="flex h-screen items-center justify-center bg-gray-50">
      <div className="mx-auto max-w-md rounded-lg bg-white p-6 text-center shadow-lg">
        <div className="mb-4">
          <AlertCircle className="mx-auto h-12 w-12 text-red-500" />
        </div>
        <h2 className="mb-2 text-lg font-medium text-gray-900">Song Not Found</h2>
        {songTitle && (
          <p className="mb-4 text-sm text-gray-600">
            Could not load "{songTitle}". The file may have been moved or deleted.
          </p>
        )}
        <p className="mb-6 text-sm text-gray-500">
          Please check that the file still exists or try selecting a different song. It may also be
          that Sightread lost access to your local files. If that's the case, please re-scan
          directories in the "Manage Folders" menu.
        </p>
        <button
          onClick={onGoBack}
          className="mx-auto flex cursor-pointer items-center gap-2 rounded-md bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Go Back to Song List
        </button>
      </div>
    </div>
  )
}

export default function PlaySongPage() {
  const [searchParams, _setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  let {
    source,
    id,
    recording,
    practice,
    hash,
    title: sharedTitle,
  }: {
    source: SongSource | 'match'
    id: string
    recording?: string
    practice?: string
    hash?: string
    title?: string
  } = Object.fromEntries(searchParams) as any

  const isMatchLink = source === 'match'

  // If source or id is messed up, redirect to the homepage
  if (!source || (!id && !isMatchLink)) {
    navigate('/', { replace: true })
    return null
  }
  id = id ? decodeURIComponent(id) : ''

  const [matchCheckDone, setMatchCheckDone] = useState(!isMatchLink)
  useEffect(() => {
    if (!isMatchLink && source !== 'base64') {
      setMatchCheckDone(true)
      return
    }
    let cancelled = false
    void findMatchingLocalSong({
      hash,
      title: sharedTitle,
      base64Id: source === 'base64' ? id : null,
    }).then((matched) => {
      if (cancelled) return
      if (matched) {
        const nextParams = new URLSearchParams({
          id: matched.id,
          source: matched.source,
        })
        if (practice) nextParams.set('practice', practice)
        navigate(`/play?${nextParams.toString()}`, { replace: true })
        return
      }
      setMatchCheckDone(true)
    })
    return () => {
      cancelled = true
    }
  }, [isMatchLink, source, id, hash, sharedTitle, practice, navigate])

  const player = usePlayer()
  const [isMidiModalOpen, setMidiModal] = useState(false)
  const [statsVisible, setStatsVisible] = useState(false)
  const [isSettingsOpen, setSettingsOpen] = useState(false)
  const [isEditMode, setEditMode] = useState(false)
  const [selectedNote, setSelectedNote] = useState<ScoreNoteHit | null>(null)
  const playerState = usePlayerState()
  const countdownTotal = useAtomValue(player.countdownTotal)
  const countdownRemaining = useAtomValue(player.countdownRemaining)
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  let { data: rawSong, error, isLoading, mutate } = useSong(id, isMatchLink ? 'local' : source)
  const songEditsMap = useAtomValue(songEditsMapAtom)
  const songEdits = songEditsMap[id]
  const song = useMemo(
    () =>
      rawSong ? applySongEdits(rebalanceSongAccompanimentHands(rawSong), songEdits) : undefined,
    [rawSong, songEdits],
  )
  let songMeta = useSongMetadata(id, isMatchLink ? 'local' : source)
  const range = useAtomValue(player.getRange())
  const selectedRange = useMemo(
    () => (range ? { start: range[0], end: range[1] } : undefined),
    [range],
  )
  const requiresPermission = useAtomValue(requiresPermissionAtom)
  const [toastMsg, setToastMsg] = useState<string | null>('')
  const [toastKey, setToastKey] = useState<string>('')
  const toastKeyRef = useRef(toastKey)

  const resumeTime = Number(searchParams.get('t') || 0)
  const isTemporarySong = searchParams.get('temp') === '1'
  const didResumeRef = useRef(false)

  useEffect(() => {
    if (!isTemporarySong || !isUploadedSongId(id)) return
    return () => {
      window.setTimeout(() => {
        if (window.location.pathname !== '/play') {
          void deleteUploadedSong(id)
        }
      }, 50)
    }
  }, [id, isTemporarySong])

  useEffect(() => {
    didResumeRef.current = false
    try {
      const raw = localStorage.getItem('leitmotif:last-opened-v1')
      const map = raw ? (JSON.parse(raw) as Record<string, number>) : {}
      map[id] = Date.now()
      localStorage.setItem('leitmotif:last-opened-v1', JSON.stringify(map))
    } catch {}
  }, [id, source])

  useEffect(() => {
    if (didResumeRef.current || !song || !playerState.canPlay) return
    if (!Number.isFinite(resumeTime) || resumeTime <= 0) return
    didResumeRef.current = true
    player.seek(resumeTime)
  }, [song, playerState.canPlay, resumeTime, player])

  useEffect(() => {
    if (!id || !source || !song) return
    const saveSession = () => {
      try {
        localStorage.setItem(
          'leitmotif-last-session',
          JSON.stringify({
            id,
            source,
            title: songMeta?.title ?? id,
            time: Math.max(0, player.getTime()),
          }),
        )
      } catch {}
    }
    saveSession()
    const interval = window.setInterval(saveSession, 1000)
    return () => {
      saveSession()
      window.clearInterval(interval)
      window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
    }
  }, [id, source, song, songMeta?.title, player])

  const [songConfig, setSongConfig] = useSongSettings(id)
  const masteryMap = useAtomValue(masteryMapAtom)
  const practiceOptions = useMemo(
    () => ({ ...DEFAULT_PRACTICE_OPTIONS, ...songConfig.practiceOptions }),
    [songConfig.practiceOptions],
  )
  const practiceHand: PracticeHand =
    songConfig.left && songConfig.right ? 'both' : songConfig.left ? 'left' : 'right'
  const masteredBars = useMemo(() => {
    const songMastery = masteryMap[id]
    if (!songMastery || !practiceOptions.enabled) return undefined
    const set = new Set<number>()
    for (const [barNum, record] of Object.entries(songMastery.bars)) {
      if (record[practiceHand]?.mastered) {
        set.add(Number(barNum))
      }
    }
    return set
  }, [masteryMap, id, practiceHand, practiceOptions.enabled])
  const isRecording = !!recording
  const isLooping = songConfig.loop?.enabled ?? false
  useWakeLock()
  const hand =
    songConfig.left && songConfig.right
      ? 'both'
      : songConfig.left
        ? 'left'
        : songConfig.right
          ? 'right'
          : 'none'

  // Hack for updating player when config changes.
  // Maybe move to the onChange? Or is this chill.
  const { waiting, left, right } = songConfig
  useEffect(() => {
    player.setWait(waiting)
    if (left && right) {
      player.setHand('both')
    } else {
      player.setHand(left ? 'left' : 'right')
    }
  }, [waiting, left, right, player])

  const metronome = songConfig.metronome ?? getDefaultSongSettings(song ?? undefined).metronome
  const loopConfig = songConfig.loop ?? getDefaultSongSettings(song ?? undefined).loop
  const countdownEnabled =
    songConfig.countdownEnabled ?? getDefaultSongSettings(song ?? undefined).countdownEnabled
  const transpose = songConfig.transpose ?? getDefaultSongSettings(song ?? undefined).transpose
  useEffect(() => {
    if (!songConfig.metronome) {
      setSongConfig({ ...songConfig, metronome })
    }
  }, [metronome, setSongConfig, songConfig])
  useEffect(() => {
    if (!songConfig.loop) {
      setSongConfig({ ...songConfig, loop: loopConfig })
    }
  }, [loopConfig, setSongConfig, songConfig])
  useEffect(() => {
    if (songConfig.countdownEnabled == null) {
      setSongConfig({ ...songConfig, countdownEnabled })
    }
  }, [countdownEnabled, setSongConfig, songConfig])
  useEffect(() => {
    if (songConfig.transpose == null) {
      setSongConfig({ ...songConfig, transpose })
    }
  }, [transpose, setSongConfig, songConfig])
  useEffect(() => {
    player.applyMetronomeConfig(metronome)
  }, [metronome, player])
  useEffect(() => {
    player.applyCountdownConfig(countdownEnabled)
  }, [countdownEnabled, player])
  useEffect(() => {
    player.applyTransposeConfig(transpose)
  }, [transpose, player])
  useEffect(() => {
    if (loopConfig.enabled) {
      player.setRange(loopConfig.range)
    } else {
      player.setRange(undefined)
    }
  }, [loopConfig, player])

  useEffect(() => {
    loadAllSongMastery()
    loadAllSongEdits()
  }, [])

  useEffect(() => {
    if (!song || !practiceOptions.enabled) return
    const totalBars = song.measures.length
    const unsubBar = player.onBarCompleted(async (ev) => {
      const result = await recordBarMasteryResult({
        songId: id,
        totalBars,
        measureNumber: ev.measureNumber,
        hand: ev.hand,
        accuracy: ev.accuracy,
        tempoPercent: ev.tempoPercent,
      })
      if (practiceOptions.toastAfterBar) {
        const suffix = result.newlyMastered ? ' - Mastered!' : ''
        showToast(`Bar ${ev.measureNumber}: ${ev.accuracy}%${suffix}`)
      }
    })
    const unsubRun = player.onRunCompleted((ev) => {
      if (practiceOptions.toastAfterRun) {
        showToast(
          `Run complete: ${ev.accuracy}% accuracy @ ${ev.tempoPercent}% (${ev.barsCompleted} bars)`,
        )
      }
    })
    return () => {
      unsubBar()
      unsubRun()
    }
  }, [
    song,
    id,
    player,
    practiceOptions.enabled,
    practiceOptions.toastAfterBar,
    practiceOptions.toastAfterRun,
  ])

  useOnUnmount(() => player.stop())

  const hasLoadedSongConfigRef = useRef(false)
  useEffect(() => {
    hasLoadedSongConfigRef.current = false
  }, [id])

  useEffect(() => {
    if (!song) return
    // TODO: handle invalid song. Pipe up not-found midi for 400s etc.
    const config = getSongSettings(id, song)
    if (practice === '1') {
      config.practiceOptions = {
        ...DEFAULT_PRACTICE_OPTIONS,
        ...config.practiceOptions,
        enabled: true,
      }
    }
    hasLoadedSongConfigRef.current = true
    setSongConfig(config)
    player.setSong(song, config)
  }, [song, setSongConfig, id, player, practice])

  useEffect(() => {
    if (!hasLoadedSongConfigRef.current) return
    saveLastSongSettings(songConfig)
  }, [songConfig])

  function showToast(msg: string) {
    const newKey = Date.now().toString()
    setToastMsg(msg)
    setToastKey(newKey)
    toastKeyRef.current = newKey
  }

  function hideToast(open: boolean) {
    if (open) return
    setToastMsg((msg) => {
      /*
       * This check prevents a race condition where an old toast's
       * timer clears a new toast's message.
       * This is done by comparing toastKey (from closure) with
       * toastKeyRef.current ie the latest key
       */
      if (toastKeyRef.current === toastKey) {
        return ''
      }
      return msg
    })
  }

  const handleMetronomeToggle = () => {
    const enabled = !metronome.enabled
    const nextVolume = metronome.volume ?? 0.6
    setSongConfig({
      ...songConfig,
      metronome: {
        ...metronome,
        enabled,
        volume: enabled ? nextVolume : metronome.volume,
      },
    })
  }

  useEventListener<KeyboardEvent>('keydown', (evt: KeyboardEvent) => {
    const target = evt.target
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return
    }
    if (evt.code === 'Space') {
      evt.preventDefault()
      player.toggle()
    } else if (evt.code === 'ArrowUp') {
      evt.preventDefault()
      player.seekToNextMeasure()
    } else if (evt.code === 'ArrowDown') {
      evt.preventDefault()
      player.seekToPreviousMeasure()
    } else if (evt.shiftKey && evt.code === 'ArrowLeft') {
      evt.preventDefault()
      player.seekToPreviousMeasure()
    } else if (evt.shiftKey && evt.code === 'ArrowRight') {
      evt.preventDefault()
      player.seekToNextMeasure()
    } else if (evt.code === 'Slash' && !evt.shiftKey) {
      setStatsVisible(!statsVisible)
    } else if (evt.code === 'Semicolon') {
      setSongConfig({ ...songConfig, waiting: !waiting })
    } else if (evt.code === 'KeyP') {
      if (isLooping) {
        handleLoopingToggle(false)
      } else {
        handleLoopingToggle(true)
      }
    } else if (evt.code === 'KeyO') {
      if (isLooping && range) {
        player.seek(range[0])
      }
    } else if (evt.ctrlKey && evt.code === 'ArrowLeft') {
      if (!range) return
      const newTime = player.getPreviousMeasureTime(range[1])
      if (newTime === undefined) return
      showToast(`Loop end at measure: ${player.getMeasureForTime(newTime).number}`)
      player.setRange({
        start: range[0],
        end: newTime,
      })
    } else if (evt.ctrlKey && evt.code === 'ArrowRight') {
      if (!range) return
      const newTime = player.getNextMeasureTime(range[1])
      if (newTime === undefined) return
      showToast(`Loop end at measure: ${player.getMeasureForTime(newTime).number}`)
      player.setRange({
        start: range[0],
        end: newTime,
      })
    } else if (evt.code === 'ArrowLeft') {
      if (!range) {
        evt.preventDefault()
        player.seek(Math.max(0, player.currentSongTime - 0.05))
        return
      }
      const newTime = player.getPreviousMeasureTime(range[0])
      if (newTime === undefined) return
      showToast(`Loop start from measure: ${player.getMeasureForTime(newTime).number}`)
      player.setRange({
        start: newTime,
        end: range[1],
      })
    } else if (evt.code === 'ArrowRight') {
      if (!range) {
        evt.preventDefault()
        player.seek(player.currentSongTime + 0.05)
        return
      }
      const newTime = player.getNextMeasureTime(range[0])
      if (newTime === undefined) return
      showToast(`Loop start from measure: ${player.getMeasureForTime(newTime).number}`)
      player.setRange({
        start: newTime,
        end: range[1],
      })
    } else if (evt.code === 'Equal') {
      player.increaseBpm()
    } else if (evt.code === 'Minus') {
      player.decreaseBpm()
    } else if (evt.code === 'BracketLeft') {
      setSongConfig({ ...songConfig, left: !songConfig.left })
    } else if (evt.code === 'BracketRight') {
      setSongConfig({ ...songConfig, right: !songConfig.right })
    } else if (evt.shiftKey && evt.code === 'Quote') {
      const nextVis =
        songConfig.visualization === 'falling-notes'
          ? 'score'
          : songConfig.visualization === 'score'
            ? 'sheet'
            : 'falling-notes'
      setSongConfig({ ...songConfig, visualization: nextVis })
    } else if (evt.code === 'Digit0') {
      player.seek(0)
    }
  })

  const muteMidiInput = useAtomValue(muteMidiInputAtom)
  const midiInputVolume = useAtomValue(midiInputVolumeAtom)

  useEffect(() => {
    const handleMidiEvent = ({ type, note, velocity, sustain }: MidiStateEvent) => {
      if (type === 'sustain') {
        if (!muteMidiInput) {
          applyPedalEvent(synth, note, Boolean(sustain))
        }
        return
      }
      if (muteMidiInput) {
        return
      }
      if (type === 'down') {
        const scaledVel = Math.max(1, Math.min(127, Math.round((velocity ?? 80) * midiInputVolume)))
        synth.playNote(note, scaledVel)
      } else {
        synth.stopNote(note, velocity)
      }
    }

    midiState.subscribe(handleMidiEvent)
    return function cleanup() {
      midiState.unsubscribe(handleMidiEvent)
    }
  }, [synth, song, songConfig, muteMidiInput, midiInputVolume])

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

  const handleLoopingToggle = (enable: boolean) => {
    const duration = player.getDuration()
    const fallbackRange = { start: 0, end: duration }
    const range = loopConfig.range ?? fallbackRange
    setSongConfig({
      ...songConfig,
      loop: {
        enabled: enable,
        range,
      },
    })
  }

  const handleWaitingToggle = () => {
    setSongConfig({ ...songConfig, waiting: !waiting })
  }

  // Handle permission required for local files
  if (source === 'local' && requiresPermission) {
    return (
      <RequiresPermissionPrompt
        onGrantPermission={async () => {
          await scanFolders()
          mutate()
        }}
        onGoBack={() => {
          player.stop()
          navigate('/songs')
        }}
      />
    )
  }

  // Handle song not found (including match links where user doesn't have the song locally yet)
  if ((isMatchLink && matchCheckDone) || error || (source === 'local' && !song && !isLoading)) {
    return (
      <SongNotFound
        songTitle={songMeta?.title ?? sharedTitle}
        onGoBack={() => {
          player.stop()
          navigate('/songs')
        }}
      />
    )
  }

  const isDarkScore = Boolean(songConfig.scoreOptions?.darkScore)

  return (
    <>
      <title>{songMeta?.title ?? 'Playing'}</title>
      <div
        className={clsx(
          'fixed grid h-screen w-screen grid-rows-[auto_1fr_auto] outline-none',
          songConfig.visualization === 'score'
            ? isDarkScore
              ? 'bg-black'
              : 'bg-paper'
            : songConfig.visualization === 'sheet'
              ? isDarkScore
                ? 'bg-black'
                : 'bg-[#faf7f0]'
              : 'bg-[#0f1014]',
        )}
        autoFocus
      >
        {!isRecording && (
          <div className="z-20">
            <TopBar
              title={songMeta?.title}
              song={song}
              config={songConfig}
              onChangeConfig={setSongConfig}
              onClickBack={() => {
                player.stop()
                if (window.history.length > 1) {
                  navigate(-1)
                } else {
                  navigate('/songs')
                }
              }}
              onClickMidi={(e) => {
                e.stopPropagation()
                setMidiModal(!isMidiModalOpen)
              }}
              isSettingsOpen={isSettingsOpen}
              onToggleSettings={() => setSettingsOpen((prev) => !prev)}
              isEditMode={isEditMode}
              onToggleEditMode={() => {
                setEditMode((prev) => {
                  if (prev) setSelectedNote(null)
                  return !prev
                })
              }}
              onClickStats={() => setStatsVisible(!statsVisible)}
              statsVisible={statsVisible}
            />
          </div>
        )}
        <div
          className={clsx(
            'relative h-full min-h-0 min-w-0',
            songConfig.visualization === 'score'
              ? isDarkScore
                ? 'bg-black'
                : 'bg-paper'
              : songConfig.visualization === 'sheet'
                ? isDarkScore
                  ? 'bg-black'
                  : 'bg-[#faf7f0]'
                : 'bg-[#0f1014]',
          )}
        >
          <SongVisualizer
            song={song}
            config={songConfig}
            hand={hand}
            handSettings={getHandSettings(songConfig)}
            selectedRange={selectedRange}
            getTime={() => player.getTime()}
            enableTouchscroll={songConfig.visualization === 'falling-notes'}
            editMode={isEditMode && songConfig.visualization === 'score'}
            selectedNoteIndex={selectedNote?.noteIndex ?? null}
            onSelectNote={(hit) => setSelectedNote(hit)}
          />
          {!isRecording && isEditMode && songConfig.visualization === 'score' && (
            <div className="border-sr-line bg-sr-surface text-sr-ink absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-lg">
              {selectedNote ? (
                <>
                  <span className="text-sr-accent font-mono font-semibold">
                    {getKey(selectedNote.originalMidiNote)}
                    {getOctave(selectedNote.originalMidiNote)}
                  </span>
                  <span className="text-sr-ink-2">Bar {selectedNote.measure}</span>
                  <div className="bg-sr-line h-4 w-px" />
                  <button
                    type="button"
                    onClick={async () => {
                      const nextMidi = Math.max(21, selectedNote.originalMidiNote - 1)
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { midiNote: nextMidi })
                      setSelectedNote({ ...selectedNote, originalMidiNote: nextMidi })
                    }}
                    className="border-sr-line-2 hover:bg-sr-surface-2 cursor-pointer rounded border px-1.5 py-0.5 font-medium"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextMidi = Math.min(108, selectedNote.originalMidiNote + 1)
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { midiNote: nextMidi })
                      setSelectedNote({ ...selectedNote, originalMidiNote: nextMidi })
                    }}
                    className="border-sr-line-2 hover:bg-sr-surface-2 cursor-pointer rounded border px-1.5 py-0.5 font-medium"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextMidi = Math.max(21, selectedNote.originalMidiNote - 12)
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { midiNote: nextMidi })
                      setSelectedNote({ ...selectedNote, originalMidiNote: nextMidi })
                    }}
                    className="border-sr-line-2 hover:bg-sr-surface-2 cursor-pointer rounded border px-1.5 py-0.5 font-medium"
                  >
                    −Oct
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextMidi = Math.min(108, selectedNote.originalMidiNote + 12)
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { midiNote: nextMidi })
                      setSelectedNote({ ...selectedNote, originalMidiNote: nextMidi })
                    }}
                    className="border-sr-line-2 hover:bg-sr-surface-2 cursor-pointer rounded border px-1.5 py-0.5 font-medium"
                  >
                    +Oct
                  </button>
                  <div className="bg-sr-line h-4 w-px" />
                  <span className="text-sr-ink-2">Finger:</span>
                  {([1, 2, 3, 4, 5] as const).map((f) => {
                    const isCurrent = selectedNote.finger === f
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={async () => {
                          const nextFinger = isCurrent ? null : f
                          await saveSongNoteEdit(id, selectedNote.noteIndex, { finger: nextFinger })
                          setSelectedNote({
                            ...selectedNote,
                            finger: nextFinger ?? undefined,
                          })
                        }}
                        className={clsx(
                          'cursor-pointer rounded border px-1.5 py-0.5 font-mono font-semibold transition',
                          isCurrent
                            ? 'border-sr-accent bg-sr-accent/20 text-sr-accent'
                            : 'border-sr-line-2 hover:bg-sr-surface-2',
                        )}
                      >
                        {f}
                      </button>
                    )
                  })}
                  <div className="bg-sr-line h-4 w-px" />
                  <button
                    type="button"
                    onClick={async () => {
                      const trackIds = Object.keys(songConfig.tracks).map(Number)
                      const otherTrack =
                        trackIds.find((t) => t !== selectedNote.track) ??
                        (selectedNote.track === 0 ? 1 : 0)
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { track: otherTrack })
                      setSelectedNote({ ...selectedNote, track: otherTrack })
                    }}
                    className="border-sr-line-2 hover:bg-sr-surface-2 cursor-pointer rounded border px-2 py-0.5 font-medium"
                  >
                    Switch hand
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveSongNoteEdit(id, selectedNote.noteIndex, { deleted: true })
                      setSelectedNote(null)
                    }}
                    className="cursor-pointer rounded border border-rose-500/40 px-2 py-0.5 font-medium text-rose-600 hover:bg-rose-500/10"
                  >
                    Delete
                  </button>
                </>
              ) : (
                <span className="text-sr-ink-2">
                  Click any note on the score to adjust its pitch or hand.
                </span>
              )}
              {songEdits && Object.keys(songEdits).length > 0 && (
                <>
                  <div className="bg-sr-line h-4 w-px" />
                  <button
                    type="button"
                    onClick={async () => {
                      await clearSongEdits(id)
                      setSelectedNote(null)
                    }}
                    className="text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink cursor-pointer rounded px-2 py-0.5 font-medium"
                  >
                    Reset edits
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditMode(false)
                  setSelectedNote(null)
                }}
                className="bg-sr-ink text-sr-surface ml-1 cursor-pointer rounded px-2 py-0.5 font-semibold hover:opacity-90"
              >
                Done
              </button>
            </div>
          )}
          {playerState.countingDown && countdownTotal > 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <CountdownOverlay total={countdownTotal} remaining={countdownRemaining} />
            </div>
          )}
          {!isRecording && isSettingsOpen ? (
            <div className="absolute top-0 right-0 z-10 h-full w-[360px] border-l border-[#2b2a33] bg-[#121016] shadow-2xl">
              <SettingsPanel
                onChange={setSongConfig}
                config={songConfig}
                song={song}
                onLoopToggled={handleLoopingToggle}
                isLooping={isLooping}
                onClose={() => setSettingsOpen(false)}
              />
            </div>
          ) : null}
        </div>
        {!isRecording && (
          <div className="z-20 px-3 pb-2.5">
            <div className="border-sr-line bg-sr-surface/92 rounded-2xl border shadow-lg backdrop-blur-md">
              <TimelineStrip
                song={song}
                rangeSelection={selectedRange}
                masteredBars={masteredBars}
                setRange={(range) => {
                  if (!range) {
                    setSongConfig({ ...songConfig, loop: { ...loopConfig, enabled: false } })
                    return
                  }
                  setSongConfig({
                    ...songConfig,
                    loop: { enabled: true, range },
                  })
                }}
                isLooping={isLooping}
              />
              <TransportBar
                isPlaying={playerState.playing}
                isLoading={!playerState.canPlay}
                onTogglePlaying={() => player.toggle()}
                onClickRestart={() => player.restart()}
                isLooping={isLooping}
                onToggleLoop={() => handleLoopingToggle(!isLooping)}
                isWaiting={waiting}
                onToggleWaiting={handleWaitingToggle}
                isMetronomeOn={metronome.enabled}
                onToggleMetronome={handleMetronomeToggle}
                isCountdownOn={countdownEnabled}
                onToggleCountdown={() =>
                  setSongConfig({ ...songConfig, countdownEnabled: !countdownEnabled })
                }
                handsMode={hand === 'both' ? 'both' : hand === 'left' ? 'left' : 'right'}
                onChangeHands={(mode) => {
                  if (mode === 'both') {
                    setSongConfig({ ...songConfig, left: true, right: true })
                  } else if (mode === 'left') {
                    setSongConfig({ ...songConfig, left: true, right: false })
                  } else {
                    setSongConfig({ ...songConfig, left: false, right: true })
                  }
                }}
                metronome={metronome}
                onChangeMetronome={(patch) =>
                  setSongConfig({
                    ...songConfig,
                    metronome: { ...metronome, ...patch },
                  })
                }
              />
            </div>
          </div>
        )}
      </div>
      {!isRecording && (
        <>
          <MidiModal isOpen={isMidiModalOpen} onClose={() => setMidiModal(false)} />
          {(statsVisible || practiceOptions.showFloatingStats) && (
            <StatsPopup
              songId={id}
              totalBars={song?.measures.length ?? 0}
              activeHand={practiceHand}
            />
          )}
          <Toast
            open={!!toastMsg}
            onOpenChange={hideToast}
            title={toastMsg ? toastMsg : ''}
            toastKey={toastKey}
          />
          <RadixToast.Viewport className="fixed right-4 bottom-24 z-50 flex w-80 max-w-[100vw] flex-col-reverse gap-3 p-4" />
        </>
      )}
    </>
  )
}
