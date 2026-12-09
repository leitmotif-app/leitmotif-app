import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import clsx from 'clsx'
import { useState } from 'react'

const WHITE_KEYS = [
  { midi: 60, label: 'C' },
  { midi: 62, label: 'D' },
  { midi: 64, label: 'E' },
  { midi: 65, label: 'F' },
  { midi: 67, label: 'G' },
  { midi: 69, label: 'A' },
  { midi: 71, label: 'B' },
  { midi: 72, label: 'C' },
]

// Positioned as percentage offsets across the 8 white keys
const BLACK_KEYS = [
  { midi: 61, leftPct: 9.2 },
  { midi: 63, leftPct: 21.7 },
  { midi: 66, leftPct: 46.7 },
  { midi: 68, leftPct: 59.2 },
  { midi: 70, leftPct: 71.7 },
]

export function MiniPlayableKeys() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [activeMidi, setActiveMidi] = useState<number | null>(null)

  const press = (midi: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setActiveMidi(midi)
    synth.playNote(midi, 92)
  }

  const release = (midi: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setActiveMidi((prev) => (prev === midi ? null : prev))
    synth.stopNote(midi)
  }

  return (
    <div
      className="relative mt-auto h-36 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0f] p-2.5 shadow-inner select-none"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="relative flex h-full w-full gap-1">
        {WHITE_KEYS.map((k) => {
          const isPressed = activeMidi === k.midi
          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Play ${k.label}4`}
              onPointerDown={(e) => press(k.midi, e)}
              onPointerUp={(e) => release(k.midi, e)}
              onPointerLeave={(e) => isPressed && release(k.midi, e)}
              className={clsx(
                'relative flex flex-1 cursor-pointer flex-col items-center justify-end rounded-b-lg pb-2 text-[10px] font-semibold transition-all duration-100 outline-none',
                isPressed
                  ? 'translate-y-[2px] bg-[#38bdf8] text-black shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                  : 'bg-[#f4f4f6] text-black/45 hover:bg-white',
              )}
            >
              {k.label}
            </button>
          )
        })}

        {BLACK_KEYS.map((k) => {
          const isPressed = activeMidi === k.midi
          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Play MIDI ${k.midi}`}
              style={{ left: `${k.leftPct}%`, width: '7.6%' }}
              onPointerDown={(e) => press(k.midi, e)}
              onPointerUp={(e) => release(k.midi, e)}
              onPointerLeave={(e) => isPressed && release(k.midi, e)}
              className={clsx(
                'absolute top-0 z-10 h-[58%] cursor-pointer rounded-b-md border border-white/10 transition-all duration-100 outline-none',
                isPressed
                  ? 'translate-y-[2px] bg-[#818cf8] shadow-[0_0_14px_rgba(129,140,248,0.65)]'
                  : 'bg-[#17171c] hover:bg-[#23232b]',
              )}
            />
          )
        })}
      </div>
    </div>
  )
}
