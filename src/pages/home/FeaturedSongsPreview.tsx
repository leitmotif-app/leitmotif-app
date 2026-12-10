import { useSongManifest } from '@/features/data/library'
import { usePlayer } from '@/features/player'
import { SongPreview } from '@/features/SongPreview/SongPreview'
import { useEventListener, useOnUnmount, usePlayerState } from '@/hooks'
import useDelayedFlag from '@/hooks/useDelayedFlag'
import { Pause, Play } from '@/icons'
import type { SongSource, VisualizationMode } from '@/types'
import clsx from 'clsx'
import { ChevronDown, ExternalLink } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

const FEATURED_SONGS: { [id: string]: { source: SongSource; id: string; label: string } } = {
  ode: { source: 'builtin', id: 'ode-to-joy.mid', label: 'Ode to Joy' },
  canon: { source: 'builtin', id: 'canon-in-d.mid', label: 'Canon in D' },
  gymnopedie: { source: 'builtin', id: 'gymnopedie-no1.mid', label: 'Gymnopédie No. 1' },
}

const MODES: Array<{ id: VisualizationMode; label: string }> = [
  { id: 'score', label: 'Score' },
  { id: 'sheet', label: 'Sheet hero' },
  { id: 'falling-notes', label: 'Piano roll' },
]

export function FeaturedSongsPreview({
  marginTop = 0,
  className,
}: {
  marginTop?: number
  className?: string
}) {
  const playerState = usePlayerState()
  const previewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  const songs = useSongManifest()
  const orderedSongs = useMemo(() => {
    const local = songs.filter((s) => s.source === 'local')
    const builtin = songs.filter((s) => s.source !== 'local')
    return [...local, ...builtin]
  }, [songs])

  const [selectedSongId, setSelectedSongId] = useState<string>('ode-to-joy.mid')
  const [resumeTime, setResumeTime] = useState<number>(0)
  const [mode, setMode] = useState<VisualizationMode>('score')

  useEffect(() => {
    try {
      const raw = localStorage.getItem('leitmotif-last-session')
      if (!raw) return
      const parsed = JSON.parse(raw) as { id?: string; time?: number }
      if (parsed?.id) {
        setSelectedSongId(parsed.id)
        setResumeTime(typeof parsed.time === 'number' && parsed.time > 0 ? parsed.time : 0)
      }
    } catch {}
  }, [])
  const activeSong =
    orderedSongs.find((s) => s.id === selectedSongId) ?? orderedSongs[0] ?? null
  const songId = activeSong?.id ?? 'ode-to-joy.mid'
  const source: SongSource = activeSong?.source ?? 'builtin'
  const showPlaceholder = !playerState.canPlay
  const showSpinner = useDelayedFlag(showPlaceholder, 300)
  const player = usePlayer()

  useEventListener('keydown', (event: Event) => {
    const e = event as KeyboardEvent
    if (e.key === ' ') {
      e.preventDefault()
      player.toggle()
      return
    }
  })

  useOnUnmount(() => player.pause())

  return (
    <div
      className={clsx(
        'relative flex h-[400px] w-full flex-col overflow-hidden rounded-xl border border-sr-line bg-sr-surface shadow-2xl',
        className,
      )}
      style={{ marginTop }}
    >
      {/* Top Preview Controls */}
      <div className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-sr-line bg-sr-surface px-3.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label={playerState.playing ? 'Pause preview' : 'Play preview'}
            className={clsx(
              'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-sr-ink text-sr-surface transition hover:opacity-90 active:scale-95',
              !playerState.canPlay && 'cursor-progress opacity-60',
            )}
            onClick={() => player.toggle()}
          >
            {playerState.playing ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
          </button>
          <div className="flex rounded-md border border-sr-line bg-sr-surface-2 p-0.5 text-[11px] font-medium">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={clsx(
                  'cursor-pointer rounded-[4px] px-2 py-0.5 transition',
                  mode === m.id
                    ? 'bg-sr-surface text-sr-ink shadow-xs'
                    : 'text-sr-ink-2 hover:text-sr-ink',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <select
              aria-label="Preview song"
              value={songId}
              className="max-w-[170px] cursor-pointer appearance-none truncate rounded-md border border-sr-line-2 bg-sr-surface py-1 pr-7 pl-2.5 text-xs font-medium text-sr-ink transition outline-none hover:bg-sr-surface-2 focus:border-sr-accent"
              onChange={(e) => {
                setSelectedSongId(e.target.value)
                player.stop()
              }}
            >
              {orderedSongs.length > 0 ? (
                orderedSongs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.source === 'local' ? `★ ${s.title}` : s.title}
                  </option>
                ))
              ) : (
                <option value="ode-to-joy.mid">Ode to Joy</option>
              )}
            </select>
            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-sr-ink-2">
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </div>
          <Link
            to={`/play?id=${encodeURIComponent(songId)}&source=${encodeURIComponent(source)}${resumeTime > 0 ? `&t=${Math.floor(resumeTime)}` : ''}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Open in new tab"
            className="inline-flex items-center gap-1.5 rounded-md border border-sr-line-2 bg-sr-surface px-2.5 py-1 text-xs font-medium text-sr-ink transition hover:bg-sr-surface-2"
          >
            <span>
              {resumeTime > 0
                ? `Resume where you stopped? (${Math.floor(resumeTime / 60)}:${String(Math.floor(resumeTime % 60)).padStart(2, '0')})`
                : 'Open'}
            </span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Preview Canvas Area */}
      <div
        ref={previewRef}
        className={clsx(
          'relative min-h-0 flex-1',
          mode === 'score' ? 'bg-white' : mode === 'sheet' ? 'bg-white' : 'bg-[#0f1014]',
        )}
      >
        <SongPreview songId={songId} source={source} visualization={mode} />
        {showPlaceholder && (
          <div className="absolute inset-0 flex items-center justify-center bg-sr-surface-2/80">
            {showSpinner && (
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-sr-ink border-t-transparent" />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
