import { AppBar, MarketingFooter, Modal } from '@/components'
import { fetchSong } from '@/features/data'
import { useSongManifest } from '@/features/data/library'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import {
  computeSongMasterySummary,
  deleteRecording,
  deleteUploadedSong,
  importMusicFiles,
  isUploadedSongId,
  loadAllSongMastery,
  loadRecordings,
  masteryMapAtom,
  recordingsAtom,
  removeSongMastery,
  renameRecording,
  StoredRecording,
} from '@/features/persist'
import { isInitializedAtom } from '@/features/persist/persistence'
import { getSynthStub } from '@/features/synth'
import { useEventListener, useLazyStableRef } from '@/hooks'
import { FolderOpen } from '@/icons'
import { Song, SongMetadata, SongNote, SustainEvent } from '@/types'
import { formatInstrumentName, formatTime } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import {
  Check,
  ExternalLink,
  HelpCircle,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Search,
  Shuffle,
  Square,
  Target,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Table } from './components'
import ManageFoldersForm from './components/AddFolderForm'
import SongDetailsPane from './components/SongDetailsPane'
import { TableSkeleton } from './components/Table/Table'

type FilterTab = 'all' | 'builtin' | 'local' | 'practiced' | 'replays'
type ViewMode = 'grid' | 'list'
type SortMode = 'title' | 'shortest' | 'longest'

type CardAccent = {
  hex: string
  glow: string
  border: string
}

const CARD_ACCENTS: CardAccent[] = [
  {
    hex: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.12)',
    border: 'rgba(56, 189, 248, 0.34)',
  },
  {
    hex: '#818cf8',
    glow: 'rgba(129, 140, 248, 0.12)',
    border: 'rgba(129, 140, 248, 0.34)',
  },
  {
    hex: '#34d399',
    glow: 'rgba(52, 211, 153, 0.12)',
    border: 'rgba(52, 211, 153, 0.34)',
  },
  {
    hex: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.11)',
    border: 'rgba(245, 158, 11, 0.32)',
  },
  {
    hex: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.11)',
    border: 'rgba(251, 113, 133, 0.32)',
  },
]

const PREVIEW_DURATION_SEC = 10.5

function selectHighlightPreview(song: Song): {
  windowNotes: SongNote[]
  windowSustain: SustainEvent[]
  startTime: number
  totalMs: number
} {
  const sorted = [...song.notes].sort((a, b) => a.time - b.time)
  if (sorted.length === 0) {
    return { windowNotes: [], windowSustain: [], startTime: 0, totalMs: 0 }
  }

  const totalDur = song.duration || sorted[sorted.length - 1].time + sorted[sorted.length - 1].duration
  let bestStart = sorted[0].time

  if (totalDur > PREVIEW_DURATION_SEC + 1.5) {
    const maxStart = Math.max(0, totalDur - PREVIEW_DURATION_SEC)
    const measureStarts = (song.measures ?? [])
      .map((m) => m.time)
      .filter((t) => t <= maxStart)
    const candidates =
      measureStarts.length > 0
        ? measureStarts
        : Array.from({ length: Math.max(1, Math.floor(maxStart / 2)) }, (_, i) => i * 2)

    let bestScore = -Infinity
    let leftIdx = 0

    for (const start of candidates) {
      while (leftIdx < sorted.length && sorted[leftIdx].time < start - 1e-4) {
        leftIdx++
      }
      const end = start + PREVIEW_DURATION_SEC
      let count = 0
      let trebleCount = 0
      let velSum = 0
      const pitchClasses = new Set<number>()

      for (let i = leftIdx; i < sorted.length && sorted[i].time <= end; i++) {
        const n = sorted[i]
        count++
        if (n.midiNote >= 60) trebleCount++
        velSum += typeof n.velocity === 'number' ? n.velocity : 80
        pitchClasses.add(((n.midiNote % 12) + 12) % 12)
      }

      if (count < 4) continue
      const density = count / PREVIEW_DURATION_SEC
      const densityScore = density <= 8 ? density * 1.4 : 8 * 1.4 - (density - 8) * 0.25
      const trebleRatio = trebleCount / count
      const avgVelNorm = velSum / count / 127
      const varietyScore = Math.min(1, pitchClasses.size / 7)
      const positionBonus = 1 - start / Math.max(1, totalDur)

      const score =
        densityScore +
        trebleRatio * 4.5 +
        varietyScore * 3.5 +
        avgVelNorm * 2.5 +
        positionBonus * 1.2

      if (score > bestScore) {
        bestScore = score
        bestStart = start
      }
    }
  }

  const windowEnd = bestStart + PREVIEW_DURATION_SEC
  const windowNotes = sorted.filter((n) => n.time >= bestStart - 1e-4 && n.time <= windowEnd)
  const effectiveStart = windowNotes.length > 0 ? windowNotes[0].time : bestStart
  const windowSustain = (song.sustainEvents ?? []).filter(
    (ev) => ev.time >= effectiveStart - 1e-4 && ev.time <= windowEnd,
  )
  const lastNoteEnd =
    windowNotes.length > 0
      ? Math.max(...windowNotes.map((n) => n.time - effectiveStart + Math.min(1.6, n.duration)))
      : 0
  const totalMs = Math.min(11500, Math.max(900, Math.round(lastNoteEnd * 1000) + 450))

  return { windowNotes, windowSustain, startTime: effectiveStart, totalMs }
}

function hashTitle(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function updateCardSpotlight(e: React.PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`)
}

function SongPhraseMotif({
  hash,
  accentHex,
  isPreviewing,
  previewTick,
}: {
  hash: number
  accentHex: string
  isPreviewing: boolean
  previewTick: number
}) {
  const notes = useMemo(() => {
    return Array.from({ length: 8 }, (_, i) => {
      const lane = ((hash >>> ((i * 3) % 24)) + i * 2) % 6
      const width = 9 + (((hash >>> ((i * 5) % 20)) % 3) * 4)
      return {
        x: 6 + i * 23,
        y: 5 + lane * 4,
        w: width,
      }
    })
  }, [hash])

  return (
    <div
      className="relative mt-4 h-8 w-full overflow-hidden rounded-xl border border-sr-line/60 bg-sr-surface/40 px-2 py-1 transition-colors duration-300 group-hover:border-sr-line-2 group-hover:bg-sr-surface/65"
      aria-hidden="true"
    >
      <svg viewBox="0 0 200 30" className="h-full w-full" preserveAspectRatio="none">
        {[6, 12, 18, 24].map((lineY) => (
          <line
            key={lineY}
            x1="0"
            x2="200"
            y1={lineY}
            y2={lineY}
            stroke="currentColor"
            strokeOpacity="0.1"
            strokeWidth="0.7"
          />
        ))}
        {notes.map((note, idx) => {
          const isLit = isPreviewing && (previewTick - 1) % notes.length === idx
          return (
            <rect
              key={idx}
              x={note.x}
              y={note.y}
              width={note.w}
              height={3.6}
              rx={1.8}
              fill={isLit ? accentHex : 'currentColor'}
              className={clsx(
                'transition-all duration-200',
                isLit
                  ? 'opacity-100'
                  : 'opacity-28 group-hover:opacity-60',
              )}
              style={
                isLit
                  ? { filter: `drop-shadow(0 0 4px ${accentHex})` }
                  : undefined
              }
            />
          )
        })}
      </svg>
    </div>
  )
}

export default function SelectSongPage() {
  const navigate = useNavigate()
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const songs: SongMetadata[] = useSongManifest()
  const recordings = useAtomValue(recordingsAtom)
  const isInitialized = useAtomValue(isInitializedAtom)
  const masteryMap = useAtomValue(masteryMapAtom)
  const [isUploadFormOpen, setUploadForm] = useState(false)
  const [stageSongId, setStageSongId] = useState<string | null>(null)
  const [previewSongId, setPreviewSongId] = useState<string | null>(null)
  const [previewTick, setPreviewTick] = useState(0)
  const previewTimersRef = useRef<number[]>([])
  const previewActiveMidisRef = useRef<Set<number>>(new Set())
  const [search, setSearch] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('title')
  const [editingReplayId, setEditingReplayId] = useState<string | null>(null)
  const [draftReplayTitle, setDraftReplayTitle] = useState('')
  const [activeTab, setActiveTab] = useState<FilterTab>(() => {
    if (typeof window === 'undefined') return 'all'
    try {
      const saved = sessionStorage.getItem('leitmotif-library-tab')
      if (
        saved === 'all' ||
        saved === 'builtin' ||
        saved === 'local' ||
        saved === 'practiced' ||
        saved === 'replays'
      ) {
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
    void loadRecordings()
    return () => {
      previewTimersRef.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  const stopPreview = useCallback(() => {
    previewTimersRef.current.forEach((id) => window.clearTimeout(id))
    previewTimersRef.current = []
    synth.setSustain?.(false)
    for (const midiNote of previewActiveMidisRef.current) {
      synth.stopNote(midiNote)
    }
    previewActiveMidisRef.current.clear()
    setPreviewSongId(null)
  }, [synth])

  const replayMetaMap = useMemo(() => {
    const map = new Map<string, StoredRecording>()
    for (const rec of recordings) {
      map.set(rec.id, rec)
    }
    return map
  }, [recordings])

  const replaySongs = useMemo<SongMetadata[]>(
    () =>
      recordings.map((rec) => ({
        id: rec.id,
        title: rec.title,
        file: `${rec.title}.mid`,
        source: 'recording',
        difficulty: 0,
        duration: rec.duration,
        lastModified: rec.createdAt,
      })),
    [recordings],
  )

  const handleDeleteSong = useCallback(
    async (songId: string) => {
      if (previewSongId === songId) {
        stopPreview()
      }
      if (stageSongId === songId) {
        setStageSongId(null)
      }
      if (replayMetaMap.has(songId)) {
        await deleteRecording(songId)
      } else {
        await deleteUploadedSong(songId)
      }
      await removeSongMastery(songId)
    },
    [previewSongId, replayMetaMap, stageSongId, stopPreview],
  )

  const handleCommitReplayRename = useCallback(
    async (id: string) => {
      const trimmed = draftReplayTitle.trim()
      if (trimmed) {
        await renameRecording(id, trimmed)
      }
      setEditingReplayId(null)
      setDraftReplayTitle('')
    },
    [draftReplayTitle],
  )

  const toggleSongPreview = useCallback(
    async (songMeta: SongMetadata, e: React.MouseEvent) => {
      e.stopPropagation()
      if (previewSongId === songMeta.id) {
        stopPreview()
        return
      }
      stopPreview()
      setPreviewSongId(songMeta.id)
      setPreviewTick(0)
      try {
        const song = await fetchSong(songMeta.id, songMeta.source)
        const { windowNotes, windowSustain, startTime, totalMs } = selectHighlightPreview(song)
        if (windowNotes.length === 0) {
          setPreviewSongId(null)
          return
        }

        windowSustain.forEach((ev) => {
          const delayMs = Math.max(0, Math.round((ev.time - startTime) * 1000))
          const tSus = window.setTimeout(() => {
            synth.setSustain?.(ev.value)
          }, delayMs)
          previewTimersRef.current.push(tSus)
        })

        windowNotes.forEach((note, i) => {
          const startMs = Math.max(0, Math.round((note.time - startTime) * 1000))
          const durMs = Math.min(1800, Math.max(140, Math.round(note.duration * 1000)))
          const vel =
            typeof note.velocity === 'number'
              ? Math.max(16, Math.min(127, Math.round(note.velocity)))
              : 78
          const tOn = window.setTimeout(() => {
            setPreviewTick(i + 1)
            previewActiveMidisRef.current.add(note.midiNote)
            synth.playNote(note.midiNote, vel)
          }, startMs)
          const tOff = window.setTimeout(() => {
            previewActiveMidisRef.current.delete(note.midiNote)
            synth.stopNote(note.midiNote)
          }, startMs + durMs)
          previewTimersRef.current.push(tOn, tOff)
        })

        const tDone = window.setTimeout(() => stopPreview(), totalMs)
        previewTimersRef.current.push(tDone)
      } catch {
        setPreviewSongId(null)
      }
    },
    [previewSongId, stopPreview, synth],
  )

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase()
    const pool = activeTab === 'replays' ? replaySongs : songs
    const list = pool.filter((s) => {
      if (activeTab === 'builtin' && s.source !== 'builtin') return false
      if (activeTab === 'local' && s.source !== 'local') return false
      if (activeTab === 'practiced') {
        const m = masteryMap[s.id]
        if (!m || computeSongMasterySummary(m, 0, 'both').percent <= 0) return false
      }
      if (q && !s.title.toLowerCase().includes(q)) return false
      return true
    })
    if (sortMode === 'shortest') {
      return [...list].sort((a, b) => a.duration - b.duration)
    }
    if (sortMode === 'longest') {
      return [...list].sort((a, b) => b.duration - a.duration)
    }
    if (activeTab === 'replays') {
      return [...list].sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0))
    }
    return list
  }, [songs, replaySongs, activeTab, masteryMap, search, sortMode])

  const stageSongMeta = useMemo(
    () =>
      stageSongId
        ? (songs.find((s) => s.id === stageSongId) ??
            replaySongs.find((s) => s.id === stageSongId))
        : undefined,
    [songs, replaySongs, stageSongId],
  )

  useEventListener<KeyboardEvent>('keydown', (event) => {
    if (event.key === 'Escape') {
      setUploadForm(false)
      setStageSongId(null)
      setEditingReplayId(null)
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

      <div className="lm-studio-bg flex min-h-screen w-full flex-col text-sr-ink">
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

        <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          {/* Header Row */}
          <div className="lm-fade-up flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h1 className="text-3xl font-semibold tracking-[-0.03em] text-sr-ink">Library</h1>
              <span className="font-mono text-xs text-sr-ink-2">
                {filteredSongs.length} {filteredSongs.length === 1 ? 'piece' : 'pieces'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {filteredSongs.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const pick = filteredSongs[Math.floor(Math.random() * filteredSongs.length)]
                    if (pick) setStageSongId(pick.id)
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 px-3.5 py-2 text-xs font-medium text-sr-ink transition hover:border-sr-line-2 hover:bg-sr-surface-3 active:scale-95"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Surprise me</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-4 py-2 text-xs font-semibold text-sr-surface shadow-sm transition hover:opacity-90 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import files</span>
              </button>
              <button
                type="button"
                onClick={() => setUploadForm(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2/85 px-4 py-2 text-xs font-medium text-sr-ink backdrop-blur-md transition hover:border-sr-line-2 hover:bg-sr-surface-3"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Folders</span>
              </button>
            </div>
          </div>

          {/* Filter Chips + Pill Search + View Switcher */}
          <div className="lm-fade-up flex flex-wrap items-center justify-between gap-3" style={{ animationDelay: '50ms' }}>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'builtin', label: 'Built-in' },
                  { id: 'local', label: 'Imported' },
                  { id: 'practiced', label: 'Practiced' },
                  { id: 'replays', label: 'Replays', count: recordings.length },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActiveTab(chip.id)}
                  className={clsx(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 active:scale-95',
                    activeTab === chip.id
                      ? 'bg-sr-ink text-sr-surface shadow-xs'
                      : 'border border-sr-line bg-sr-surface-2/80 text-sr-ink-2 hover:border-sr-line-2 hover:bg-sr-surface-3/70 hover:text-sr-ink',
                  )}
                >
                  <span>{chip.label}</span>
                  {'count' in chip && chip.count > 0 && (
                    <span
                      className={clsx(
                        'rounded-full px-1.5 py-0.2 font-mono text-[10px]',
                        activeTab === chip.id
                          ? 'bg-sr-surface/15 text-sr-surface'
                          : 'bg-sr-surface text-sr-ink-2',
                      )}
                    >
                      {chip.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sortMode}
                aria-label="Sort pieces"
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="rounded-full border border-sr-line bg-sr-surface-2 px-3 py-1.5 text-xs font-medium text-sr-ink-2 outline-none transition hover:border-sr-line-2 hover:text-sr-ink"
              >
                <option value="title">A-Z</option>
                <option value="shortest">Shortest</option>
                <option value="longest">Longest</option>
              </select>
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
                  placeholder="Search pieces…"
                  className="w-44 rounded-full border border-sr-line bg-sr-surface-2/85 py-1.5 pr-3 pl-8 text-xs text-sr-ink backdrop-blur-md placeholder:text-sr-ink-2 focus:border-sr-accent focus:outline-none sm:w-56"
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
                onDeleteSong={(id) => void handleDeleteSong(id)}
              />
            </div>
          ) : filteredSongs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-sr-line-2 bg-sr-surface-2/40 py-16 text-center">
              <p className="text-sm font-medium text-sr-ink">
                {activeTab === 'replays' ? 'No saved replays yet' : 'No matching pieces'}
              </p>
              <p className="mt-1 text-xs text-sr-ink-2">
                {activeTab === 'replays'
                  ? 'Record in Free Play and click Save Replay to keep your takes here.'
                  : 'Try another filter or import your own MIDI, MusicXML, ABC, or LilyPond file.'}
              </p>
              {activeTab === 'replays' ? (
                <Link
                  to="/freeplay"
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-sr-ink px-4 py-2 text-xs font-semibold text-sr-surface shadow-sm transition hover:opacity-90"
                >
                  <span>Open Free Play</span>
                </Link>
              ) : (
                search.trim().length > 0 && (
                  <a
                    href={`https://musescore.com/sheetmusic?text=${encodeURIComponent(search.trim())}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-sr-ink px-4 py-2 text-xs font-semibold text-sr-surface shadow-sm transition hover:opacity-90"
                  >
                    <span>Find &ldquo;{search.trim()}&rdquo; on MuseScore</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSongs.map((song, idx) => {
                const mastery = masteryMap[song.id]
                const summary = computeSongMasterySummary(mastery, 0, 'both')
                const [pieceTitle, composer] = song.title.split(' - ')
                const hash = hashTitle(song.id || song.title)
                const accent = CARD_ACCENTS[hash % CARD_ACCENTS.length]
                const isPreviewing = previewSongId === song.id
                const replayInfo = replayMetaMap.get(song.id)
                const isReplay = song.source === 'recording'
                const isRenaming = isReplay && editingReplayId === song.id
                const canDelete = isUploadedSongId(song.id) || isReplay

                const subtitle = replayInfo
                  ? `${formatInstrumentName(replayInfo.instrument)} · ${replayInfo.noteCount} notes`
                  : (composer ?? (song.source === 'local' ? song.file : 'Classical repertoire'))

                return (
                  <div
                    key={song.id}
                    onClick={() => {
                      if (!isRenaming) setStageSongId(song.id)
                    }}
                    onPointerMove={updateCardSpotlight}
                    style={{
                      animationDelay: `${Math.min(idx * 25, 250)}ms`,
                      borderColor: isPreviewing ? accent.border : undefined,
                    }}
                    className={clsx(
                      'lm-fade-up lm-card lm-spotlight-card group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border p-5 text-left backdrop-blur-xl transition-all duration-300',
                      isPreviewing
                        ? 'bg-sr-surface-3/85'
                        : 'border-sr-line bg-sr-surface-2/90 hover:border-sr-line-2',
                    )}
                  >
                    {/* Subtle reactive aura on hover or active preview */}
                    <div
                      aria-hidden="true"
                      className={clsx(
                        'pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full blur-2xl transition-opacity duration-500',
                        isPreviewing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                      )}
                      style={{ background: accent.glow }}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                      style={{
                        background: `linear-gradient(90deg, transparent, ${accent.hex}66, transparent)`,
                      }}
                    />

                    <div className="relative z-10">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface px-2.5 py-0.5 font-mono text-[10px] font-medium text-sr-ink-2 transition-colors group-hover:border-sr-line-2 group-hover:text-sr-ink"
                        >
                          <span
                            className={clsx(
                              'h-1.5 w-1.5 rounded-full transition-all duration-300',
                              isPreviewing ? 'scale-125 animate-pulse' : 'opacity-70 group-hover:opacity-100',
                            )}
                            style={{ backgroundColor: accent.hex }}
                          />
                          {formatTime(song.duration)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-medium text-sr-ink-3">
                            {isReplay ? 'Replay' : song.source === 'local' ? 'Imported' : 'Built-in'}
                            {summary.percent > 0 && (
                              <span className="ml-1.5 font-mono text-emerald-500/85">
                                {summary.percent}%
                              </span>
                            )}
                          </span>

                          <button
                            type="button"
                            aria-label={isPreviewing ? 'Stop preview' : `Preview ${pieceTitle}`}
                            title={isPreviewing ? 'Stop preview' : 'Listen to preview'}
                            onClick={(e) => void toggleSongPreview(song, e)}
                            className={clsx(
                              'flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition active:scale-90',
                              isPreviewing
                                ? 'border-sr-ink bg-sr-ink text-sr-surface'
                                : 'border-sr-line bg-sr-surface text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
                            )}
                          >
                            {isPreviewing ? (
                              <Square className="h-2.5 w-2.5 fill-current" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                          </button>

                          {isReplay && !isRenaming && (
                            <button
                              type="button"
                              aria-label={`Rename ${pieceTitle}`}
                              title="Rename replay"
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingReplayId(song.id)
                                setDraftReplayTitle(song.title)
                              }}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-sr-ink-3 transition hover:border-sr-line-2 hover:text-sr-ink"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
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

                          {canDelete && (
                            <button
                              type="button"
                              aria-label={`Delete ${pieceTitle}`}
                              title={isReplay ? 'Delete replay' : 'Delete imported song'}
                              onClick={(e) => {
                                e.stopPropagation()
                                void handleDeleteSong(song.id)
                              }}
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-sr-ink-3 transition hover:border-red-500/40 hover:text-red-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isRenaming ? (
                        <form
                          className="mt-3.5 flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                          onSubmit={(e) => {
                            e.preventDefault()
                            void handleCommitReplayRename(song.id)
                          }}
                        >
                          <input
                            type="text"
                            value={draftReplayTitle}
                            onChange={(e) => setDraftReplayTitle(e.target.value)}
                            autoFocus
                            aria-label="Replay name"
                            className="min-w-0 flex-1 rounded-xl border border-sr-line bg-sr-surface px-2.5 py-1 text-sm font-semibold text-sr-ink outline-none focus:border-sr-accent"
                          />
                          <button
                            type="submit"
                            aria-label="Save name"
                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-sr-ink text-sr-surface"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => {
                              setEditingReplayId(null)
                              setDraftReplayTitle('')
                            }}
                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-sr-ink-2"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <h2
                          className="mt-3.5 line-clamp-1 text-[17px] font-semibold tracking-[-0.015em] text-sr-ink transition-transform duration-300 group-hover:translate-x-0.5"
                          title={song.title}
                        >
                          {pieceTitle}
                        </h2>
                      )}
                      <p className="mt-0.5 line-clamp-1 text-xs text-sr-ink-2">{subtitle}</p>

                      <SongPhraseMotif
                        hash={hash}
                        accentHex={accent.hex}
                        isPreviewing={isPreviewing}
                        previewTick={previewTick}
                      />
                    </div>

                    <div className="relative z-10 mt-4 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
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
                          <span>Play</span>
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
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-sr-line bg-sr-surface px-3 py-1.5 text-[11px] font-medium text-sr-ink-2 transition hover:border-sr-line-2 hover:text-sr-ink active:scale-95"
                        >
                          <Target className="h-3 w-3" />
                          <span>Practice</span>
                        </button>
                      </div>
                      <span className="text-[10px] font-medium text-sr-ink-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                        Details
                      </span>
                    </div>

                    {/* Whisper-thin hairline progress indicator along bottom edge */}
                    {summary.percent > 0 && (
                      <div className="pointer-events-none absolute right-5 bottom-0 left-5 h-[1.5px] overflow-hidden rounded-full bg-sr-line/35">
                        <div
                          className="h-full rounded-full bg-emerald-400/75 transition-all duration-300"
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
              className="inline-flex items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 px-4 py-2 text-xs font-medium text-sr-ink-2 transition hover:border-sr-line-2 hover:text-sr-ink"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Where to get songs</span>
            </Link>
          </div>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
