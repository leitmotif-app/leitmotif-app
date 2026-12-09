import clsx from 'clsx'
import { Shuffle } from 'lucide-react'
import { useState } from 'react'

type DeckItem = {
  id: string
  title: string
  composer: string
  keySig: string
  bpm: string
  accent: string
  bars: number[]
}

const DECK_ITEMS: DeckItem[] = [
  {
    id: 'ode-to-joy.mid',
    title: 'Ode to Joy',
    composer: 'Beethoven',
    keySig: 'G maj',
    bpm: '120 BPM',
    accent: '#818cf8',
    bars: [95, 100, 88, 92, 100, 76, 94, 100],
  },
  {
    id: 'canon-in-d.mid',
    title: 'Canon in D',
    composer: 'Pachelbel',
    keySig: 'D maj',
    bpm: '72 BPM',
    accent: '#38bdf8',
    bars: [100, 96, 91, 84, 70, 90, 95, 88],
  },
  {
    id: 'gymnopedie-no1.mid',
    title: 'Gymnopédie No. 1',
    composer: 'Erik Satie',
    keySig: 'D maj',
    bpm: '78 BPM',
    accent: '#34d399',
    bars: [92, 94, 100, 85, 91, 96, 82, 90],
  },
]

export function BentoCardDeck() {
  const [frontIdx, setFrontIdx] = useState(0)

  const shuffle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setFrontIdx((prev) => (prev + 1) % DECK_ITEMS.length)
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
              className="absolute inset-x-0 bottom-0 rounded-2xl border border-white/12 bg-[#1a1a20] p-3.5 text-left shadow-xl"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.accent }}
                />
                <span className="font-mono text-[10px] text-white/45">
                  {item.keySig} · {item.bpm}
                </span>
              </div>
              <div className="mt-2 truncate text-sm font-semibold text-white">{item.title}</div>
              <div className="text-[11px] text-white/50">{item.composer}</div>
              <div className="mt-3 flex items-end gap-1">
                {item.bars.map((val, bIdx) => (
                  <div
                    key={bIdx}
                    className={clsx('h-2 flex-1 rounded-full')}
                    style={{
                      backgroundColor: val >= 90 ? '#34d399' : 'rgba(255,255,255,0.14)',
                      opacity: val >= 90 ? 0.85 : 1,
                    }}
                  />
                ))}
              </div>
            </div>
          )
        })}
        <span className="pointer-events-none absolute -top-2 right-0 z-40 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white/60 backdrop-blur-sm">
          <Shuffle className="h-2.5 w-2.5" />
          shuffle
        </span>
      </button>
    </div>
  )
}
