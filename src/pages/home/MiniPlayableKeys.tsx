import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import clsx from 'clsx'
import { useRef, useState } from 'react'

const D4_MIDI = 62
const SECRET_D5_MIDI = 74
// D4, D4, D5, A4, G#4, G4, F4, D4, F4, G4
const MEGALOVANIA_SEQUENCE = [62, 62, 74, 69, 68, 67, 65, 62, 65, 67]

let sansAudio: HTMLAudioElement | null = null

function playSansVoice(onFinish: () => void) {
  if (typeof window === 'undefined') {
    onFinish()
    return
  }
  if (!sansAudio) {
    sansAudio = new Audio('/effects/sans.mp3')
    sansAudio.volume = 0.65
  }
  sansAudio.onended = onFinish
  sansAudio.onerror = onFinish
  sansAudio.currentTime = 0
  void sansAudio.play().catch(onFinish)
}

function SansFlashOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-[2px] animate-in fade-in duration-100">
      <svg
        viewBox="0 0 24 24"
        className="h-24 w-24 drop-shadow-[0_0_16px_rgba(56,189,248,0.85)]"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Skull outline & cranium */}
        <path
          fill="#f8fafc"
          d="M7 2h10v1h2v2h1v6h-1v2h1v3h-1v2h-2v2H7v-2H5v-2H4v-3h1v-2H4V5h1V3h2V2z"
        />
        {/* Eye sockets */}
        <rect x="7" y="7" width="4" height="4" fill="#09090b" />
        <rect x="13" y="7" width="4" height="4" fill="#09090b" />
        {/* Glowing cyan Sans eye (viewer's right) */}
        <rect x="14" y="8" width="2" height="2" fill="#38bdf8" />
        <rect x="15" y="7" width="1" height="1" fill="#bae6fd" />
        {/* Nose */}
        <path fill="#09090b" d="M11 12h2v2h-2z" />
        {/* Grin */}
        <rect x="7" y="15" width="10" height="1" fill="#09090b" />
        <rect x="8" y="16" width="8" height="2" fill="#f8fafc" />
        <rect x="7" y="16" width="1" height="2" fill="#09090b" />
        <rect x="10" y="15" width="1" height="3" fill="#09090b" />
        <rect x="13" y="15" width="1" height="3" fill="#09090b" />
        <rect x="16" y="16" width="1" height="2" fill="#09090b" />
        <rect x="8" y="18" width="8" height="1" fill="#09090b" />
      </svg>
    </div>
  )
}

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

const SECRET_WHITE_KEY = { midi: SECRET_D5_MIDI, label: 'D' }

// Positioned between adjacent white keys (afterWhiteIndex = 0 means between C4 and D4)
const BASE_BLACK_KEYS = [
  { midi: 61, afterWhiteIndex: 0 },
  { midi: 63, afterWhiteIndex: 1 },
  { midi: 66, afterWhiteIndex: 3 },
  { midi: 68, afterWhiteIndex: 4 },
  { midi: 70, afterWhiteIndex: 5 },
]

const SECRET_BLACK_KEY = { midi: 73, afterWhiteIndex: 7 }

export function MiniPlayableKeys() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const [activeMidi, setActiveMidi] = useState<number | null>(null)
  const [secretD5Unlocked, setSecretD5Unlocked] = useState(false)
  const [showSans, setShowSans] = useState(false)
  const recentNotesRef = useRef<number[]>([])

  const press = (midi: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setActiveMidi(midi)
    synth.playNote(midi, 92)

    const history = [...recentNotesRef.current, midi].slice(-MEGALOVANIA_SEQUENCE.length)
    recentNotesRef.current = history

    if (
      history.length >= 2 &&
      history[history.length - 1] === D4_MIDI &&
      history[history.length - 2] === D4_MIDI
    ) {
      setSecretD5Unlocked(true)
    }

    if (
      history.length === MEGALOVANIA_SEQUENCE.length &&
      MEGALOVANIA_SEQUENCE.every((note, idx) => history[idx] === note)
    ) {
      recentNotesRef.current = []
      setShowSans(true)
      playSansVoice(() => {
        setShowSans(false)
        setSecretD5Unlocked(false)
      })
    }
  }

  const release = (midi: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setActiveMidi((prev) => (prev === midi ? null : prev))
    synth.stopNote(midi)
  }

  const whiteKeys = secretD5Unlocked ? [...WHITE_KEYS, SECRET_WHITE_KEY] : WHITE_KEYS
  const blackKeys = secretD5Unlocked ? [...BASE_BLACK_KEYS, SECRET_BLACK_KEY] : BASE_BLACK_KEYS
  const blackWidthPct = secretD5Unlocked ? 6.8 : 7.6

  return (
    <div
      className="relative mt-auto h-36 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0f] p-2.5 shadow-inner select-none"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="relative flex h-full w-full gap-1">
        {whiteKeys.map((k) => {
          const isPressed = activeMidi === k.midi
          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Play ${k.label}${k.midi >= 72 ? 5 : 4}`}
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

        {blackKeys.map((k) => {
          const isPressed = activeMidi === k.midi
          const leftPct = ((k.afterWhiteIndex + 1) * 100) / whiteKeys.length - blackWidthPct / 2
          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Play MIDI ${k.midi}`}
              style={{ left: `${leftPct}%`, width: `${blackWidthPct}%` }}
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

      {showSans && <SansFlashOverlay />}
    </div>
  )
}
