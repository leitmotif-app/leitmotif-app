import { AppBar, MarketingFooter, Modal, Slider } from '@/components'
import { ImportChooserModal } from '@/components/ImportChooserModal'
import { fetchSong } from '@/features/data'
import { useSongManifest } from '@/features/data/library'
import { findMatchingLocalSong, sharePlaylist, shareSong } from '@/features/data/share'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import {
  computeSongMasterySummary,
  createPlaylist,
  deletePlaylist,
  deleteRecording,
  deleteUploadedSong,
  importMusicFiles,
  isUploadedSongId,
  loadAllSongMastery,
  loadPlaylists,
  loadRecordings,
  masteryMapAtom,
  playlistsAtom,
  recordingsAtom,
  removeSongFromAllPlaylists,
  removeSongMastery,
  renamePlaylist,
  renameRecording,
  renameUploadedSong,
  StoredRecording,
  toggleSongInPlaylist,
  usePersistedState,
} from '@/features/persist'
import { isInitializedAtom } from '@/features/persist/persistence'
import { getSynthStub } from '@/features/synth'
import { estimateSongDifficulty } from '@/features/theory/difficulty'
import { useEventListener, useLazyStableRef } from '@/hooks'
import { FolderOpen } from '@/icons'
import { Song, SongMetadata, SongNote, SustainEvent } from '@/types'
import { formatInstrumentName, formatTime } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import {
  Check,
  ClipboardPaste,
  ExternalLink,
  FileText,
  HelpCircle,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  Target,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Table } from './components'
import ManageFoldersForm from './components/AddFolderForm'
import ScanSheetModal from './components/ScanSheetModal'
import SongDetailsPane from './components/SongDetailsPane'
import { TableSkeleton } from './components/Table/Table'

type FilterTab = 'all' | 'builtin' | 'local' | 'replays' | 'playlists'
type ViewMode = 'grid' | 'list'
type SortMode = 'recent' | 'title' | 'shortest' | 'longest'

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

const PREVIEW_DURATION_SEC = 12

/**
 * Extract the top-voice skyline (>= C4 when available) and count how many separate
 * sections (>= 6s apart) each 4-note melodic contour recurs across the piece.
 * Recurring motifs pinpoint main themes/hooks cleanly without hardcoding titles.
 */
function buildSkylineMotifs(sorted: SongNote[]) {
  const highCount = sorted.filter((n) => n.midiNote >= 60).length
  const minMelodyMidi = highCount >= 8 ? 60 : 52
  const skyline: Array<{ time: number; midi: number }> = []

  for (const n of sorted) {
    if (n.midiNote < minMelodyMidi) continue
    const prev = skyline[skyline.length - 1]
    if (prev && Math.abs(n.time - prev.time) < 0.09) {
      if (n.midiNote > prev.midi) prev.midi = n.midiNote
    } else {
      skyline.push({ time: n.time, midi: n.midiNote })
    }
  }

  const motifBuckets = new Map<string, number[]>()
  const motifKeysByIdx: Array<string | null> = new Array(skyline.length).fill(null)

  for (let i = 0; i + 4 <= skyline.length; i++) {
    const a = skyline[i].midi
    const b = skyline[i + 1].midi
    const c = skyline[i + 2].midi
    const d = skyline[i + 3].midi
    if (new Set([a, b, c, d]).size < 2) continue
    const d1 = b - a
    const d2 = c - b
    const d3 = d - c
    if (Math.abs(d1) > 14 || Math.abs(d2) > 14 || Math.abs(d3) > 14) continue

    const key = `${d1},${d2},${d3}`
    motifKeysByIdx[i] = key
    const times = motifBuckets.get(key) ?? []
    if (times.length === 0 || skyline[i].time - times[times.length - 1] >= 6.0) {
      times.push(skyline[i].time)
      motifBuckets.set(key, times)
    }
  }

  return { skyline, motifBuckets, motifKeysByIdx }
}

function selectHighlightPreview(song: Song): {
  notes: SongNote[]
  sustain: SustainEvent[]
  startTime: number
  durationSec: number
} {
  const sorted = [...song.notes].sort((a, b) => a.time - b.time)
  if (sorted.length === 0) {
    return { notes: [], sustain: [], startTime: 0, durationSec: 0 }
  }

  const totalDur =
    song.duration || sorted[sorted.length - 1].time + sorted[sorted.length - 1].duration
  let bestStart = sorted[0].time

  if (totalDur > PREVIEW_DURATION_SEC + 1.5) {
    const maxStart = Math.max(0, totalDur - PREVIEW_DURATION_SEC)
    const measureStarts = (song.measures ?? []).map((m) => m.time).filter((t) => t <= maxStart)
    const candidates =
      measureStarts.length > 0
        ? measureStarts
        : Array.from({ length: Math.max(1, Math.floor(maxStart / 2) + 1) }, (_, i) => i * 2)

    const { skyline, motifBuckets, motifKeysByIdx } = buildSkylineMotifs(sorted)
    let bestScore = -Infinity
    let leftIdx = 0

    for (const start of candidates) {
      while (leftIdx < sorted.length && sorted[leftIdx].time < start - 1e-4) {
        leftIdx++
      }
      const end = start + PREVIEW_DURATION_SEC
      let count = 0
      let trebleCount = 0
      const pitchClasses = new Set<number>()

      for (let i = leftIdx; i < sorted.length && sorted[i].time <= end; i++) {
        const n = sorted[i]
        count++
        if (n.midiNote >= 60) trebleCount++
        pitchClasses.add(((n.midiNote % 12) + 12) % 12)
      }

      if (count < 6) continue

      const seenInWindow = new Set<string>()
      let recurStrength = 0
      let skylineNotesInWindow = 0
      for (let i = 0; i < skyline.length; i++) {
        const t0 = skyline[i].time
        if (t0 < start || t0 > end - 0.8) continue
        skylineNotesInWindow++
        const key = motifKeysByIdx[i]
        if (!key || seenInWindow.has(key)) continue
        const occ = motifBuckets.get(key)?.length ?? 0
        if (occ >= 2) {
          seenInWindow.add(key)
          recurStrength += Math.min(5, occ - 1)
        }
      }

      const density = count / PREVIEW_DURATION_SEC
      const densityScore =
        density <= 6.5 ? density * 0.7 : Math.max(1.5, 6.5 * 0.7 - (density - 6.5) * 0.35)
      const trebleRatio = trebleCount / count
      const melodyPresence = Math.min(1, skylineNotesInWindow / 14) * 3.5
      const recurScore = Math.min(16, recurStrength * 0.65)
      const varietyScore = Math.min(1, pitchClasses.size / 7) * 2.0
      const earlyThemeBias = (1 - start / Math.max(1, totalDur)) * 4.2

      const score =
        recurScore +
        melodyPresence +
        trebleRatio * 4.0 +
        densityScore +
        varietyScore +
        earlyThemeBias

      if (score > bestScore) {
        bestScore = score
        bestStart = start
      }
    }

    // Preserve opening anacrusis / pickup notes when the best theme starts right at bar 2
    if (bestStart > 0 && bestStart <= 2.2 && sorted[0].time <= 1.2) {
      bestStart = sorted[0].time
    }
  }

  const effectiveStart = bestStart
  const sustain = [...(song.sustainEvents ?? [])].sort((a, b) => a.time - b.time)
  const durationSec = Math.max(
    totalDur,
    sorted[sorted.length - 1].time + Math.max(0.5, sorted[sorted.length - 1].duration),
  )

  return { notes: sorted, sustain, startTime: effectiveStart, durationSec }
}

function stripMusicExt(str: string): string {
  return str.replace(/\.(musicxml|mxl|xml|mid|midi|abc|ly)$/i, '').trim()
}

function parseSongTitleAndComposer(song: SongMetadata): {
  pieceTitle: string
  author: string | null
} {
  const cleanTitle = stripMusicExt(song.title)
  const titleMatch = cleanTitle.match(/\s[-–—]\s/)
  if (titleMatch && titleMatch.index !== undefined && titleMatch.index > 0) {
    const t = cleanTitle.slice(0, titleMatch.index).trim()
    const rawAuthor = stripMusicExt(cleanTitle.slice(titleMatch.index + titleMatch[0].length))
    const cleanAuthor = /misc\s+unsigned|^unknown$/i.test(rawAuthor) ? null : rawAuthor || null
    return { pieceTitle: t, author: cleanAuthor }
  }
  if (song.file) {
    const cleanFile = stripMusicExt(song.file)
    const fileMatch = cleanFile.match(/\s[-–—]\s/)
    if (fileMatch && fileMatch.index !== undefined && fileMatch.index > 0) {
      const rawAuthor = cleanFile.slice(fileMatch.index + fileMatch[0].length).trim()
      const cleanAuthor = /misc\s+unsigned|^unknown$/i.test(rawAuthor) ? null : rawAuthor || null
      return { pieceTitle: cleanTitle, author: cleanAuthor }
    }
  }
  return { pieceTitle: cleanTitle, author: null }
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
  previewNotes,
  previewTimeSec,
}: {
  hash: number
  accentHex: string
  isPreviewing: boolean
  previewTick: number
  previewNotes?: SongNote[]
  previewTimeSec?: number
}) {
  const staticNotes = useMemo(() => {
    return Array.from({ length: 8 }, (_, i) => {
      const lane = ((hash >>> ((i * 3) % 24)) + i * 2) % 6
      const width = 9 + ((hash >>> ((i * 5) % 20)) % 3) * 4
      return {
        x: 6 + i * 23,
        y: 5 + lane * 4,
        w: width,
      }
    })
  }, [hash])

  const noteBounds = useMemo(() => {
    if (!previewNotes || previewNotes.length === 0) return { lo: 45, hi: 84 }
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < previewNotes.length; i++) {
      const m = previewNotes[i].midiNote
      if (m < min) min = m
      if (m > max) max = m
    }
    const lo = Number.isFinite(min) ? Math.max(24, Math.min(min, 52)) : 45
    const hi = Number.isFinite(max) ? Math.min(104, Math.max(max, 76)) : 84
    return { lo, hi: Math.max(lo + 16, hi) }
  }, [previewNotes])

  const liveNotes = useMemo(() => {
    if (
      !isPreviewing ||
      !previewNotes ||
      previewNotes.length === 0 ||
      previewTimeSec === undefined
    ) {
      return null
    }
    const windowBack = 1.2
    const windowAhead = 2.0
    const totalWindow = windowBack + windowAhead
    const winStart = previewTimeSec - windowBack
    const winEnd = previewTimeSec + windowAhead
    const { lo, hi } = noteBounds
    const span = hi - lo

    const visible: Array<{ x: number; y: number; w: number; isLit: boolean }> = []
    for (let i = 0; i < previewNotes.length; i++) {
      const n = previewNotes[i]
      if (n.time > winEnd) break
      const dur = Math.max(0.12, Math.min(1.8, n.duration))
      if (n.time + dur < winStart) continue
      const xStart = ((n.time - winStart) / totalWindow) * 200
      const w = Math.max(5, Math.min(34, (dur / totalWindow) * 200))
      const normY = Math.max(0, Math.min(1, (n.midiNote - lo) / span))
      const y = 24.5 - normY * 21
      const isLit = previewTimeSec >= n.time - 0.03 && previewTimeSec <= n.time + dur
      visible.push({ x: xStart, y, w, isLit })
    }
    return visible
  }, [isPreviewing, previewNotes, previewTimeSec, noteBounds])

  const playheadX = (1.2 / 3.2) * 200

  return (
    <div
      className={clsx(
        'border-sr-line/60 bg-sr-surface/40 group-hover:border-sr-line-2 group-hover:bg-sr-surface/65 relative w-full overflow-hidden rounded-xl border px-2 py-1 transition-all duration-300',
        isPreviewing ? 'mt-1 h-11' : 'mt-4 h-8',
      )}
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
        {liveNotes ? (
          <>
            <line
              x1={playheadX}
              x2={playheadX}
              y1="2"
              y2="28"
              stroke={accentHex}
              strokeOpacity="0.28"
              strokeWidth="1"
            />
            {liveNotes.map((note, idx) => (
              <rect
                key={idx}
                x={note.x}
                y={note.y}
                width={note.w}
                height={2.8}
                rx={1.4}
                fill={note.isLit ? accentHex : 'currentColor'}
                className={note.isLit ? 'opacity-95' : 'opacity-22'}
                style={note.isLit ? { filter: `drop-shadow(0 0 3px ${accentHex})` } : undefined}
              />
            ))}
          </>
        ) : (
          staticNotes.map((note, idx) => (
            <rect
              key={idx}
              x={note.x}
              y={note.y}
              width={note.w}
              height={3.6}
              rx={1.8}
              fill="currentColor"
              className="opacity-28 transition-all duration-200 group-hover:opacity-60"
            />
          ))
        )}
      </svg>
    </div>
  )
}

export default function SelectSongPage() {
  const navigate = useNavigate()
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [previewVolume, setPreviewVolume] = usePersistedState<number>(
    'leitmotif:library-preview-volume',
    0.45,
  )
  const prevPreviewVolumeRef = useRef(0.45)
  const songs: SongMetadata[] = useSongManifest()
  const recordings = useAtomValue(recordingsAtom)
  const playlists = useAtomValue(playlistsAtom)
  const isInitialized = useAtomValue(isInitializedAtom)
  const masteryMap = useAtomValue(masteryMapAtom)
  const [isUploadFormOpen, setUploadForm] = useState(false)
  const [isScanModalOpen, setScanModalOpen] = useState(false)
  const [isPasteChooserOpen, setPasteChooserOpen] = useState(false)
  const [initialScanBlob, setInitialScanBlob] = useState<Blob | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const handledShareLinkRef = useRef(false)
  const [stageSongId, setStageSongId] = useState<string | null>(null)
  const [previewSongId, setPreviewSongId] = useState<string | null>(null)
  const [isPreviewPaused, setIsPreviewPaused] = useState(false)
  const [previewTick, setPreviewTick] = useState(0)
  const [previewTimeSec, setPreviewTimeSec] = useState(0)
  const [previewNotes, setPreviewNotes] = useState<SongNote[]>([])
  const previewIntervalRef = useRef<number | null>(null)
  const previewRafRef = useRef<number | null>(null)
  const previewSessionRef = useRef<{
    notes: SongNote[]
    sustain: SustainEvent[]
    durationSec: number
    songTimeSec: number
    noteIdx: number
    sustainIdx: number
    lastTickAt: number
    activeNotes: Map<number, number>
  } | null>(null)
  const [search, setSearch] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('recent')
  const [lastOpenedMap] = useState<Record<string, number>>(() => {
    if (typeof window === 'undefined') return {}
    try {
      const raw = localStorage.getItem('leitmotif:last-opened-v1')
      return raw ? (JSON.parse(raw) as Record<string, number>) : {}
    } catch {
      return {}
    }
  })
  const [editingSongId, setEditingSongId] = useState<string | null>(null)
  const [draftSongTitle, setDraftSongTitle] = useState('')
  const [draftArtist, setDraftArtist] = useState('')
  const [difficultyMap, setDifficultyMap] = useState<Record<string, number>>(() => {
    if (typeof window === 'undefined') return {}
    try {
      const raw = localStorage.getItem('leitmotif:difficulty-cache-v1')
      return raw ? (JSON.parse(raw) as Record<string, number>) : {}
    } catch {
      return {}
    }
  })
  const difficultyComputingRef = useRef<Set<string>>(new Set())
  const difficultyMapRef = useRef<Record<string, number>>(difficultyMap)
  const [cardMenuSongId, setCardMenuSongId] = useState<string | null>(null)
  const [newCardPlaylistName, setNewCardPlaylistName] = useState('')
  const [shareToast, setShareToast] = useState<{
    message: string
    hint?: string
    ok: boolean
  } | null>(null)
  const shareToastTimerRef = useRef<number | null>(null)
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null)
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [isRenamingPlaylist, setIsRenamingPlaylist] = useState(false)
  const [draftPlaylistName, setDraftPlaylistName] = useState('')
  const [activeTab, setActiveTab] = useState<FilterTab>(() => {
    if (typeof window === 'undefined') return 'all'
    try {
      const saved = sessionStorage.getItem('leitmotif-library-tab')
      if (
        saved === 'all' ||
        saved === 'builtin' ||
        saved === 'local' ||
        saved === 'replays' ||
        saved === 'playlists'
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
  const folderInputRef = useRef<HTMLInputElement>(null)
  const pasteFileInputRef = useRef<HTMLInputElement>(null)

  const clearPreviewAudio = useCallback(() => {
    if (previewIntervalRef.current !== null) {
      window.clearInterval(previewIntervalRef.current)
      previewIntervalRef.current = null
    }
    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current)
      previewRafRef.current = null
    }
    synth.setSustain?.(false)
    const session = previewSessionRef.current
    if (session) {
      for (const midiNote of session.activeNotes.keys()) {
        synth.stopNote(midiNote)
      }
      session.activeNotes.clear()
    }
  }, [synth])

  useEffect(() => {
    loadAllSongMastery()
    void loadRecordings()
    void loadPlaylists()
    return () => {
      clearPreviewAudio()
    }
  }, [clearPreviewAudio])

  useEffect(() => {
    if (playlists.length === 0) {
      setSelectedPlaylistId(null)
    } else if (!selectedPlaylistId || !playlists.some((p) => p.id === selectedPlaylistId)) {
      setSelectedPlaylistId(playlists[0].id)
    }
  }, [playlists, selectedPlaylistId])

  useEffect(() => {
    if (!cardMenuSongId) return
    const closeMenu = () => setCardMenuSongId(null)
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [cardMenuSongId])

  useEffect(() => {
    synth.setMasterVolume(previewVolume)
  }, [synth, previewVolume])

  const stopPreview = useCallback(() => {
    clearPreviewAudio()
    previewSessionRef.current = null
    setIsPreviewPaused(false)
    setPreviewSongId(null)
    setPreviewNotes([])
    setPreviewTimeSec(0)
  }, [clearPreviewAudio])

  const startPreviewLoop = useCallback(() => {
    const session = previewSessionRef.current
    if (!session) return
    clearPreviewAudio()
    session.lastTickAt = performance.now()
    setIsPreviewPaused(false)

    previewIntervalRef.current = window.setInterval(() => {
      const s = previewSessionRef.current
      if (!s) return
      const now = performance.now()
      const dt = Math.min(0.1, Math.max(0, (now - s.lastTickAt) / 1000))
      s.lastTickAt = now
      s.songTimeSec += dt

      // Wrap back cleanly to the beginning once the end of the piece finishes
      if (s.songTimeSec >= s.durationSec) {
        synth.setSustain?.(false)
        for (const midiNote of s.activeNotes.keys()) {
          synth.stopNote(midiNote)
        }
        s.activeNotes.clear()
        s.songTimeSec = 0
        s.noteIdx = 0
        s.sustainIdx = 0
      }

      for (const [midiNote, stopAtSec] of s.activeNotes.entries()) {
        if (s.songTimeSec >= stopAtSec) {
          s.activeNotes.delete(midiNote)
          synth.stopNote(midiNote)
        }
      }

      while (s.sustainIdx < s.sustain.length && s.sustain[s.sustainIdx].time <= s.songTimeSec) {
        synth.setSustain?.(s.sustain[s.sustainIdx].value)
        s.sustainIdx++
      }

      let playedAny = false
      while (s.noteIdx < s.notes.length && s.notes[s.noteIdx].time <= s.songTimeSec) {
        const note = s.notes[s.noteIdx]
        const vel =
          typeof note.velocity === 'number'
            ? Math.max(16, Math.min(127, Math.round(note.velocity)))
            : 78
        const durSec = Math.min(2.2, Math.max(0.14, note.duration))
        synth.playNote(note.midiNote, vel)
        s.activeNotes.set(note.midiNote, note.time + durSec)
        s.noteIdx++
        playedAny = true
      }
      if (playedAny) {
        setPreviewTick((t) => t + 1)
      }
    }, 20)

    const rafLoop = () => {
      const s = previewSessionRef.current
      if (!s) return
      const extra = Math.min(0.1, Math.max(0, (performance.now() - s.lastTickAt) / 1000))
      setPreviewTimeSec(Math.min(s.durationSec, s.songTimeSec + extra))
      previewRafRef.current = window.requestAnimationFrame(rafLoop)
    }
    previewRafRef.current = window.requestAnimationFrame(rafLoop)
  }, [clearPreviewAudio, synth])

  const pausePreview = useCallback(() => {
    clearPreviewAudio()
    setIsPreviewPaused(true)
  }, [clearPreviewAudio])

  const resumePreview = useCallback(() => {
    if (!previewSessionRef.current) return
    startPreviewLoop()
  }, [startPreviewLoop])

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

  // Lazily compute real 1..10 difficulty scores for all songs not yet cached
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      const toCompute = songs.filter(
        (s) =>
          s.source !== 'recording' &&
          difficultyMapRef.current[s.id] === undefined &&
          !difficultyComputingRef.current.has(s.id),
      )
      if (toCompute.length === 0) return

      for (const s of toCompute) {
        difficultyComputingRef.current.add(s.id)
      }

      const batchSize = 4
      for (let i = 0; i < toCompute.length; i += batchSize) {
        if (cancelled) {
          for (const s of toCompute) difficultyComputingRef.current.delete(s.id)
          return
        }
        const batch = toCompute.slice(i, i + batchSize)
        const results = await Promise.allSettled(
          batch.map(async (s) => {
            const parsed = await fetchSong(s.id, s.source)
            return { id: s.id, score: estimateSongDifficulty(parsed) }
          }),
        )
        if (cancelled) {
          for (const s of toCompute) difficultyComputingRef.current.delete(s.id)
          return
        }
        const updates: Record<string, number> = {}
        for (const res of results) {
          if (res.status === 'fulfilled') {
            updates[res.value.id] = res.value.score
          }
        }
        if (Object.keys(updates).length > 0) {
          setDifficultyMap((prev) => {
            const next = { ...prev, ...updates }
            difficultyMapRef.current = next
            try {
              localStorage.setItem('leitmotif:difficulty-cache-v1', JSON.stringify(next))
            } catch {}
            return next
          })
        }
      }
      for (const s of toCompute) {
        difficultyComputingRef.current.delete(s.id)
      }
    }
    void run()
    return () => {
      cancelled = true
      difficultyComputingRef.current.clear()
    }
  }, [songs])

  const showShareToast = useCallback((message: string, ok: boolean, hint?: string) => {
    if (shareToastTimerRef.current) {
      window.clearTimeout(shareToastTimerRef.current)
    }
    setShareToast({ message, ok, hint })
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null)
      shareToastTimerRef.current = null
    }, 3000)
  }, [])

  const handleSharePlaylist = useCallback(
    async (playlist: { name: string; songIds: string[] }) => {
      const lookup = new Map<string, SongMetadata>()
      for (const s of songs) lookup.set(s.id, s)
      for (const r of replaySongs) lookup.set(r.id, r)
      const resolved = playlist.songIds
        .map((id) => lookup.get(id))
        .filter((s): s is SongMetadata => Boolean(s))
        .map((s) => ({ id: s.id, source: s.source }))
      const result = await sharePlaylist({ name: playlist.name, songs: resolved })
      if (result === 'cancelled') return
      if (result === 'copied') {
        showShareToast('Playlist link copied', true)
      } else if (result === 'shared') {
        showShareToast('Playlist shared', true)
      } else {
        showShareToast('Could not share playlist', false)
      }
    },
    [replaySongs, showShareToast, songs],
  )

  const handleShareSong = useCallback(async (song: SongMetadata, displayTitle: string) => {
    const result = await shareSong({
      id: song.id,
      source: song.source,
      title: displayTitle,
    })
    if (result === 'cancelled') return
    const nextToast =
      result === 'copied'
        ? { message: 'Link copied', ok: true }
        : result === 'copied-match'
          ? { message: 'Link copied', hint: 'Opens their local copy if saved', ok: true }
          : result === 'shared'
            ? { message: 'Song shared', ok: true }
            : { message: 'Could not share song', ok: false }
    if (shareToastTimerRef.current) {
      window.clearTimeout(shareToastTimerRef.current)
    }
    setShareToast(nextToast)
    shareToastTimerRef.current = window.setTimeout(() => {
      setShareToast(null)
      shareToastTimerRef.current = null
    }, 3000)
  }, [])

  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current) {
        window.clearTimeout(shareToastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (handledShareLinkRef.current) return
    const playlistParam = searchParams.get('playlist')
    const itemsParam = searchParams.get('items')
    const songParam = searchParams.get('song')
    const sourceParam = searchParams.get('source')
    const idParam = searchParams.get('id')
    const hashParam = searchParams.get('hash')
    const titleParam = searchParams.get('title')

    if (!playlistParam && !songParam && sourceParam !== 'match' && sourceParam !== 'base64') return

    // Shared playlist link
    if (playlistParam) {
      if (!isInitialized || songs.length === 0) return
      handledShareLinkRef.current = true
      setSearchParams({}, { replace: true })
      const rawName = playlistParam.replace(/-/g, ' ').trim()
      const playlistName = rawName
        ? rawName.replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Shared Playlist'
      const tokens = itemsParam
        ? itemsParam
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : []

      void (async () => {
        const matchedIds: string[] = []
        for (const token of tokens) {
          if (token.startsWith('h:')) {
            const localMatch = await findMatchingLocalSong({ hash: token.slice(2) })
            if (localMatch) matchedIds.push(localMatch.id)
          } else {
            const target = token.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '')
            const builtin = songs.find(
              (s) =>
                s.id === token || s.id.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '') === target,
            )
            if (builtin) matchedIds.push(builtin.id)
          }
        }

        const uniqueIds = Array.from(new Set(matchedIds))
        const currentPlaylists = await loadPlaylists()
        const existingByContents = currentPlaylists.find(
          (pl) =>
            pl.name.toLowerCase() === playlistName.toLowerCase() &&
            pl.songIds.length === uniqueIds.length &&
            pl.songIds.every((id) => uniqueIds.includes(id)),
        )
        const existingEmptyByName =
          uniqueIds.length === 0
            ? currentPlaylists.find((pl) => pl.name.toLowerCase() === playlistName.toLowerCase())
            : undefined
        const existing = existingByContents ?? existingEmptyByName

        setActiveTab('playlists')
        if (existing) {
          setSelectedPlaylistId(existing.id)
          showShareToast('Playlist opened', true)
        } else {
          const created = await createPlaylist(playlistName, uniqueIds)
          setSelectedPlaylistId(created.id)
          const missingCount = tokens.length - uniqueIds.length
          showShareToast(
            'Playlist added',
            true,
            missingCount > 0 ? `${missingCount} local song(s) not on this device` : undefined,
          )
        }
      })()
      return
    }

    // Direct built-in or explicit song ID/slug link
    if (songParam) {
      const target = songParam.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '')
      const match =
        songs.find(
          (s) =>
            s.id === songParam || s.id.toLowerCase().replace(/\.[a-z0-9]{1,5}$/i, '') === target,
        ) ?? replaySongs.find((s) => s.id === songParam)
      if (!match) return
      handledShareLinkRef.current = true
      setStageSongId(match.id)
      setSearchParams({}, { replace: true })
      return
    }

    // Match or base64 link: prefer opening the user's matching local copy in the details modal
    if (!isInitialized) return
    handledShareLinkRef.current = true
    void findMatchingLocalSong({
      hash: hashParam,
      title: titleParam,
      base64Id: sourceParam === 'base64' ? idParam : null,
    }).then((matched) => {
      if (matched) {
        setStageSongId(matched.id)
        setSearchParams({}, { replace: true })
        return
      }
      if (sourceParam === 'base64' && idParam) {
        const nextParams = new URLSearchParams({ source: 'base64', id: idParam })
        if (titleParam) nextParams.set('title', titleParam)
        navigate(`/play?${nextParams.toString()}`, { replace: true })
        return
      }
      const label = titleParam ? `"${titleParam}"` : 'this song'
      if (shareToastTimerRef.current) {
        window.clearTimeout(shareToastTimerRef.current)
      }
      setShareToast({ message: `Could not find ${label} in your Library`, ok: false })
      shareToastTimerRef.current = window.setTimeout(() => {
        setShareToast(null)
        shareToastTimerRef.current = null
      }, 3500)
      setSearchParams({}, { replace: true })
    })
  }, [
    isInitialized,
    navigate,
    playlists,
    replaySongs,
    searchParams,
    setSearchParams,
    showShareToast,
    songs,
  ])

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
      await removeSongFromAllPlaylists(songId)
      await removeSongMastery(songId)
    },
    [previewSongId, replayMetaMap, stageSongId, stopPreview],
  )

  const handleCommitSongRename = useCallback(
    async (song: SongMetadata) => {
      const trimmedTitle = draftSongTitle.trim()
      if (!trimmedTitle) {
        setEditingSongId(null)
        setDraftSongTitle('')
        setDraftArtist('')
        return
      }
      if (song.source === 'recording') {
        await renameRecording(song.id, trimmedTitle)
      } else if (isUploadedSongId(song.id)) {
        const trimmedArtist = draftArtist.trim()
        const nextTitle = trimmedArtist ? `${trimmedTitle} - ${trimmedArtist}` : trimmedTitle
        await renameUploadedSong(song.id, nextTitle)
      }
      setEditingSongId(null)
      setDraftSongTitle('')
      setDraftArtist('')
    },
    [draftArtist, draftSongTitle],
  )

  const toggleSongPreview = useCallback(
    async (songMeta: SongMetadata, e: React.MouseEvent) => {
      e.stopPropagation()
      if (previewSongId === songMeta.id) {
        if (isPreviewPaused) {
          resumePreview()
        } else {
          pausePreview()
        }
        return
      }
      stopPreview()
      setPreviewSongId(songMeta.id)
      setIsPreviewPaused(false)
      setPreviewTick(0)
      try {
        const song = await fetchSong(songMeta.id, songMeta.source)
        const { notes, sustain, startTime, durationSec } = selectHighlightPreview(song)
        if (notes.length === 0) {
          setPreviewSongId(null)
          return
        }
        const firstNoteIdx = notes.findIndex((n) => n.time >= startTime - 1e-4)
        const firstSusIdx = sustain.findIndex((ev) => ev.time >= startTime - 1e-4)
        setPreviewNotes(notes)
        setPreviewTimeSec(startTime)
        previewSessionRef.current = {
          notes,
          sustain,
          durationSec,
          songTimeSec: startTime,
          noteIdx: firstNoteIdx === -1 ? notes.length : firstNoteIdx,
          sustainIdx: firstSusIdx === -1 ? sustain.length : firstSusIdx,
          lastTickAt: performance.now(),
          activeNotes: new Map(),
        }
        startPreviewLoop()
      } catch {
        setPreviewSongId(null)
      }
    },
    [isPreviewPaused, pausePreview, previewSongId, resumePreview, startPreviewLoop, stopPreview],
  )

  const activePlaylist = useMemo(
    () =>
      activeTab === 'playlists' && selectedPlaylistId
        ? playlists.find((p) => p.id === selectedPlaylistId)
        : undefined,
    [activeTab, playlists, selectedPlaylistId],
  )

  const allSongsById = useMemo(() => {
    const map = new Map<string, SongMetadata>()
    for (const s of songs) map.set(s.id, s)
    for (const r of replaySongs) map.set(r.id, r)
    return map
  }, [songs, replaySongs])

  const { populatedTabs, emptyTabs } = useMemo(() => {
    let builtinCount = 0
    let localCount = 0
    for (const s of songs) {
      if (s.source === 'builtin') builtinCount++
      else if (s.source === 'local') localCount++
    }
    const items: Array<{
      id: Exclude<FilterTab, 'all'>
      label: string
      count: number
      order: number
      showBadge: boolean
    }> = [
      { id: 'builtin', label: 'Built-in', count: builtinCount, order: 0, showBadge: false },
      { id: 'local', label: 'Imported', count: localCount, order: 1, showBadge: true },
      { id: 'replays', label: 'Replays', count: recordings.length, order: 2, showBadge: true },
      { id: 'playlists', label: 'Playlists', count: playlists.length, order: 3, showBadge: true },
    ]
    const populated = items
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count || a.order - b.order)
    const empty = items.filter((t) => t.count === 0).sort((a, b) => a.order - b.order)
    return { populatedTabs: populated, emptyTabs: empty }
  }, [songs, recordings.length, playlists.length])

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase()
    let list: SongMetadata[]
    if (activeTab === 'playlists') {
      list = activePlaylist
        ? activePlaylist.songIds
            .map((id) => allSongsById.get(id))
            .filter((s): s is SongMetadata => Boolean(s))
            .filter((s) => !q || s.title.toLowerCase().includes(q))
        : []
    } else {
      const pool = activeTab === 'replays' ? replaySongs : songs
      list = pool.filter((s) => {
        if (activeTab === 'builtin' && s.source !== 'builtin') return false
        if (activeTab === 'local' && s.source !== 'local') return false
        if (q && !s.title.toLowerCase().includes(q)) return false
        return true
      })
    }
    if (sortMode === 'recent') {
      return [...list].sort((a, b) => {
        const aTime = lastOpenedMap[a.id] ?? 0
        const bTime = lastOpenedMap[b.id] ?? 0
        if (bTime !== aTime) return bTime - aTime
        return a.title.localeCompare(b.title)
      })
    }
    if (sortMode === 'shortest') {
      return [...list].sort((a, b) => a.duration - b.duration)
    }
    if (sortMode === 'longest') {
      return [...list].sort((a, b) => b.duration - a.duration)
    }
    if (activeTab === 'replays') {
      return [...list].sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0))
    }
    return [...list].sort((a, b) => a.title.localeCompare(b.title))
  }, [
    songs,
    replaySongs,
    activeTab,
    activePlaylist,
    allSongsById,
    masteryMap,
    search,
    sortMode,
    lastOpenedMap,
  ])

  const stageSongMeta = useMemo(
    () =>
      stageSongId
        ? (songs.find((s) => s.id === stageSongId) ?? replaySongs.find((s) => s.id === stageSongId))
        : undefined,
    [songs, replaySongs, stageSongId],
  )

  const previewSongMeta = useMemo(
    () =>
      previewSongId
        ? (songs.find((s) => s.id === previewSongId) ??
          replaySongs.find((s) => s.id === previewSongId))
        : undefined,
    [songs, replaySongs, previewSongId],
  )

  useEventListener<KeyboardEvent>('keydown', (event) => {
    if (event.key === 'Escape') {
      setUploadForm(false)
      setScanModalOpen(false)
      setPasteChooserOpen(false)
      setInitialScanBlob(null)
      setStageSongId(null)
      setEditingSongId(null)
      setCardMenuSongId(null)
      setIsCreatingPlaylist(false)
      setIsRenamingPlaylist(false)
      stopPreview()
    }
  })

  return (
    <>
      <title>Library</title>

      <Modal
        show={isUploadFormOpen}
        onClose={() => setUploadForm(false)}
        className="border-sr-line bg-sr-surface text-sr-ink w-[min(100vw,500px)] rounded-2xl border shadow-2xl"
      >
        <ManageFoldersForm onClose={() => setUploadForm(false)} />
      </Modal>

      <ImportChooserModal
        show={isPasteChooserOpen}
        onClose={() => setPasteChooserOpen(false)}
        onPickFolder={() => folderInputRef.current?.click()}
        onPickFile={() => pasteFileInputRef.current?.click()}
        onPickScreenshot={() => {
          setInitialScanBlob(null)
          setScanModalOpen(true)
        }}
      />

      <Modal
        show={isScanModalOpen}
        onClose={() => {
          setScanModalOpen(false)
          setInitialScanBlob(null)
        }}
        className="text-sr-ink max-h-[90vh] w-[min(94vw,820px)] overflow-visible bg-transparent p-0 [&>button]:hidden"
        modalClassName="w-auto max-w-none bg-transparent border-none shadow-none p-0"
        overlayClassName="bg-black/65 backdrop-blur-sm"
      >
        <ScanSheetModal
          initialImageBlob={initialScanBlob}
          onClose={() => {
            setScanModalOpen(false)
            setInitialScanBlob(null)
          }}
          onImported={(songId, options) => {
            setScanModalOpen(false)
            setInitialScanBlob(null)
            if (options?.temporary) {
              navigate(`/play?id=${encodeURIComponent(songId)}&source=local&temp=1`)
            } else {
              setStageSongId(songId)
            }
          }}
        />
      </Modal>

      {/* Focused Dialed.gg-style Song Stage Modal */}
      <Modal
        show={Boolean(stageSongMeta)}
        onClose={() => setStageSongId(null)}
        className="border-sr-line bg-sr-surface text-sr-ink max-h-[88vh] w-[min(94vw,520px)] overflow-hidden rounded-[24px] border p-0 shadow-2xl [&>button]:hidden"
        modalClassName="bg-transparent border-none shadow-none"
        overlayClassName="bg-black/60 backdrop-blur-sm"
      >
        <div className="relative max-h-[88vh] overflow-y-auto">
          <button
            type="button"
            aria-label="Close preview"
            onClick={() => setStageSongId(null)}
            className="border-sr-line bg-sr-surface/90 text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition"
          >
            <X className="h-4 w-4" />
          </button>
          <SongDetailsPane songMeta={stageSongMeta} />
        </div>
      </Modal>

      <div className="lm-studio-bg text-sr-ink flex min-h-screen w-full flex-col">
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

        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              const files = Array.from(e.target.files)
              const musicFiles = files.filter((f) => !f.type.startsWith('image/'))
              if (musicFiles.length > 0) {
                const imported = await importMusicFiles(musicFiles)
                if (imported.length > 0) {
                  setStageSongId(imported[0].id)
                }
              } else {
                const firstImage = files.find((f) => f.type.startsWith('image/'))
                if (firstImage) {
                  setInitialScanBlob(firstImage)
                  setScanModalOpen(true)
                }
              }
              e.target.value = ''
            }
          }}
        />

        <input
          ref={pasteFileInputRef}
          type="file"
          accept={[...SUPPORTED_SONG_EXTENSIONS, '.png', '.jpg', '.jpeg', '.webp', 'image/*'].join(
            ',',
          )}
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (file) {
              if (file.type.startsWith('image/')) {
                setInitialScanBlob(file)
                setScanModalOpen(true)
              } else {
                const imported = await importMusicFiles([file])
                if (imported.length > 0) {
                  setStageSongId(imported[0].id)
                }
              }
              e.target.value = ''
            }
          }}
        />

        <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 px-6 pt-8 pb-16">
          {/* Header Row */}
          <div className="lm-fade-up flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h1 className="text-sr-ink text-3xl font-semibold tracking-[-0.03em]">Library</h1>
              <span className="text-sr-ink-2 font-mono text-xs">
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
                  className="border-sr-line bg-sr-surface-2 text-sr-ink hover:border-sr-line-2 hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition active:scale-95"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Surprise me</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPasteChooserOpen(true)}
                className="bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition hover:opacity-90 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>

          {/* Filter Chips + Pill Search + View Switcher */}
          <div
            className="lm-fade-up flex flex-wrap items-center justify-between gap-3"
            style={{ animationDelay: '50ms' }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={clsx(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 active:scale-95',
                  activeTab === 'all'
                    ? 'bg-sr-ink text-sr-surface shadow-xs'
                    : 'border-sr-line bg-sr-surface-2/80 text-sr-ink-2 hover:border-sr-line-2 hover:bg-sr-surface-3/70 hover:text-sr-ink border',
                )}
              >
                <span>All</span>
              </button>

              {populatedTabs.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActiveTab(chip.id)}
                  className={clsx(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 active:scale-95',
                    activeTab === chip.id
                      ? 'bg-sr-ink text-sr-surface shadow-xs'
                      : 'border-sr-line bg-sr-surface-2/80 text-sr-ink-2 hover:border-sr-line-2 hover:bg-sr-surface-3/70 hover:text-sr-ink border',
                  )}
                >
                  <span>{chip.label}</span>
                  {chip.showBadge && chip.count > 0 && (
                    <span
                      className={clsx(
                        'py-0.2 rounded-full px-1.5 font-mono text-[10px]',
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

              {emptyTabs.length > 0 && (
                <>
                  <span
                    className="bg-sr-line mx-0.5 hidden h-4 w-px sm:inline-block"
                    aria-hidden="true"
                  />
                  {emptyTabs.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setActiveTab(chip.id)}
                      className={clsx(
                        'inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 active:scale-95',
                        activeTab === chip.id
                          ? 'bg-sr-ink text-sr-surface shadow-xs'
                          : 'border-sr-line text-sr-ink-3 hover:border-sr-line-2 hover:text-sr-ink-2 border border-dashed bg-transparent opacity-70 hover:opacity-100',
                      )}
                    >
                      <span>{chip.label}</span>
                    </button>
                  ))}
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sortMode}
                aria-label="Sort pieces"
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink rounded-full border px-3 py-1.5 text-xs font-medium transition outline-none"
              >
                <option value="recent">Recent</option>
                <option value="title">A-Z</option>
                <option value="shortest">Shortest</option>
                <option value="longest">Longest</option>
              </select>
              <div className="relative">
                <Search className="text-sr-ink-2 pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2" />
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
                  className="border-sr-line bg-sr-surface-2/85 text-sr-ink placeholder:text-sr-ink-2 focus:border-sr-accent w-44 rounded-full border py-1.5 pr-3 pl-8 text-xs backdrop-blur-md focus:outline-none sm:w-56"
                />
              </div>
              <div className="border-sr-line bg-sr-surface-2 flex rounded-full border p-0.5">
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

          {/* Compact Playlist Selector Strip (shown only inside Playlists tab) */}
          {activeTab === 'playlists' && (
            <div className="lm-fade-up border-sr-line bg-sr-surface-2/75 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {playlists.map((pl) => {
                  const isSelected = activePlaylist?.id === pl.id
                  if (isSelected && isRenamingPlaylist) {
                    return (
                      <form
                        key={pl.id}
                        className="inline-flex items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault()
                          void renamePlaylist(pl.id, draftPlaylistName)
                          setIsRenamingPlaylist(false)
                        }}
                      >
                        <input
                          type="text"
                          value={draftPlaylistName}
                          onChange={(e) => setDraftPlaylistName(e.target.value)}
                          autoFocus
                          aria-label="Playlist name"
                          className="border-sr-line bg-sr-surface text-sr-ink focus:border-sr-accent w-32 rounded-full border px-3 py-1 text-xs font-medium outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save playlist name"
                          className="bg-sr-ink text-sr-surface flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel rename"
                          onClick={() => setIsRenamingPlaylist(false)}
                          className="border-sr-line bg-sr-surface text-sr-ink-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    )
                  }
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        setIsRenamingPlaylist(false)
                        setSelectedPlaylistId(pl.id)
                      }}
                      className={clsx(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                        isSelected
                          ? 'border-sr-ink bg-sr-ink text-sr-surface'
                          : 'border-sr-line bg-sr-surface text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
                      )}
                    >
                      <span>{pl.name}</span>
                      <span className="font-mono text-[10px] opacity-70">{pl.songIds.length}</span>
                    </button>
                  )
                })}

                {isCreatingPlaylist ? (
                  <form
                    className="inline-flex items-center gap-1"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const created = await createPlaylist(newPlaylistName)
                      setSelectedPlaylistId(created.id)
                      setNewPlaylistName('')
                      setIsCreatingPlaylist(false)
                    }}
                  >
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="Playlist name..."
                      autoFocus
                      className="border-sr-line bg-sr-surface text-sr-ink focus:border-sr-accent w-36 rounded-full border px-3 py-1 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Create playlist"
                      className="bg-sr-ink text-sr-surface flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel new playlist"
                      onClick={() => {
                        setIsCreatingPlaylist(false)
                        setNewPlaylistName('')
                      }}
                      className="border-sr-line bg-sr-surface text-sr-ink-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCreatingPlaylist(true)}
                    className="border-sr-line-2 text-sr-ink-2 hover:border-sr-ink hover:text-sr-ink inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs font-medium transition"
                  >
                    <Plus className="h-3 w-3" />
                    <span>New playlist</span>
                  </button>
                )}
              </div>

              {activePlaylist && !isRenamingPlaylist && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleSharePlaylist(activePlaylist)}
                    title="Share playlist"
                    className="border-sr-line bg-sr-surface text-sr-ink-2 hover:text-sr-ink inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition"
                  >
                    <Share2 className="h-3 w-3" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPlaylistName(activePlaylist.name)
                      setIsRenamingPlaylist(true)
                    }}
                    title="Rename playlist"
                    className="border-sr-line bg-sr-surface text-sr-ink-2 hover:text-sr-ink inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deletePlaylist(activePlaylist.id)}
                    title="Delete playlist"
                    className="border-sr-line bg-sr-surface text-sr-ink-2 inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition hover:border-red-500/40 hover:text-red-500"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          )}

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
            <div className="border-sr-line-2 bg-sr-surface-2/40 flex flex-col items-center justify-center rounded-[22px] border border-dashed py-16 text-center">
              <p className="text-sr-ink text-sm font-medium">
                {activeTab === 'replays'
                  ? 'No saved replays yet'
                  : activeTab === 'playlists'
                    ? activePlaylist
                      ? `${activePlaylist.name} is empty`
                      : 'No playlists yet'
                    : 'No matching pieces'}
              </p>
              <p className="text-sr-ink-2 mt-1 text-xs">
                {activeTab === 'replays'
                  ? 'Record in Free Play and click Save Replay to keep your takes here.'
                  : activeTab === 'playlists'
                    ? activePlaylist
                      ? 'Open the menu (•••) on any song to add it to this playlist.'
                      : 'Create a playlist to group your favorite songs and replays.'
                    : 'Try another filter or import your own MIDI, MusicXML, ABC, or LilyPond file.'}
              </p>
              {activeTab === 'replays' ? (
                <Link
                  to="/freeplay"
                  className="bg-sr-ink text-sr-surface mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition hover:opacity-90"
                >
                  <span>Open Free Play</span>
                </Link>
              ) : activeTab === 'playlists' && !activePlaylist ? (
                <button
                  type="button"
                  onClick={() => setIsCreatingPlaylist(true)}
                  className="bg-sr-ink text-sr-surface mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create playlist</span>
                </button>
              ) : (
                search.trim().length > 0 && (
                  <a
                    href={`https://musescore.com/sheetmusic?text=${encodeURIComponent(search.trim())}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-sr-ink text-sr-surface mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition hover:opacity-90"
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
                const { pieceTitle, author } = parseSongTitleAndComposer(song)
                const hash = hashTitle(song.id || song.title)
                const accent = CARD_ACCENTS[hash % CARD_ACCENTS.length]
                const isPreviewing = previewSongId === song.id && !isPreviewPaused
                const replayInfo = replayMetaMap.get(song.id)
                const isReplay = song.source === 'recording'
                const canModify = isUploadedSongId(song.id) || isReplay
                const isRenaming = canModify && editingSongId === song.id
                const isMenuOpen = cardMenuSongId === song.id

                const subtitle = replayInfo
                  ? `${formatInstrumentName(replayInfo.instrument)} · ${replayInfo.noteCount} notes`
                  : (author ?? 'Unknown artist')

                return (
                  <div
                    key={song.id}
                    onClick={() => {
                      if (!isRenaming && !isMenuOpen) setStageSongId(song.id)
                    }}
                    onPointerMove={updateCardSpotlight}
                    style={{
                      animationDelay: `${Math.min(idx * 25, 250)}ms`,
                      borderColor: isPreviewing ? accent.border : undefined,
                    }}
                    className={clsx(
                      'lm-fade-up lm-card lm-spotlight-card group relative flex cursor-pointer flex-col justify-between overflow-visible rounded-[22px] border p-5 text-left backdrop-blur-xl transition-all duration-300',
                      isMenuOpen && 'z-20',
                      isPreviewing
                        ? 'bg-sr-surface-3/85'
                        : 'border-sr-line bg-sr-surface-2/90 hover:border-sr-line-2',
                    )}
                  >
                    {/* Clipped decorative backdrop layer so ••• menu never gets clipped */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px]"
                    >
                      <div
                        className={clsx(
                          'absolute -top-16 -right-16 h-40 w-40 rounded-full blur-2xl transition-opacity duration-500',
                          isPreviewing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                        )}
                        style={{ background: accent.glow }}
                      />
                      <div
                        className="absolute inset-x-6 top-0 h-px opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                        style={{
                          background: `linear-gradient(90deg, transparent, ${accent.hex}66, transparent)`,
                        }}
                      />
                      {summary.percent > 0 && (
                        <div className="bg-sr-line/35 absolute right-5 bottom-0 left-5 h-[1.5px] overflow-hidden rounded-full">
                          <div
                            className="h-full rounded-full bg-emerald-400/75 transition-all duration-300"
                            style={{ width: `${summary.percent}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="relative z-10">
                      <div className="flex items-center justify-between gap-2">
                        <span className="border-sr-line bg-sr-surface text-sr-ink-2 group-hover:border-sr-line-2 group-hover:text-sr-ink inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition-colors">
                          <span
                            className={clsx(
                              'h-1.5 w-1.5 rounded-full transition-all duration-300',
                              isPreviewing
                                ? 'scale-125 animate-pulse'
                                : 'opacity-70 group-hover:opacity-100',
                            )}
                            style={{ backgroundColor: accent.hex }}
                          />
                          {formatTime(song.duration)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <span className="text-sr-ink-3 text-[10px] font-medium">
                            {isReplay
                              ? 'Replay'
                              : song.source === 'local'
                                ? 'Imported'
                                : 'Built-in'}
                            {summary.percent > 0 && (
                              <span className="ml-1.5 font-mono text-emerald-500/85">
                                {summary.percent}%
                              </span>
                            )}
                          </span>

                          <button
                            type="button"
                            aria-label={isPreviewing ? 'Pause preview' : `Preview ${pieceTitle}`}
                            title={isPreviewing ? 'Pause preview' : 'Listen to preview'}
                            onClick={(e) => void toggleSongPreview(song, e)}
                            className={clsx(
                              'flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition active:scale-90',
                              isPreviewing
                                ? 'border-sr-ink bg-sr-ink text-sr-surface'
                                : 'border-sr-line bg-sr-surface text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
                            )}
                          >
                            {isPreviewing ? (
                              <Pause className="h-3 w-3 fill-current stroke-0" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isRenaming ? (
                        <form
                          className="mt-3.5 space-y-1.5"
                          onClick={(e) => e.stopPropagation()}
                          onSubmit={(e) => {
                            e.preventDefault()
                            void handleCommitSongRename(song)
                          }}
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={draftSongTitle}
                              onChange={(e) => setDraftSongTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingSongId(null)
                                  setDraftSongTitle('')
                                  setDraftArtist('')
                                }
                              }}
                              autoFocus
                              placeholder="Song name"
                              aria-label="Song name"
                              className="border-sr-line bg-sr-surface text-sr-ink focus:border-sr-accent min-w-0 flex-1 rounded-xl border px-2.5 py-1 text-sm font-semibold outline-none"
                            />
                            <button
                              type="submit"
                              aria-label="Save changes"
                              className="bg-sr-ink text-sr-surface flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel edit"
                              onClick={() => {
                                setEditingSongId(null)
                                setDraftSongTitle('')
                                setDraftArtist('')
                              }}
                              className="border-sr-line bg-sr-surface text-sr-ink-2 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {isUploadedSongId(song.id) && (
                            <input
                              type="text"
                              value={draftArtist}
                              onChange={(e) => setDraftArtist(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingSongId(null)
                                  setDraftSongTitle('')
                                  setDraftArtist('')
                                }
                              }}
                              placeholder="Artist name"
                              aria-label="Artist name"
                              className="border-sr-line bg-sr-surface text-sr-ink focus:border-sr-accent w-full rounded-xl border px-2.5 py-1 text-xs outline-none"
                            />
                          )}
                        </form>
                      ) : (
                        <>
                          <h2
                            className="text-sr-ink mt-3.5 line-clamp-1 text-[17px] font-semibold tracking-[-0.015em] transition-transform duration-300 group-hover:translate-x-0.5"
                            title={song.title}
                          >
                            {pieceTitle}
                          </h2>
                          <p className="text-sr-ink-2 mt-0.5 line-clamp-1 text-xs">{subtitle}</p>
                        </>
                      )}

                      <SongPhraseMotif
                        hash={hash}
                        accentHex={accent.hex}
                        isPreviewing={isPreviewing}
                        previewTick={previewTick}
                        previewNotes={isPreviewing ? previewNotes : undefined}
                        previewTimeSec={isPreviewing ? previewTimeSec : undefined}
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
                          className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition hover:opacity-90 active:scale-95"
                        >
                          <Play className="h-3 w-3" />
                          <span>Play</span>
                          <span className="lm-pill-arrow" aria-hidden="true">
                            →
                          </span>
                        </button>
                      </div>

                      {/* Unified ••• menu keeps cards clean */}
                      <div
                        className="relative flex items-center gap-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {difficultyMap[song.id] !== undefined &&
                          (() => {
                            const score = difficultyMap[song.id]
                            const dotColor =
                              score <= 3
                                ? 'bg-emerald-500'
                                : score <= 6
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                            const textColor =
                              score <= 3
                                ? 'text-emerald-500/90'
                                : score <= 6
                                  ? 'text-amber-500/90'
                                  : 'text-rose-500/90'
                            return (
                              <span
                                title="Estimated difficulty"
                                className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums"
                              >
                                <span className={clsx('h-1.5 w-1.5 rounded-full', dotColor)} />
                                <span className={textColor}>{score}/10</span>
                              </span>
                            )
                          })()}
                        <button
                          type="button"
                          aria-label={`More actions for ${pieceTitle}`}
                          title="More actions"
                          onClick={() => {
                            setCardMenuSongId(isMenuOpen ? null : song.id)
                            setNewCardPlaylistName('')
                          }}
                          className={clsx(
                            'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition',
                            isMenuOpen
                              ? 'border-sr-ink bg-sr-ink text-sr-surface'
                              : 'border-sr-line bg-sr-surface text-sr-ink-3 hover:border-sr-line-2 hover:text-sr-ink',
                          )}
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>

                        {isMenuOpen && (
                          <div className="border-sr-line bg-sr-surface absolute right-0 bottom-9 z-30 w-52 rounded-2xl border p-1.5 text-xs shadow-2xl">
                            {canModify && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCardMenuSongId(null)
                                  setEditingSongId(song.id)
                                  setDraftSongTitle(
                                    isUploadedSongId(song.id) ? pieceTitle : song.title,
                                  )
                                  setDraftArtist(author ?? '')
                                }}
                                className="text-sr-ink hover:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition"
                              >
                                <Pencil className="text-sr-ink-2 h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setCardMenuSongId(null)
                                void handleShareSong(song, pieceTitle)
                              }}
                              className="text-sr-ink hover:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition"
                            >
                              <Share2 className="text-sr-ink-2 h-3.5 w-3.5" />
                              <span>Share</span>
                            </button>

                            <div className="border-sr-line/60 text-sr-ink-3 my-1 border-t px-2.5 pt-1.5 pb-0.5 text-[10px] font-semibold tracking-wider uppercase">
                              Playlists
                            </div>
                            {playlists.map((pl) => {
                              const inPlaylist = pl.songIds.includes(song.id)
                              return (
                                <button
                                  key={pl.id}
                                  type="button"
                                  onClick={() => void toggleSongInPlaylist(pl.id, song.id)}
                                  className="text-sr-ink hover:bg-sr-surface-2 flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition"
                                >
                                  <span className="truncate">{pl.name}</span>
                                  {inPlaylist && (
                                    <Check className="text-sr-accent h-3.5 w-3.5 shrink-0" />
                                  )}
                                </button>
                              )
                            })}
                            <form
                              className="mt-1 flex items-center gap-1 px-1"
                              onSubmit={async (e) => {
                                e.preventDefault()
                                if (!newCardPlaylistName.trim()) return
                                await createPlaylist(newCardPlaylistName, [song.id])
                                setNewCardPlaylistName('')
                              }}
                            >
                              <input
                                type="text"
                                value={newCardPlaylistName}
                                onChange={(e) => setNewCardPlaylistName(e.target.value)}
                                placeholder="+ New playlist..."
                                className="border-sr-line bg-sr-surface-2 text-sr-ink focus:border-sr-accent min-w-0 flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none"
                              />
                              <button
                                type="submit"
                                aria-label="Add to new playlist"
                                className="bg-sr-ink text-sr-surface flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </form>

                            {activePlaylist && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCardMenuSongId(null)
                                  void toggleSongInPlaylist(activePlaylist.id, song.id)
                                }}
                                className="border-sr-line/60 text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink mt-1 flex w-full cursor-pointer items-center gap-2 rounded-xl border-t px-2.5 py-1.5 pt-2 text-left transition"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Remove from playlist</span>
                              </button>
                            )}

                            {canModify && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCardMenuSongId(null)
                                  void handleDeleteSong(song.id)
                                }}
                                className="border-sr-line/60 mt-1 flex w-full cursor-pointer items-center gap-2 rounded-xl border-t px-2.5 py-1.5 pt-2 text-left text-red-500 transition hover:bg-red-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>{isReplay ? 'Delete replay' : 'Delete song'}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-auto flex justify-center pt-8">
            <Link
              to="/frequently-asked-questions"
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Where to get songs</span>
            </Link>
          </div>
        </main>

        {previewSongMeta && (
          <div className="border-sr-line bg-sr-surface-2/95 text-sr-ink animate-in fade-in slide-in-from-bottom-3 fixed bottom-5 left-1/2 z-30 flex w-[min(92vw,540px)] -translate-x-1/2 items-center justify-between gap-4 rounded-full border px-4 py-2.5 shadow-2xl backdrop-blur-xl duration-200">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={clsx(
                  'h-2 w-2 shrink-0 rounded-full',
                  isPreviewPaused ? 'bg-sr-ink-3' : 'animate-pulse bg-emerald-400',
                )}
              />
              <div className="min-w-0">
                <div className="text-sr-ink truncate text-xs font-semibold">
                  {previewSongMeta.title.split(' - ')[0]}
                </div>
                <div className="text-sr-ink-2 truncate text-[10px]">
                  {isPreviewPaused ? 'Paused' : 'Playing'}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label={previewVolume === 0 ? 'Unmute preview audio' : 'Mute preview audio'}
                onClick={() => {
                  if (previewVolume === 0) {
                    setPreviewVolume(
                      prevPreviewVolumeRef.current > 0 ? prevPreviewVolumeRef.current : 0.45,
                    )
                  } else {
                    prevPreviewVolumeRef.current = previewVolume
                    setPreviewVolume(0)
                  }
                }}
                className="text-sr-ink-2 hover:bg-sr-surface hover:text-sr-ink flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition"
              >
                {previewVolume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
              <div className="w-20 sm:w-24">
                <Slider
                  orientation="horizontal"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[previewVolume]}
                  onValueChange={(val) => setPreviewVolume(val[0])}
                  className="h-1.5 w-full"
                />
              </div>
              <span className="text-sr-ink-2 w-7 text-right font-mono text-[10px] font-medium tabular-nums">
                {Math.round(previewVolume * 100)}%
              </span>
              <button
                type="button"
                aria-label={isPreviewPaused ? 'Resume preview' : 'Pause preview'}
                title={isPreviewPaused ? 'Resume preview' : 'Pause preview'}
                onClick={() => (isPreviewPaused ? resumePreview() : pausePreview())}
                className="bg-sr-ink text-sr-surface flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition hover:opacity-90 active:scale-95"
              >
                {isPreviewPaused ? (
                  <Play className="ml-0.5 h-3 w-3 fill-current stroke-0" />
                ) : (
                  <Pause className="h-3 w-3 fill-current stroke-0" />
                )}
              </button>
              <button
                type="button"
                aria-label="Close preview player"
                title="Close"
                onClick={stopPreview}
                className="text-sr-ink-2 hover:bg-sr-surface hover:text-sr-ink flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {shareToast && (
          <div
            role="status"
            aria-live="polite"
            className={clsx(
              'fixed bottom-7 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full border py-2 pr-4 pl-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] ring-1 ring-white/5 backdrop-blur-2xl',
              shareToast.ok
                ? 'border-white/12 bg-[#1c1c1e]/92 text-white'
                : 'border-red-400/25 bg-[#2a1215]/92 text-red-100',
            )}
          >
            <span
              className={clsx(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                shareToast.ok ? 'bg-[#30d158]/20 text-[#30d158]' : 'bg-red-500/20 text-red-300',
              )}
            >
              {shareToast.ok ? (
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              ) : (
                <X className="h-3.5 w-3.5 stroke-[2.5]" />
              )}
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-[13px] font-medium tracking-[-0.01em]">
                {shareToast.message}
              </span>
              {shareToast.hint && (
                <span className="text-[11px] font-normal text-white/60">{shareToast.hint}</span>
              )}
            </div>
          </div>
        )}

        <MarketingFooter />
      </div>
    </>
  )
}
