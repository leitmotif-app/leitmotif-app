import { usePlayer } from '@/features/player'
import { SongPreview } from '@/features/SongPreview/SongPreview'
import { useEventListener, useOnUnmount, usePlayerState } from '@/hooks'
import useDelayedFlag from '@/hooks/useDelayedFlag'
import { Pause, Play } from '@/icons'
import type { SongSource, VisualizationMode } from '@/types'
import clsx from 'clsx'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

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
  const [currentSong, setCurrentSong] = useState<keyof typeof FEATURED_SONGS>('ode')
  const [mode, setMode] = useState<VisualizationMode>('score')
  const { id: songId, source } = FEATURED_SONGS[currentSong]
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
        <div className="relative">
          <select
            aria-label="Preview song"
            value={currentSong}
            className="cursor-pointer appearance-none rounded-md border border-sr-line-2 bg-sr-surface py-1 pr-7 pl-2.5 text-xs font-medium text-sr-ink transition outline-none hover:bg-sr-surface-2 focus:border-sr-accent"
            onChange={(e) => {
              setCurrentSong(e.target.value as keyof typeof FEATURED_SONGS)
            }}
          >
            {Object.entries(FEATURED_SONGS).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-sr-ink-2">
            <ChevronDown className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      {/* Preview Canvas Area */}
      <div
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
