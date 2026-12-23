import { fetchSong } from '@/features/data'
import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import type { SongMetadata, SongNote, SustainEvent } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { Pause, Shuffle, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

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
    const cleanSub = /misc\s+unsigned|unknown/i.test(rawSub)
      ? meta.source === 'local'
        ? 'Imported score'
        : 'Classical'
      : rawSub
    return {
      title: meta.title.slice(0, match.index).trim(),
      subtitle: cleanSub,
    }
  }
  const subtitle =
    meta.source === 'local'
      ? 'Imported score'
      : meta.source === 'recording'
        ? 'Saved replay'
        : 'Classical'
  return { title: meta.title, subtitle }
}

function getMetaTag(meta: SongMetadata): string {
  const parts: string[] = []
  if (meta.difficulty) parts.push(`Lv ${meta.difficulty}`)
  if (meta.duration > 0) parts.push(formatTime(meta.duration))
  return parts.join(' · ') || 'Ready to play'
}

export function BentoCardDeck({ songs }: { songs: SongMetadata[] }) {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [leavingSong, setLeavingSong] = useState<SongMetadata | null>(null)
  const leaveTimerRef = useRef<number | null>(null)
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

  useEffect(() => {
    return () => {
      stopPreview()
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current)
      }
    }
  }, [stopPreview])

  const visibleCards = useMemo(() => {
    if (songs.length === 0) return []
    const seq = order.length === songs.length ? order : songs.map((_, i) => i)
    const count = Math.min(3, seq.length)
    const items: Array<{ song: SongMetadata; offset: number }> = []
    for (let offset = 0; offset < count; offset++) {
      const idx = seq[(cursor + offset) % seq.length]
      items.push({ song: songs[idx], offset })
    }
    if (leavingSong && !items.some((it) => it.song.id === leavingSong.id)) {
      items.push({ song: leavingSong, offset: 3 })
    }
    return items
  }, [songs, order, cursor, leavingSong])

  const handleShuffle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    stopPreview()
    if (songs.length <= 1) return
    const currentFront = visibleCards.find((it) => it.offset === 0)?.song ?? null
    if (currentFront) {
      setLeavingSong(currentFront)
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current)
      }
      leaveTimerRef.current = window.setTimeout(() => {
        setLeavingSong(null)
        leaveTimerRef.current = null
      }, 480)
    }
    if (cursor + 1 >= order.length) {
      setOrder(shuffledIndices(songs.length))
      setCursor(0)
    } else {
      setCursor((prev) => prev + 1)
    }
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

  if (visibleCards.length === 0) {
    return null
  }

  return (
    <div className="relative -mx-1 mt-auto flex h-64 w-[calc(100%+0.5rem)] items-end justify-center pt-8 select-none">
      <div className="group/deck relative h-48 w-full">
        <button
          type="button"
          onClick={handleShuffle}
          aria-label="Shuffle library preview cards"
          className="border-sr-line bg-sr-surface text-sr-ink-2 hover:border-sr-line-2 hover:bg-sr-surface-3 hover:text-sr-ink absolute -top-9 right-0 z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold shadow-sm transition active:scale-95"
        >
          <Shuffle className="h-3 w-3" />
          <span>Shuffle</span>
        </button>
        <div
          role="button"
          tabIndex={0}
          onClick={handleShuffle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              handleShuffle(e as unknown as React.MouseEvent)
            }
          }}
          aria-label="Shuffle library preview cards"
          title="Click to shuffle cards"
          className="relative h-full w-full cursor-pointer outline-none"
        >
          {visibleCards.map(({ song, offset }) => {
            const transform =
              offset === 0
                ? 'translate3d(0, 0, 0) rotate(0deg) scale(1)'
                : offset === 1
                  ? 'translate3d(12px, -12px, 0) rotate(4deg) scale(0.95)'
                  : offset === 2
                    ? 'translate3d(-12px, -18px, 0) rotate(-4deg) scale(0.9)'
                    : 'translate3d(-24px, -22px, 0) rotate(-9deg) scale(0.84)'
            const zIndex = offset === 0 ? 30 : offset === 1 ? 20 : offset === 2 ? 10 : 5
            const opacity = offset === 0 ? 1 : offset === 1 ? 0.84 : offset === 2 ? 0.6 : 0
            const accent = ACCENT_PALETTE[hashString(song.id) % ACCENT_PALETTE.length]
            const bars = getPreviewBars(song.id)
            const isPlaying = playingSongId === song.id
            const isLoading = loadingSongId === song.id
            const { title, subtitle } = parseTitleAndArtist(song)

            return (
              <div
                key={song.id}
                style={{
                  transform,
                  zIndex,
                  opacity,
                  transition: 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.36s ease',
                }}
                className="border-sr-line bg-sr-surface absolute inset-x-0 bottom-0 flex min-h-[144px] flex-col rounded-2xl border p-5 text-left shadow-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                  <span className="text-sr-ink-2 font-mono text-[11px]">{getMetaTag(song)}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sr-ink truncate text-lg leading-snug font-semibold tracking-[-0.015em]">
                      {title}
                    </div>
                    <div className="text-sr-ink-2 mt-0.5 truncate text-xs">{subtitle}</div>
                  </div>
                  {offset === 0 && (
                    <span
                      role="button"
                      tabIndex={0}
                      title={isPlaying ? 'Stop preview' : 'Listen to preview'}
                      aria-label={isPlaying ? `Stop ${title}` : `Listen to ${title}`}
                      onClick={(e) => void startPlayback(song, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          void startPlayback(song, e as unknown as React.MouseEvent)
                        }
                      }}
                      className={clsx(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition active:scale-95',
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
                    </span>
                  )}
                </div>
                <div className="mt-auto flex h-4 items-center gap-1.5 pt-4">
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
    </div>
  )
}
