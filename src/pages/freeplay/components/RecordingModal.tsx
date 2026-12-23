import { Modal } from '@/components'
import { renderMidiToMp3 } from '@/features/audio/render-midi'
import { SongScrubBar, useSongScrubTimes } from '@/features/controls'
import { renameRecording, saveRecording } from '@/features/persist'
import { usePlayer } from '@/features/player'
import { SongPreview } from '@/features/SongPreview/SongPreview'
import { loadInstrument, soundfonts } from '@/features/synth/loadInstrument'
import { InstrumentName } from '@/features/synth/types'
import { useEventListener, usePlayerState } from '@/hooks'
import { Download, Loader, Share } from '@/icons'
import { SongSource } from '@/types'
import { base64ToBytes, bytesToBase64, formatInstrumentName } from '@/utils'
import { useAtomValue } from 'jotai'
import { BookmarkPlus, Check, ExternalLink, Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from 'react-aria-components'
import { useNavigate } from 'react-router'

const MAX_SHARE_URL_LENGTH = 4000

function downloadBlob(blob: Blob, filename: string) {
  const downloadLink = document.createElement('a')
  downloadLink.href = URL.createObjectURL(blob)
  downloadLink.download = filename
  downloadLink.click()
  URL.revokeObjectURL(downloadLink.href)
}

function sanitizeFileName(name: string): string {
  const trimmed = name.trim().replace(/[<>:"/\\|?*]+/g, '')
  return trimmed || 'recording'
}

type ModalProps = {
  show: boolean
  onClose: () => void
  songMeta?: { source: SongSource; id: string }
  midiBytes?: Uint8Array
  instrument?: InstrumentName
  existingRecordingId?: string
  initialTitle?: string
}

export default function SongPreviewModal({
  show = true,
  onClose = () => {},
  songMeta = undefined,
  midiBytes,
  instrument,
  existingRecordingId,
  initialTitle,
}: ModalProps) {
  const navigate = useNavigate()
  const { id, source } = songMeta ?? {}
  const player = usePlayer()
  const playerState = usePlayerState()
  const { currentTime, duration } = useSongScrubTimes()
  const song = useAtomValue(player.song)

  const [title, setTitle] = useState('My Recording')
  const [savedSongId, setSavedSongId] = useState<string | null>(null)
  const [savedTitle, setSavedTitle] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'too-long'>('idle')
  const [isMp3Rendering, setIsMp3Rendering] = useState(false)
  const [isSoundfontLoading, setIsSoundfontLoading] = useState(false)
  const [isSoundfontReady, setIsSoundfontReady] = useState(false)

  const noteCount = song?.notes.length
  const previewInstrument = player.synths?.[0]?.getInstrument?.()
  const instrumentLabel = previewInstrument ? formatInstrumentName(previewInstrument) : '-'
  const noteCountLabel = noteCount === undefined ? '-' : noteCount.toLocaleString()

  const rawBytes = useMemo(() => {
    if (midiBytes && midiBytes.length > 0) return midiBytes
    if (id && source === 'base64') return base64ToBytes(id)
    return null
  }, [midiBytes, id, source])

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return ''
    if (id && source === 'base64') {
      return `${window.location.origin}/play/?source=base64&id=${encodeURIComponent(id)}`
    }
    if (rawBytes && rawBytes.length <= 2900) {
      return `${window.location.origin}/play/?source=base64&id=${encodeURIComponent(bytesToBase64(rawBytes))}`
    }
    return ''
  }, [id, source, rawBytes])

  const shareUrlTooLong = !shareUrl || shareUrl.length > MAX_SHARE_URL_LENGTH

  useEffect(() => {
    if (!show) return
    if (existingRecordingId && initialTitle) {
      setTitle(initialTitle)
      setSavedSongId(existingRecordingId)
      setSavedTitle(initialTitle)
    } else {
      const now = new Date()
      const hh = String(now.getHours()).padStart(2, '0')
      const mm = String(now.getMinutes()).padStart(2, '0')
      setTitle(`Recording ${hh}-${mm}`)
      setSavedSongId(null)
      setSavedTitle(null)
    }
    setShareState('idle')
  }, [show, existingRecordingId, initialTitle])

  useEffect(() => {
    if (!show || !instrument) {
      setIsSoundfontReady(false)
      setIsSoundfontLoading(false)
      return
    }

    let active = true
    const hasSoundfont = !!soundfonts[instrument]
    setIsSoundfontReady(hasSoundfont)
    if (!hasSoundfont) {
      setIsSoundfontLoading(true)
      loadInstrument(instrument)
        .then(() => {
          if (!active) return
          setIsSoundfontReady(!!soundfonts[instrument])
        })
        .finally(() => {
          if (!active) return
          setIsSoundfontLoading(false)
        })
    }

    return () => {
      active = false
    }
  }, [instrument, show])

  useEventListener<KeyboardEvent>('keydown', (event) => {
    if (!show) return
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (event.key === ' ') {
      event.preventDefault()
      player.toggle()
    }
  })

  function handleClose() {
    player.stop()
    return onClose()
  }

  async function saveOrRenameReplay(openInPlayer = false) {
    if (!rawBytes || isSaving) return
    setIsSaving(true)
    const nextTitle = title.trim() || 'Recording'
    try {
      let targetId = savedSongId
      if (targetId) {
        if (nextTitle !== savedTitle) {
          await renameRecording(targetId, nextTitle)
          setSavedTitle(nextTitle)
        }
      } else {
        const saved = await saveRecording({
          title: nextTitle,
          bytes: rawBytes,
          instrument: instrument ?? 'acoustic_grand_piano',
        })
        targetId = saved.id
        setSavedSongId(saved.id)
        setSavedTitle(saved.title)
      }

      if (openInPlayer && targetId) {
        player.stop()
        onClose()
        navigate(`/play?id=${encodeURIComponent(targetId)}&source=recording`)
      }
    } catch (err) {
      console.error('Failed to save recording', err)
    } finally {
      setIsSaving(false)
    }
  }

  if (!show || !id || !source) {
    return null
  }

  const safeName = sanitizeFileName(title)
  const normalizedTitle = title.trim() || 'Recording'
  const isUpToDate = !!savedSongId && savedTitle === normalizedTitle

  return (
    <Modal
      show={show && !!id}
      onClose={handleClose}
      className="border-sr-line bg-sr-surface text-sr-ink overflow-hidden rounded-[26px] border p-0 shadow-2xl"
      modalClassName="max-w-[1060px] w-[min(96vw,1060px)] rounded-[26px] border-none bg-transparent shadow-none"
      overlayClassName="bg-black/60 backdrop-blur-sm"
    >
      <div className="bg-sr-surface flex h-[min(90vh,680px)] w-full flex-col text-left md:flex-row">
        <div
          className="relative min-h-[240px] flex-1 cursor-pointer overflow-hidden bg-[#16181f]"
          onClick={() => player.toggle()}
        >
          {!playerState.canPlay && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-black/40">
              <Loader width={42} height={42} className="animate-spin text-white" />
            </div>
          )}
          {id && source && <SongPreview songId={id} source={source} />}
        </div>

        <div className="border-sr-line bg-sr-surface-2 flex w-full flex-col border-t md:w-[400px] md:border-t-0 md:border-l">
          <div className="px-6 pt-6 pb-4">
            <span className="text-sr-ink-3 text-[11px] font-medium tracking-wide uppercase">
              Free Play Recording
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Recording title"
              placeholder="Recording name"
              className="border-sr-line bg-sr-surface text-sr-ink focus:border-sr-accent mt-1.5 w-full rounded-xl border px-3 py-2 text-base font-semibold outline-none"
            />
          </div>

          <div className="px-6 pb-4">
            <div className="border-sr-line bg-sr-surface rounded-2xl border p-3">
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
                <Button
                  className="bg-sr-surface-2 text-sr-ink hover:bg-sr-surface-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition"
                  onPress={() => player.toggle()}
                  aria-label={playerState.playing ? 'Pause preview' : 'Play preview'}
                >
                  {playerState.playing ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </Button>
                <div className="flex flex-col gap-1">
                  <SongScrubBar height={7} className="w-full" trackClassName="bg-sr-surface-3" />
                  <div className="text-sr-ink-2 flex items-center justify-between font-mono text-[10px]">
                    <span>{currentTime}</span>
                    <span>{duration}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 px-6">
            <div className="border-sr-line bg-sr-surface rounded-xl border px-3 py-1.5">
              <span className="text-sr-ink-3 block text-[10px] font-medium">Notes</span>
              <span className="text-sr-ink font-mono text-xs font-semibold">{noteCountLabel}</span>
            </div>
            <div className="border-sr-line bg-sr-surface rounded-xl border px-3 py-1.5">
              <span className="text-sr-ink-3 block text-[10px] font-medium">Sound</span>
              <span className="text-sr-ink text-xs font-semibold">{instrumentLabel}</span>
            </div>
            {rawBytes && (
              <div className="border-sr-line bg-sr-surface rounded-xl border px-3 py-1.5">
                <span className="text-sr-ink-3 block text-[10px] font-medium">Size</span>
                <span className="text-sr-ink font-mono text-xs font-semibold">
                  {(rawBytes.length / 1024).toFixed(1)} KB
                </span>
              </div>
            )}
          </div>

          <div className="border-sr-line mt-auto flex flex-col gap-2.5 border-t px-6 py-5">
            {/* Unlimited-length local replay actions */}
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                isDisabled={!rawBytes || isSaving || isUpToDate}
                onPress={() => void saveOrRenameReplay(false)}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-xs font-semibold transition disabled:opacity-50"
              >
                {isUpToDate ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>
                      {isSaving ? 'Saving...' : savedSongId ? 'Save Name' : 'Save Replay'}
                    </span>
                  </>
                )}
              </Button>

              <Button
                isDisabled={!rawBytes || isSaving}
                onPress={() => void saveOrRenameReplay(true)}
                className="bg-sr-ink text-sr-surface flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open in Player</span>
              </Button>
            </div>

            {/* Downloads & Share */}
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                isDisabled={!rawBytes}
                onPress={() => {
                  if (!rawBytes) return
                  const blob = new Blob([rawBytes as BlobPart], { type: 'audio/midi' })
                  downloadBlob(blob, `${safeName}.mid`)
                }}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-xs font-medium transition disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>MIDI</span>
              </Button>

              <Button
                isDisabled={
                  !rawBytes ||
                  !instrument ||
                  isMp3Rendering ||
                  isSoundfontLoading ||
                  !isSoundfontReady
                }
                onPress={async () => {
                  if (!rawBytes || !instrument) return
                  setIsMp3Rendering(true)
                  try {
                    const mp3Blob = await renderMidiToMp3(rawBytes, instrument)
                    downloadBlob(mp3Blob, `${safeName}.mp3`)
                  } catch (error) {
                    console.error('Failed to render MP3', error)
                  } finally {
                    setIsMp3Rendering(false)
                  }
                }}
                className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-xs font-medium transition disabled:opacity-50"
              >
                {isMp3Rendering || isSoundfontLoading ? (
                  <Loader width={14} height={14} className="animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {isSoundfontLoading ? 'Loading...' : isMp3Rendering ? 'Rendering...' : 'MP3'}
                </span>
              </Button>
            </div>

            <Button
              isDisabled={shareUrlTooLong}
              onPress={() => {
                if (shareUrlTooLong || !shareUrl) {
                  setShareState('too-long')
                  return
                }
                navigator.clipboard?.writeText(shareUrl)
                setShareState('copied')
                window.setTimeout(() => setShareState('idle'), 2000)
              }}
              className="border-sr-line text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border bg-transparent text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Share className="h-3.5 w-3.5" />
              <span>
                {shareUrlTooLong
                  ? 'Too long for URL (save Replay or download instead)'
                  : shareState === 'copied'
                    ? 'Link copied!'
                    : 'Copy Share Link'}
              </span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
