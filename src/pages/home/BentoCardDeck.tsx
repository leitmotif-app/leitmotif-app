import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import clsx from 'clsx'
import { Shuffle, Volume2 } from 'lucide-react'
import { useRef, useState } from 'react'

type DeckItem = {
  id: string
  title: string
  composer: string
  keySig: string
  bpm: string
  accent: string
  bars: number[]
  snippet: number[]
}

const DECK_ITEMS: DeckItem[] = [
  {
    id: 'ode-to-joy.mid',
    title: 'Ode to Joy',
    composer: 'Beethoven',
    keySig: 'G maj',
    bpm: '120 BPM',
    accent: '#38bdf8',
    bars: [95, 100, 88, 92, 100, 76, 94, 100],
    snippet: [64, 64, 65, 67],
  },
  {
    id: 'canon-in-d.mid',
    title: 'Canon in D',
    composer: 'Pachelbel',
    keySig: 'D maj',
    bpm: '72 BPM',
    accent: '#30b0c7',
    bars: [100, 96, 91, 84, 70, 90, 95, 88],
    snippet: [66, 64, 62, 61],
  },
  {
    id: 'gymnopedie-no1.mid',
    title: 'Gymnopédie No. 1',
    composer: 'Erik Satie',
    keySig: 'D maj',
    bpm: '78 BPM',
    accent: '#34d399',
    bars: [92, 94, 100, 85, 91, 96, 82, 90],
    snippet: [66, 69, 67, 66],
  },
]

export function BentoCardDeck() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [frontIdx, setFrontIdx] = useState(0)
  const [playingStep, setPlayingStep] = useState<number | null>(null)
  const timersRef = useRef<number[]>([])

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }

  const shuffle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    clearTimers()
    setPlayingStep(null)
    setFrontIdx((prev) => (prev + 1) % DECK_ITEMS.length)
  }

  const playSnippet = (item: DeckItem, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    clearTimers()
    item.snippet.forEach((midi, i) => {
      const t = window.setTimeout(() => {
        setPlayingStep(i)
        synth.playNote(midi, 82)
        const stopT = window.setTimeout(() => synth.stopNote(midi), 320)
        timersRef.current.push(stopT)
      }, i * 320)
      timersRef.current.push(t)
    })
    const endT = window.setTimeout(() => setPlayingStep(null), item.snippet.length * 320 + 180)
    timersRef.current.push(endT)
  }

  return (
    <div className="relative mt-auto flex h-44 w-full items-end justify-center pt-4 select-none">
      <button
        type="button"
        onClick={shuffle}
        aria-label="Shuffle library preview cards"
        title="Click to shuffle cards"
        className="relative h-36 w-full max-w-[236px] cursor-pointer outline-none"
      >
        {DECK_ITEMS.map((item, idx) => {
          const offset = (idx - frontIdx + DECK_ITEMS.length) % DECK_ITEMS.length
          // offset 0 = front, 1 = middle-right tilted, 2 = back-left tilted
          const transform =
            offset === 0
              ? 'translate3d(0, 0, 0) rotate(0deg) scale(1)'
              : offset === 1
                ? 'translate3d(16px, -10px, 0) rotate(6deg) scale(0.94)'
                : 'translate3d(-16px, -16px, 0) rotate(-6deg) scale(0.88)'
          const zIndex = offset === 0 ? 30 : offset === 1 ? 20 : 10
          const opacity = offset === 0 ? 1 : offset === 1 ? 0.82 : 0.58

          return (
            <div
              key={item.id}
              style={{
                transform,
                zIndex,
                opacity,
                transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease',
              }}
              className="absolute inset-x-0 bottom-0 rounded-2xl border border-sr-line bg-sr-surface p-3.5 text-left shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.accent }}
                />
                <span className="font-mono text-[10px] text-sr-ink-2">
                  {item.keySig} · {item.bpm}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-sr-ink">{item.title}</div>
                  <div className="text-[11px] text-sr-ink-2">{item.composer}</div>
                </div>
                {offset === 0 && (
                  <span
                    role="button"
                    tabIndex={0}
                    title="Listen to preview"
                    aria-label={`Listen to ${item.title}`}
                    onClick={(e) => playSnippet(item, e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') playSnippet(item, e as unknown as React.MouseEvent)
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-sr-line bg-sr-surface-2 text-sr-ink-2 transition hover:border-sr-line-2 hover:text-sr-ink"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-end gap-1">
                {item.bars.map((val, bIdx) => (
                  <div
                    key={bIdx}
                    className={clsx(
                      'h-2 flex-1 rounded-full transition-all duration-150',
                      offset === 0 && playingStep !== null && bIdx % 4 === playingStep
                        ? 'scale-y-125 bg-[#0a84ff]'
                        : val >= 90
                          ? 'bg-emerald-500/85'
                          : 'bg-sr-surface-3',
                    )}
                  />
                ))}
              </div>
            </div>
          )
        })}
        <span className="pointer-events-none absolute -top-2 right-0 z-40 inline-flex items-center gap-1 rounded-full border border-sr-line bg-sr-surface/90 px-2 py-0.5 text-[10px] font-medium text-sr-ink-2 shadow-sm backdrop-blur-sm">
          <Shuffle className="h-2.5 w-2.5" />
          shuffle
        </span>
      </button>
    </div>
  )
}
