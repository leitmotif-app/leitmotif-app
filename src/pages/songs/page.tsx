import { AppBar, MarketingFooter, Modal } from '@/components'
import { useSongManifest } from '@/features/data/library'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import {
  computeSongMasterySummary,
  importMusicFiles,
  loadAllSongMastery,
  masteryMapAtom,
} from '@/features/persist'
import { isInitializedAtom } from '@/features/persist/persistence'
import { useEventListener } from '@/hooks'
import { FolderOpen } from '@/icons'
import { SongMetadata } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { LayoutGrid, List, Play, Search, Target, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Table } from './components'
import ManageFoldersForm from './components/AddFolderForm'
import SongDetailsPane from './components/SongDetailsPane'
import { TableSkeleton } from './components/Table/Table'

type FilterTab = 'all' | 'builtin' | 'local' | 'practiced'
type ViewMode = 'grid' | 'list'

export default function SelectSongPage() {
  const navigate = useNavigate()
  const songs: SongMetadata[] = useSongManifest()
  const isInitialized = useAtomValue(isInitializedAtom)
  const masteryMap = useAtomValue(masteryMapAtom)
  const [isUploadFormOpen, setUploadForm] = useState(false)
  const [stageSongId, setStageSongId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadAllSongMastery()
  }, [])

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return songs.filter((s) => {
      if (activeTab === 'builtin' && s.source !== 'builtin') return false
      if (activeTab === 'local' && s.source !== 'local') return false
      if (activeTab === 'practiced' && !masteryMap[s.id]) return false
      if (q && !s.title.toLowerCase().includes(q)) return false
      return true
    })
  }, [songs, activeTab, masteryMap, search])

  const stageSongMeta = useMemo(
    () => (stageSongId ? songs.find((s) => s.id === stageSongId) : undefined),
    [songs, stageSongId],
  )

  useEventListener<KeyboardEvent>('keydown', (event) => {
    if (event.key === 'Escape') {
      setUploadForm(false)
      setStageSongId(null)
    }
  })

  return (
    <>
      <title>Library — Leitmotif</title>

      <Modal
        show={isUploadFormOpen}
        onClose={() => setUploadForm(false)}
        className="w-[min(100vw,500px)] rounded-2xl border border-sr-line bg-sr-surface text-sr-ink shadow-2xl"
      >
        <ManageFoldersForm onClose={() => setUploadForm(false)} />
      </Modal>

      {/* Focused Dialed.gg-style Song Stage Modal */}
      <Modal
        show={Boolean(stageSongMeta)}
        onClose={() => setStageSongId(null)}
        className="w-[min(94vw,520px)] max-h-[88vh] overflow-hidden rounded-[24px] border border-sr-line bg-sr-surface p-0 text-sr-ink shadow-2xl [&>button]:hidden"
        modalClassName="bg-transparent border-none shadow-none"
        overlayClassName="bg-black/60 backdrop-blur-sm"
      >
        <div className="relative max-h-[88vh] overflow-y-auto">
          <button
            type="button"
            aria-label="Close preview"
            onClick={() => setStageSongId(null)}
            className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface/90 text-sr-ink-2 transition hover:bg-sr-surface-2 hover:text-sr-ink"
          >
            <X className="h-4 w-4" />
          </button>
          <SongDetailsPane songMeta={stageSongMeta} />
        </div>
      </Modal>

      <div className="flex min-h-screen w-full flex-col bg-sr-surface text-sr-ink">
        <AppBar />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SUPPORTED_SONG_EXTENSIONS.join(',')}
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              const imported = await importMusicFiles(e.target.files)
              if (imported.length > 0) {
                setStageSongId(imported[0].id)
              }
              e.target.value = ''
            }
          }}
        />

        <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col gap-6 px-6 pt-4 pb-16">
          {/* Header Row */}
          <div className="lm-fade-up flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-sr-ink">library</h1>
              <span className="font-mono text-xs text-sr-ink-2">
                {filteredSongs.length} {filteredSongs.length === 1 ? 'piece' : 'pieces'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-3.5 py-1.5 text-xs font-semibold text-sr-surface transition hover:opacity-90 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>import files</span>
              </button>
              <button
                type="button"
                onClick={() => setUploadForm(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sr-line-2 bg-sr-surface px-3.5 py-1.5 text-xs font-medium text-sr-ink transition hover:bg-sr-surface-2"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>folders</span>
              </button>
            </div>
          </div>

          {/* Filter Chips + Pill Search + View Switcher */}
          <div className="lm-fade-up flex flex-wrap items-center justify-between gap-3" style={{ animationDelay: '50ms' }}>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'all' },
                  { id: 'builtin', label: 'built-in' },
                  { id: 'local', label: 'imported' },
                  { id: 'practiced', label: 'practiced' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActiveTab(chip.id)}
                  className={clsx(
                    'cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition active:scale-95',
                    activeTab === chip.id
                      ? 'bg-sr-ink text-sr-surface shadow-xs'
                      : 'border border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-sr-ink-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="search pieces…"
                  className="w-44 rounded-full border border-sr-line bg-sr-surface-2 py-1.5 pr-3 pl-8 text-xs text-sr-ink placeholder:text-sr-ink-2 focus:border-sr-accent focus:outline-none sm:w-56"
                />
              </div>
              <div className="flex rounded-full border border-sr-line bg-sr-surface-2 p-0.5">
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setViewMode('grid')}
                  className={clsx(
                    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition',
                    viewMode === 'grid'
                      ? 'bg-sr-surface text-sr-ink shadow-xs'
                      : 'text-sr-ink-2 hover:text-sr-ink',
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setViewMode('list')}
                  className={clsx(
                    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition',
                    viewMode === 'list'
                      ? 'bg-sr-surface text-sr-ink shadow-xs'
                      : 'text-sr-ink-2 hover:text-sr-ink',
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Content: Reactive Song Card Grid or Sortable Table */}
          {!isInitialized ? (
            <TableSkeleton />
          ) : viewMode === 'list' ? (
            <div className="flex min-h-[460px] flex-1 flex-col">
              <Table
                rows={filteredSongs}
                search={search}
                selectedId={stageSongId ?? undefined}
                masteryMap={masteryMap}
                onSelectRow={(id) => setStageSongId(id)}
              />
            </div>
          ) : filteredSongs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-sr-line-2 bg-sr-surface-2/40 py-16 text-center">
              <p className="text-sm font-medium text-sr-ink">No matching pieces</p>
              <p className="mt-1 text-xs text-sr-ink-2">
                Try another filter or import your own MIDI, MusicXML, ABC, or LilyPond file.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSongs.map((song, idx) => {
                const mastery = masteryMap[song.id]
                const summary = computeSongMasterySummary(mastery, 0, 'both')
                const [pieceTitle, composer] = song.title.split(' - ')

                return (
                  <div
                    key={song.id}
                    onClick={() => setStageSongId(song.id)}
                    style={{ animationDelay: `${Math.min(idx * 25, 250)}ms` }}
                    className="lm-fade-up lm-card group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[20px] border border-sr-line bg-sr-surface-2 p-5 text-left"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full border border-sr-line bg-sr-surface px-2 py-0.5 font-mono text-[10px] font-medium text-sr-ink-2">
                          {formatTime(song.duration)}
                        </span>
                        {mastery ? (
                          <span
                            className={clsx(
                              'rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold',
                              summary.percent >= 90
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-sr-accent/15 text-sr-accent',
                            )}
                          >
                            {summary.percent}% mastered
                          </span>
                        ) : (
                          <span className="text-[10px] text-sr-ink-3">
                            {song.source === 'local' ? 'imported' : 'built-in'}
                          </span>
                        )}
                      </div>

                      <h2
                        className="mt-3 line-clamp-1 text-[16px] font-semibold tracking-[-0.015em] text-sr-ink"
                        title={song.title}
                      >
                        {pieceTitle}
                      </h2>
                      <p className="mt-0.5 line-clamp-1 text-xs text-sr-ink-2">
                        {composer ?? (song.source === 'local' ? song.file : 'Classical repertoire')}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(
                            `/play?id=${encodeURIComponent(song.id)}&source=${encodeURIComponent(song.source)}`,
                          )
                        }}
                        className="lm-pill-cta inline-flex cursor-pointer items-center gap-1 rounded-full bg-sr-ink px-3.5 py-1.5 text-[11px] font-semibold text-sr-surface transition hover:opacity-90 active:scale-95"
                      >
                        <Play className="h-3 w-3" />
                        <span>play</span>
                        <span className="lm-pill-arrow" aria-hidden="true">
                          →
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(
                            `/play?id=${encodeURIComponent(song.id)}&source=${encodeURIComponent(song.source)}&practice=1`,
                          )
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-sr-line-2 bg-sr-surface px-3 py-1.5 text-[11px] font-medium text-sr-ink-2 transition hover:border-sr-accent hover:text-sr-accent"
                      >
                        <Target className="h-3 w-3" />
                        <span>practice</span>
                      </button>
                    </div>

                    {/* Subtle mastery progress bar along bottom edge */}
                    {summary.percent > 0 && (
                      <div className="absolute right-0 bottom-0 left-0 h-[3px] bg-sr-line/50">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${summary.percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
