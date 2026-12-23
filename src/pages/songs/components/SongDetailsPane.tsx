import { useSong } from '@/features/data'
import {
  computeSongMasterySummary,
  createPlaylist,
  isUploadedSongId,
  masteryMapAtom,
  playlistsAtom,
  PracticeHand,
  renameRecording,
  renameUploadedSong,
  toggleSongInPlaylist,
} from '@/features/persist'
import { SongPreview } from '@/features/SongPreview'
import { SongMetadata, VisualizationMode } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { Check, ChevronDown, Pencil, Play, Plus, Target, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

type SongDetailsPaneProps = {
  songMeta?: SongMetadata
}

export default function SongDetailsPane({ songMeta }: SongDetailsPaneProps) {
  if (!songMeta) {
    return (
      <div className="border-sr-line bg-sr-surface text-sr-ink-2 flex h-full flex-col items-center justify-center rounded-lg border p-6 text-center text-sm">
        Select a song from the library to preview it and view Bar Mastery progress.
      </div>
    )
  }

  return <SongDetailsPaneContent songMeta={songMeta} />
}

function SongDetailsPaneContent({ songMeta }: { songMeta: SongMetadata }) {
  const navigate = useNavigate()
  const [previewMode, setPreviewMode] = useState<VisualizationMode>('score')
  const [selectedHand, setSelectedHand] = useState<PracticeHand>('both')
  const [showBarTable, setShowBarTable] = useState(false)
  const [isRenamingTitle, setIsRenamingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState(songMeta.title)
  const [isAddingPlaylist, setIsAddingPlaylist] = useState(false)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const masteryMap = useAtomValue(masteryMapAtom)
  const playlists = useAtomValue(playlistsAtom)
  const canRename = isUploadedSongId(songMeta.id) || songMeta.source === 'recording'

  useEffect(() => {
    setIsRenamingTitle(false)
    setDraftTitle(songMeta.title)
  }, [songMeta.id, songMeta.title])

  async function commitRename() {
    const trimmed = draftTitle.trim()
    if (trimmed) {
      if (songMeta.source === 'recording') {
        await renameRecording(songMeta.id, trimmed)
      } else if (isUploadedSongId(songMeta.id)) {
        await renameUploadedSong(songMeta.id, trimmed)
      }
    }
    setIsRenamingTitle(false)
  }

  async function handleCreatePlaylistForSong() {
    const trimmed = newPlaylistName.trim()
    if (!trimmed) return
    await createPlaylist(trimmed, [songMeta.id])
    setNewPlaylistName('')
    setIsAddingPlaylist(false)
  }

  const { data: song } = useSong(songMeta.id, songMeta.source)

  const songMastery = masteryMap[songMeta.id]
  const totalBars = song?.measures.length ?? songMastery?.totalBars ?? 0
  const summary = computeSongMasterySummary(songMastery, totalBars, selectedHand)
  const barNumbers = Array.from({ length: totalBars }, (_, i) => i + 1)

  const keySig = song?.keySignature ?? '-'
  const timeSig = song?.timeSignature
    ? `${song.timeSignature.numerator}/${song.timeSignature.denominator}`
    : '4/4'
  const bpm = song?.bpms?.[0]?.bpm ? `${Math.round(song.bpms[0].bpm)} BPM` : '-'
  const trackCount = song ? Object.keys(song.tracks).length : 0
  const noteCount = song?.notes.length ?? 0

  const openPlayer = (practice: boolean) => {
    const params = new URLSearchParams({
      id: songMeta.id,
      source: songMeta.source,
    })
    if (practice) {
      params.set('practice', '1')
    }
    navigate(`/play?${params.toString()}`)
  }

  return (
    <div className="border-sr-line bg-sr-surface text-sr-ink flex h-full flex-col overflow-y-auto rounded-lg border p-4">
      {/* Header */}
      <div className="mb-3 flex flex-col gap-1 pr-9">
        {isRenamingTitle ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void commitRename()
            }}
          >
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              autoFocus
              aria-label="Song title"
              className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-accent min-w-0 flex-1 rounded-lg border px-2.5 py-1 text-sm font-semibold outline-none"
            />
            <button
              type="submit"
              aria-label="Save name"
              className="bg-sr-ink text-sr-surface flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Cancel rename"
              onClick={() => {
                setIsRenamingTitle(false)
                setDraftTitle(songMeta.title)
              }}
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-1.5">
            <h3 className="text-sr-ink truncate text-base font-semibold" title={songMeta.title}>
              {songMeta.title}
            </h3>
            {canRename && (
              <button
                type="button"
                aria-label="Rename song"
                title="Rename"
                onClick={() => {
                  setDraftTitle(songMeta.title)
                  setIsRenamingTitle(true)
                }}
                className="text-sr-ink-3 hover:bg-sr-surface-2 hover:text-sr-ink flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition"
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
        <div className="text-sr-ink-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>
            Key: <strong className="text-sr-ink font-medium">{keySig}</strong>
          </span>
          <span>
            Time: <strong className="text-sr-ink font-medium">{timeSig}</strong>
          </span>
          <span>
            Tempo: <strong className="text-sr-ink font-medium">{bpm}</strong>
          </span>
          {song && (
            <span>
              {trackCount} {trackCount === 1 ? 'track' : 'tracks'} · {noteCount} notes
            </span>
          )}
          <span>{formatTime(songMeta.duration)}</span>
        </div>
      </div>

      {/* Preview Mode Switcher */}
      <div className="border-sr-line bg-sr-surface-2 mb-2 grid grid-cols-3 rounded-md border p-0.5 text-[11px] font-semibold">
        {(
          [
            { id: 'score', label: 'Score' },
            { id: 'sheet', label: 'Sheet hero' },
            { id: 'falling-notes', label: 'Piano roll' },
          ] as const
        ).map((mode) => (
          <button
            key={mode.id}
            type="button"
            onClick={() => setPreviewMode(mode.id)}
            className={clsx(
              'cursor-pointer rounded-[4px] py-1 transition',
              previewMode === mode.id
                ? 'bg-sr-surface text-sr-ink shadow-xs'
                : 'text-sr-ink-2 hover:text-sr-ink',
            )}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* Interactive Mini Preview */}
      <div className="border-sr-line bg-paper relative mb-3 h-56 w-full overflow-hidden rounded-md border">
        <SongPreview
          songId={songMeta.id}
          source={songMeta.source}
          visualization={previewMode}
          zoom={previewMode === 'sheet' ? 0.58 : previewMode === 'score' ? 0.72 : 1}
        />
      </div>

      {/* Action Buttons */}
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => openPlayer(false)}
          className="bg-sr-ink text-sr-surface flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition hover:opacity-90"
        >
          <Play className="h-3.5 w-3.5" />
          Play
        </button>
        <button
          type="button"
          onClick={() => openPlayer(true)}
          className="border-sr-accent bg-sr-accent/10 text-sr-accent hover:bg-sr-accent/20 flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition"
        >
          <Target className="h-3.5 w-3.5" />
          Practice
        </button>
      </div>

      {/* Playlists Assignment */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="text-sr-ink-3 text-[11px] font-medium">Playlists:</span>
        {playlists.map((pl) => {
          const active = pl.songIds.includes(songMeta.id)
          return (
            <button
              key={pl.id}
              type="button"
              onClick={() => void toggleSongInPlaylist(pl.id, songMeta.id)}
              className={clsx(
                'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                active
                  ? 'border-sr-accent/50 bg-sr-accent/15 text-sr-accent'
                  : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
              )}
            >
              {active && <Check className="h-2.5 w-2.5" />}
              <span>{pl.name}</span>
            </button>
          )
        })}
        {isAddingPlaylist ? (
          <form
            className="inline-flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              void handleCreatePlaylistForSong()
            }}
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="Name..."
              autoFocus
              className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-accent w-24 rounded-full border px-2.5 py-0.5 text-[11px] outline-none"
            />
            <button
              type="submit"
              className="bg-sr-ink text-sr-surface flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
            >
              <Check className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAddingPlaylist(false)
                setNewPlaylistName('')
              }}
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsAddingPlaylist(true)}
            className="border-sr-line-2 text-sr-ink-2 hover:border-sr-ink hover:text-sr-ink inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px] transition"
          >
            <Plus className="h-2.5 w-2.5" />
            <span>New</span>
          </button>
        )}
      </div>

      {/* Bar Mastery Progress Section */}
      <div className="border-sr-line space-y-2.5 border-t pt-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sr-ink text-xs font-semibold">Progress</div>
            <div className="text-sr-ink-2 text-[11px]">
              {summary.percent}% mastered ({summary.masteredCount} / {summary.totalBars} bars)
            </div>
          </div>
          <div className="border-sr-line bg-sr-surface-2 flex rounded-md border p-0.5 text-[10px] font-semibold uppercase">
            {(['both', 'left', 'right'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setSelectedHand(h)}
                className={clsx(
                  'cursor-pointer rounded-[4px] px-2 py-0.5 transition',
                  selectedHand === h
                    ? 'bg-sr-surface text-sr-ink shadow-xs'
                    : 'text-sr-ink-2 hover:text-sr-ink',
                )}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        {/* Bar Mastery Grid */}
        {totalBars > 0 && (
          <div className="flex flex-wrap gap-1">
            {barNumbers.map((barNum) => {
              const stat = songMastery?.bars[barNum]?.[selectedHand]
              const isMastered = stat?.mastered ?? false
              const hasAttempt = (stat?.attempts ?? 0) > 0
              const title = stat
                ? `Bar ${barNum}: ${stat.bestAccuracy}% best @ ${stat.bestTempo}% tempo${isMastered ? ' (Mastered)' : ''}`
                : `Bar ${barNum}: Not practiced yet`
              return (
                <div
                  key={barNum}
                  title={title}
                  className={clsx(
                    'flex h-5 w-6 items-center justify-center rounded font-mono text-[10px] font-medium',
                    isMastered
                      ? 'bg-[#66800b] text-white dark:bg-[#879a39]'
                      : hasAttempt
                        ? 'bg-sr-accent/25 text-sr-accent'
                        : 'bg-sr-surface-2 text-sr-ink-2',
                  )}
                >
                  {barNum}
                </div>
              )
            })}
          </div>
        )}

        {/* Expandable Bar Accuracy Table */}
        {totalBars > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowBarTable((prev) => !prev)}
              className="text-sr-ink-2 hover:text-sr-ink flex cursor-pointer items-center gap-1 text-[11px] font-medium transition"
            >
              <ChevronDown
                className={clsx('h-3.5 w-3.5 transition-transform', showBarTable && 'rotate-180')}
              />
              {showBarTable ? 'Hide bar accuracy table' : 'Expand bar accuracy table'}
            </button>
            {showBarTable && (
              <div className="border-sr-line mt-2 max-h-48 overflow-y-auto rounded-md border">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-sr-line bg-sr-surface-2 text-sr-ink-2 sticky top-0 border-b">
                    <tr>
                      <th className="px-2 py-1 font-semibold">Bar</th>
                      <th className="px-2 py-1 font-semibold">Both</th>
                      <th className="px-2 py-1 font-semibold">Left</th>
                      <th className="px-2 py-1 font-semibold">Right</th>
                    </tr>
                  </thead>
                  <tbody className="divide-sr-line divide-y">
                    {barNumbers.map((barNum) => {
                      const rec = songMastery?.bars[barNum]
                      const fmt = (h: PracticeHand) =>
                        rec?.[h] ? `${rec[h]!.bestAccuracy}% @ ${rec[h]!.bestTempo}%` : '-'
                      return (
                        <tr key={barNum} className="text-sr-ink">
                          <td className="text-sr-ink-2 px-2 py-1">{barNum}</td>
                          <td className="px-2 py-1">{fmt('both')}</td>
                          <td className="px-2 py-1">{fmt('left')}</td>
                          <td className="px-2 py-1">{fmt('right')}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
