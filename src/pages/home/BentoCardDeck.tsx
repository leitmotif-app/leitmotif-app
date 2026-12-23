import { fetchSong } from '@/features/data'
import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import type { SongMetadata, SongNote, SustainEvent } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { ArrowUpRight, Pause, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

const ACCENT_PALETTE = ['#38bdf8', '#30b0c7', '#34d399', '#0a84ff', '#f59e0b']

type PreviewSession = {
  notes: SongNote[]
  sustain: SustainEvent[]
  durationSec: number
  songTimeSec: number
  noteIdx: number
  sustainIdx: number
  lastTickAt: number
  activeNotes: Map<number, number>
}

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function shuffledIndices(count: number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i)
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function getPreviewBars(id: string): number[] {
  const h = hashString(id)
  return Array.from({ length: 8 }, (_, i) => 40 + ((h >>> (i * 3)) & 7) * 8)
}

function parseTitleAndArtist(meta: SongMetadata): { title: string; subtitle: string } {
  const match = meta.title.match(/\s[-–—]\s/)
  if (match && match.index !== undefined && match.index > 0) {
    const rawSub = meta.title.slice(match.index + match[0].length).trim()
    const cleanSub = /misc\s+unsigned|^unknown$/i.test(rawSub) ? 'Unknown artist' : rawSub
    return {
      title: meta.title.slice(0, match.index).trim(),
      subtitle: cleanSub,
    }
  }
  return {
    title: meta.title,
    subtitle: meta.source === 'recording' ? 'Saved replay' : 'Unknown artist',
  }
}

export function BentoCardDeck({ songs }: { songs: SongMetadata[] }) {
  const navigate = useNavigate()
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [playingSongId, setPlayingSongId] = useState<string | null>(null)
  const [loadingSongId, setLoadingSongId] = useState<string | null>(null)
  const [beatTick, setBeatTick] = useState(0)
  const intervalRef = useRef<number | null>(null)
  const sessionRef = useRef<PreviewSession | null>(null)

  useEffect(() => {
    if (songs.length === 0) {
      setOrder([])
      setCursor(0)
      return
    }
    setOrder((prev) => {
      if (prev.length === songs.length) return prev
      return shuffledIndices(songs.length)
    })
  }, [songs.length])

  const stopPreview = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    const s = sessionRef.current
    if (s) {
      synth.setSustain?.(false)
      for (const midiNote of s.activeNotes.keys()) {
        synth.stopNote(midiNote)
      }
      s.activeNotes.clear()
    }
    sessionRef.current = null
    setPlayingSongId(null)
    setLoadingSongId(null)
    setBeatTick(0)
  }, [synth])

  useEffect(() => stopPreview, [stopPreview])

  const handleShuffle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    stopPreview()
    if (songs.length <= 1) return
    if (cursor + 1 >= order.length) {
      setOrder(shuffledIndices(songs.length))
      setCursor(0)
    } else {
      setCursor((prev) => prev + 1)
    }
  }

  const handleOpenSong = (song: SongMetadata, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    stopPreview()
    navigate(`/play?id=${encodeURIComponent(song.id)}&source=${encodeURIComponent(song.source)}`)
  }

  const startPlayback = useCallback(
    async (meta: SongMetadata, e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (playingSongId === meta.id) {
        stopPreview()
        return
      }
      stopPreview()
      setLoadingSongId(meta.id)
      try {
        const song = await fetchSong(meta.id, meta.source)
        const sorted = [...song.notes].sort((a, b) => a.time - b.time)
        if (sorted.length === 0) {
          setLoadingSongId(null)
          return
        }
        const sustain = [...(song.sustainEvents ?? [])].sort((a, b) => a.time - b.time)
        const startTime = sorted[0].time
        const totalDur =
          song.duration || sorted[sorted.length - 1].time + sorted[sorted.length - 1].duration
        const durationSec = Math.max(totalDur, startTime + 12)
        const firstNoteIdx = sorted.findIndex((n) => n.time >= startTime - 1e-4)
        const firstSusIdx = sustain.findIndex((ev) => ev.time >= startTime - 1e-4)

        sessionRef.current = {
          notes: sorted,
          sustain,
          durationSec,
          songTimeSec: startTime,
          noteIdx: firstNoteIdx === -1 ? sorted.length : firstNoteIdx,
          sustainIdx: firstSusIdx === -1 ? sustain.length : firstSusIdx,
          lastTickAt: performance.now(),
          activeNotes: new Map(),
        }
        setLoadingSongId(null)
        setPlayingSongId(meta.id)

        intervalRef.current = window.setInterval(() => {
          const s = sessionRef.current
          if (!s) return
          const now = performance.now()
          const dt = Math.min(0.1, Math.max(0, (now - s.lastTickAt) / 1000))
          s.lastTickAt = now
          s.songTimeSec += dt

          if (s.songTimeSec >= s.durationSec) {
            stopPreview()
            return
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

          let played = false
          while (s.noteIdx < s.notes.length && s.notes[s.noteIdx].time <= s.songTimeSec) {
            const note = s.notes[s.noteIdx]
            const vel =
              typeof note.velocity === 'number'
                ? Math.max(20, Math.min(115, Math.round(note.velocity)))
                : 74
            const durSec = Math.min(2.4, Math.max(0.14, note.duration))
            synth.playNote(note.midiNote, vel)
            s.activeNotes.set(note.midiNote, note.time + durSec)
            s.noteIdx++
            played = true
          }
          if (played) {
            setBeatTick((t) => t + 1)
          }
        }, 20)
      } catch {
        setLoadingSongId(null)
        setPlayingSongId(null)
      }
    },
    [playingSongId, stopPreview, synth],
  )

  const visibleCards = useMemo(() => {
    if (songs.length === 0) return []
    const seq = order.length === songs.length ? order : songs.map((_, i) => i)
    const count = Math.min(3, seq.length)
    return Array.from({ length: count }, (_, offset) => ({
      song: songs[seq[(cursor + offset) % seq.length]],
      offset,
    }))
  }, [songs, order, cursor])

  if (visibleCards.length === 0) {
    return null
  }

  return (
    <div className="relative mt-auto w-full pt-8 select-none">
      <div className="relative min-h-[124px] w-full">
        {visibleCards.map(({ song, offset }) => {
          const accent = ACCENT_PALETTE[hashString(song.id) % ACCENT_PALETTE.length]
          const bars = getPreviewBars(song.id)
          const isPlaying = playingSongId === song.id
          const isLoading = loadingSongId === song.id
          const { title, subtitle } = parseTitleAndArtist(song)
          const transform =
            offset === 0
              ? 'translate3d(0, 0, 0) rotate(0deg) scale(1)'
              : offset === 1
                ? 'translate3d(14px, -16px, 0) rotate(5deg) scale(0.95)'
                : 'translate3d(-14px, -28px, 0) rotate(-5deg) scale(0.91)'
          const zIndex = offset === 0 ? 30 : offset === 1 ? 20 : 10
          const opacity = offset === 0 ? 1 : offset === 1 ? 0.94 : 0.82

          return (
            <div
              key={song.id}
              onClick={offset === 0 ? handleShuffle : undefined}
              role={offset === 0 ? 'button' : undefined}
              tabIndex={offset === 0 ? 0 : undefined}
              onKeyDown={
                offset === 0
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        handleShuffle(e as unknown as React.MouseEvent)
                      }
                    }
                  : undefined
              }
              title={offset === 0 ? 'Click to shuffle' : undefined}
              style={{
                transform,
                zIndex,
                opacity,
                transition: 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease',
              }}
              className={clsx(
                'bg-sr-surface flex w-full flex-col rounded-2xl border p-4 text-left',
                offset === 0
                  ? 'border-sr-line-2/80 hover:border-sr-line-2 relative cursor-pointer shadow-lg'
                  : 'border-sr-line-2/70 pointer-events-none absolute inset-x-0 bottom-0 shadow-md',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={clsx(
                      'h-2 w-2 rounded-full transition-transform',
                      offset === 0 && isPlaying && 'scale-125 animate-pulse',
                    )}
                    style={{ backgroundColor: accent }}
                  />
                  <span className="text-sr-ink-2 font-mono text-[11px] tabular-nums">
                    {song.duration > 0 ? formatTime(song.duration) : ''}
                  </span>
                </div>

                {offset === 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => void startPlayback(song, e)}
                      title={isPlaying ? 'Stop preview' : 'Listen to preview'}
                      aria-label={isPlaying ? `Stop ${title}` : `Listen to ${title}`}
                      className={clsx(
                        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition active:scale-90',
                        isPlaying
                          ? 'border-[#0a84ff]/40 bg-[#0a84ff] text-white'
                          : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink',
                      )}
                    >
                      {isLoading ? (
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : isPlaying ? (
                        <Pause className="h-3 w-3 fill-current stroke-0" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleOpenSong(song, e)}
                      aria-label={`Open ${title}`}
                      title={`Open ${title}`}
                      className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:border-sr-line-2 hover:text-sr-ink flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition active:scale-90"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-2.5 min-w-0">
                <div className="text-sr-ink truncate text-lg leading-snug font-semibold tracking-[-0.015em]">
                  {title}
                </div>
                <div className="text-sr-ink-2 mt-0.5 truncate text-xs">{subtitle}</div>
              </div>

              <div className="mt-4 flex h-3.5 items-center gap-1.5">
                {bars.map((val, bIdx) => (
                  <div
                    key={bIdx}
                    style={{
                      height: `${Math.max(4, Math.round((val / 100) * 10))}px`,
                    }}
                    className={clsx(
                      'flex-1 rounded-full transition-all duration-150',
                      offset === 0 &&
                        isPlaying &&
                        bIdx === (beatTick > 0 ? (beatTick - 1) % bars.length : 0)
                        ? 'scale-y-125 bg-[#0a84ff]'
                        : 'bg-sr-surface-3',
                    )}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
