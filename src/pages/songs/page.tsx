import { AppBar, MarketingFooter, Modal } from '@/components'
import { useSongManifest } from '@/features/data/library'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import {
  computeSongMasterySummary,
  importMusicFiles,
  loadAllSongMastery,
  masteryMapAtom,
  removeSongMastery,
} from '@/features/persist'
import { isInitializedAtom } from '@/features/persist/persistence'
import { useEventListener } from '@/hooks'
import { FolderOpen } from '@/icons'
import { SongMetadata } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { ExternalLink, HelpCircle, LayoutGrid, List, Play, Search, Target, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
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
  const [showFirstVisitBox, setShowFirstVisitBox] = useState(false)
  const [holdProgress, setHoldProgress] = useState(0)
  const holdTimerRef = useRef<number | null>(null)

  const stopHoldDismiss = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current)
      holdTimerRef.current = null
    }
    setHoldProgress(0)
  }

  const startHoldDismiss = () => {
    stopHoldDismiss()
    const start = performance.now()
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - start
      const pct = Math.min(100, (elapsed / 10000) * 100)
      setHoldProgress(pct)
      if (pct >= 100) {
        stopHoldDismiss()
        dismissFirstVisitBox()
      }
    }, 50)
  }

  useEffect(() => {
    try {
      if (localStorage.getItem('leitmotif-library-welcome-seen') !== '1') {
        setShowFirstVisitBox(true)
      }
    } catch {}
  }, [])

  const dismissFirstVisitBox = () => {
    setShowFirstVisitBox(false)
    try {
      localStorage.setItem('leitmotif-library-welcome-seen', '1')
    } catch {}
  }
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<FilterTab>(() => {
    if (typeof window === 'undefined') return 'all'
    try {
      const saved = sessionStorage.getItem('leitmotif-library-tab')
      if (saved === 'all' || saved === 'builtin' || saved === 'local' || saved === 'practiced') {
        return saved
      }
    } catch {}
    return 'all'
  })

  useEffect(() => {
    try {
      sessionStorage.setItem('leitmotif-library-tab', activeTab)
    } catch {}
  }, [activeTab])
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
      <title>Library</title>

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
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      filteredSongs.length === 0 &&
                      search.trim().length > 0
                    ) {
                      window.open(
                        `https://musescore.com/sheetmusic?text=${encodeURIComponent(search.trim())}`,
                        '_blank',
                        'noopener,noreferrer',
                      )
                    }
                  }}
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
              {search.trim().length > 0 && (
                <a
                  href={`https://musescore.com/sheetmusic?text=${encodeURIComponent(search.trim())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-sr-ink px-4 py-2 text-xs font-semibold text-sr-surface shadow-sm transition hover:opacity-90"
                >
                  <span>Find &ldquo;{search.trim()}&rdquo; on MuseScore</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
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
                        <div className="flex items-center gap-1.5">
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
                          {activeTab === 'practiced' && (
                            <button
                              type="button"
                              aria-label="Remove from practiced"
                              title="Remove from practiced"
                              onClick={(e) => {
                                e.stopPropagation()
                                void removeSongMastery(song.id)
                              }}
                              className="cursor-pointer rounded-full p-1 text-sr-ink-2 transition hover:bg-sr-surface hover:text-sr-ink"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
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

          <div className="mt-auto flex justify-center pt-8">
            <Link
              to="/frequently-asked-questions"
              onClick={() => {
                try {
                  localStorage.setItem('leitmotif-library-songs-seen', '1')
                } catch {}
              }}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border border-sr-accent/60 bg-sr-accent/20 px-4 py-2 text-xs font-semibold text-sr-ink shadow-[0_0_18px_rgba(139,92,246,0.3)] transition hover:bg-sr-accent/30',
                typeof window !== 'undefined' &&
                  localStorage.getItem('leitmotif-library-songs-seen') !== '1' &&
                  'animate-pulse',
              )}
            >
              <HelpCircle className="h-3.5 w-3.5 text-sr-accent" />
              <span>where to get songs</span>
            </Link>
          </div>
        </main>

        {showFirstVisitBox && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md">
            <div className="relative flex w-full max-w-lg flex-col items-center gap-5 rounded-3xl border border-white/15 bg-[#141418] p-10 text-center text-white shadow-2xl">
              <p className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Want to find more songs?
              </p>
              <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
                {holdProgress > 0
                  ? holdProgress < 25
                    ? 'wow man, sure...'
                    : holdProgress < 50
                      ? 'really gonna skip the guide?'
                      : holdProgress < 75
                        ? "it's literally right there..."
                        : 'ughh, whatever 🙄🙄🙄'
                  : 'We put together a quick guide on where to get sheet music and MIDI files for Leitmotif.'}
              </p>
              <Link
                to="/frequently-asked-questions"
                onClick={() => {
                  stopHoldDismiss()
                  dismissFirstVisitBox()
                }}
                className="mt-1 inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-base font-semibold text-black shadow-lg transition hover:scale-[1.02] hover:bg-zinc-200"
              >
                <span>Read the guide →</span>
              </Link>
              <button
                type="button"
                onPointerDown={startHoldDismiss}
                onPointerUp={stopHoldDismiss}
                onPointerLeave={stopHoldDismiss}
                onPointerCancel={stopHoldDismiss}
                onContextMenu={(e) => e.preventDefault()}
                className="relative mt-1 cursor-pointer touch-none overflow-hidden rounded-full border border-white/15 px-5 py-2 text-xs text-zinc-400 transition select-none [-webkit-touch-callout:none] hover:text-white"
              >
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 bg-white/15 transition-none"
                  style={{ width: `${holdProgress}%` }}
                />
                <span className="relative z-10">
                  {holdProgress > 0
                    ? `Hold to dismiss (${Math.ceil((100 - holdProgress) / 10)}s)`
                    : 'Hold for 10s to dismiss'}
                </span>
              </button>
            </div>
          </div>
        )}

        <MarketingFooter />
      </div>
    </>
  )
}
