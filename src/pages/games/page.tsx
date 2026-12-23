import { AppBar, MarketingFooter } from '@/components'
import { getSynthStub } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import {
  Calendar,
  Drum,
  Ear,
  Flame,
  Gauge,
  Layers,
  ListMusic,
  Music2,
  Timer,
  Volume2,
} from 'lucide-react'
import { PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { getDailyDateKey, getDailySeed, mulberry32, playPercussionHit } from './shared'

const DAILY_POOL = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77]
const SCALE_PREVIEWS = ['C Major', 'G Major', 'A Minor', 'F Major', 'D Minor', 'Eb Major']

function getDailyPreviewNotes(): number[] {
  const rng = mulberry32(getDailySeed())
  const out: number[] = []
  let idx = Math.floor(rng() * 5)
  for (let i = 0; i < 6; i++) {
    idx = Math.max(0, Math.min(DAILY_POOL.length - 1, idx + Math.floor(rng() * 5) - 2))
    out.push(DAILY_POOL[idx])
  }
  return out
}

function updateSpotlight(e: PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`)
}

export default function GamesHubPage() {
  const synth = useLazyStableRef(() => getSynthStub('acoustic_grand_piano'))
  const dateKey = useMemo(() => getDailyDateKey(), [])
  const previewNotes = useMemo(() => getDailyPreviewNotes(), [])
  const [streak, setStreak] = useState(0)
  const [tempoHover, setTempoHover] = useState(false)
  const [tempoDemoBpm, setTempoDemoBpm] = useState(72)
  const [echoLit, setEchoLit] = useState<number | null>(null)
  const [scaleIdx, setScaleIdx] = useState(0)
  const timersRef = useRef<number[]>([])

  useEffect(() => {
    try {
      const raw = localStorage.getItem('leitmotif-daily-challenge')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (typeof parsed?.streak === 'number') setStreak(parsed.streak)
      }
    } catch {}
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  useEffect(() => {
    if (!tempoHover) {
      setTempoDemoBpm(72)
      return
    }
    const id = window.setInterval(() => {
      setTempoDemoBpm((b) => (b >= 112 ? 72 : b + 4))
    }, 360)
    return () => window.clearInterval(id)
  }, [tempoHover])

  const listenDailyPreview = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
    previewNotes.forEach((midi, idx) => {
      const t = window.setTimeout(() => {
        synth.playNote(midi, 82)
        const stopT = window.setTimeout(() => synth.stopNote(midi), 260)
        timersRef.current.push(stopT)
      }, idx * 290)
      timersRef.current.push(t)
    })
  }

  return (
    <>
      <title>Games | Leitmotif</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen w-full flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col px-6 pt-10 pb-20">
          <header className="lm-fade-up flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-sr-ink text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                Practice Games
              </h1>
              <p className="text-sr-ink-2 mt-1.5 max-w-xl text-[15px] leading-relaxed">
                Interactive sight-reading, rhythm, and scale drills. Play with MIDI, microphone,
                Spacebar, or laptop keys.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-3.5 py-1.5 font-mono text-xs font-medium text-amber-600 dark:text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              {streak}d streak
            </span>
          </header>

          {/* Featured Daily Étude Showcase */}
          <section className="lm-fade-up mt-8">
            <div
              onPointerMove={updateSpotlight}
              className="lm-card lm-spotlight-card border-sr-line bg-sr-surface-2/85 relative flex flex-col justify-between gap-6 overflow-hidden rounded-[28px] border p-7 backdrop-blur-xl lg:flex-row lg:items-center"
            >
              <div className="flex flex-wrap items-center justify-between gap-6">
                <div className="max-w-lg">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-[#34c759] text-white shadow-sm">
                      <Calendar className="h-5 w-5" strokeWidth={2.1} />
                    </span>
                    <div>
                      <span className="text-sr-ink-2 font-mono text-[11px] font-medium">
                        Featured · {dateKey}
                      </span>
                      <h2 className="text-sr-ink text-2xl font-semibold tracking-[-0.025em]">
                        Daily Étude
                      </h2>
                    </div>
                  </div>
                  <p className="text-sr-ink-2 mt-3 text-[13.5px] leading-relaxed">
                    One shared 16-note sight-reading phrase generated fresh every morning. Listen to
                    today&apos;s motif or jump straight in.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={listenDailyPreview}
                    className="border-sr-line bg-sr-surface text-sr-ink hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition"
                  >
                    <Volume2 className="text-sr-ink-2 h-3.5 w-3.5" />
                    <span>Listen motif</span>
                  </button>
                  <Link
                    to="/daily"
                    className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-5 py-2 text-xs font-semibold transition hover:opacity-90 active:scale-95"
                  >
                    <span>Play Today&apos;s Étude</span>
                    <span className="lm-pill-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* Interactive Practice Modes Grid */}
          <section className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {/* Tempo Climb */}
            <Link
              to="/tempo-climb"
              onPointerMove={updateSpotlight}
              onMouseEnter={() => setTempoHover(true)}
              onMouseLeave={() => setTempoHover(false)}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '50ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#ff2d55] text-white shadow-sm">
                    <Gauge className="h-5 w-5" strokeWidth={2.1} />
                  </div>
                  <span className="border-sr-line bg-sr-surface rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#ff2d55]">
                    {tempoDemoBpm} BPM
                  </span>
                </div>
                <h2 className="text-sr-ink mt-4 text-[19px] font-semibold tracking-[-0.02em]">
                  Tempo Climb
                </h2>
                <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                  Starts at 72 BPM and climbs +2 BPM per note until you miss.
                </p>
              </div>
              <div className="mt-5">
                <div className="bg-sr-surface h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-[#ff2d55] transition-all duration-300"
                    style={{ width: `${Math.min(100, ((tempoDemoBpm - 60) / 70) * 100)}%` }}
                  />
                </div>
                <div className="mt-4">
                  <span className="bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                    <span>Start climb</span>
                    <span className="lm-pill-arrow" aria-hidden="true">
                      →
                    </span>
                  </span>
                </div>
              </div>
            </Link>

            {/* Beat Echo (Interactive Tap Dots inside card) */}
            <div
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '90ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <Link
                    to="/beat-echo"
                    className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#30b0c7] text-white shadow-sm"
                  >
                    <Ear className="h-5 w-5" strokeWidth={2.1} />
                  </Link>
                  <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                    Echo rounds
                  </span>
                </div>
                <Link to="/beat-echo" className="mt-4 block">
                  <h2 className="text-sr-ink text-[19px] font-semibold tracking-[-0.02em]">
                    Beat Echo
                  </h2>
                  <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                    Hear a rhythmic bar and echo it back cleanly. Try the pads below.
                  </p>
                </Link>
              </div>
              <div className="mt-5 flex flex-col gap-4">
                <div className="border-sr-line bg-sr-surface flex items-center justify-between gap-2 rounded-xl border px-3 py-2">
                  {[0, 1, 2, 3].map((dot) => (
                    <button
                      key={dot}
                      type="button"
                      aria-label={`Preview beat ${dot + 1}`}
                      onClick={() => {
                        setEchoLit(dot)
                        playPercussionHit(dot === 0)
                        setTimeout(() => setEchoLit(null), 160)
                      }}
                      className={`h-4 w-4 cursor-pointer rounded-full transition ${
                        echoLit === dot
                          ? 'scale-125 bg-[#30b0c7]'
                          : 'bg-sr-surface-3 hover:bg-[#30b0c7]/60'
                      }`}
                    />
                  ))}
                </div>
                <Link
                  to="/beat-echo"
                  className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex w-fit items-center rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <span>Play Beat Echo</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              </div>
            </div>

            {/* Scale Sprint */}
            <div
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '130ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <Link
                    to="/scale-sprint"
                    className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#ff9500] text-white shadow-sm"
                  >
                    <Timer className="h-5 w-5" strokeWidth={2.1} />
                  </Link>
                  <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                    60s sprint
                  </span>
                </div>
                <Link to="/scale-sprint" className="mt-4 block">
                  <h2 className="text-sr-ink text-[19px] font-semibold tracking-[-0.02em]">
                    Scale Sprint
                  </h2>
                  <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                    Play randomized scales back-to-back in 60 seconds.
                  </p>
                </Link>
              </div>
              <div className="mt-5 flex flex-col gap-4">
                <button
                  type="button"
                  onClick={() => setScaleIdx((i) => (i + 1) % SCALE_PREVIEWS.length)}
                  className="border-sr-line bg-sr-surface text-sr-ink hover:border-sr-line-2 flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition"
                >
                  <span className="font-mono font-medium">{SCALE_PREVIEWS[scaleIdx]}</span>
                  <span className="text-sr-ink-3 text-[10px]">Cycle key</span>
                </button>
                <Link
                  to="/scale-sprint"
                  className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex w-fit items-center rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <span>Start sprint</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              </div>
            </div>

            {/* Chord Drill */}
            <Link
              to="/chord-drill"
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '160ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#0a84ff] text-white shadow-sm">
                    <Layers className="h-5 w-5" strokeWidth={2.1} />
                  </div>
                  <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                    Inversions
                  </span>
                </div>
                <h2 className="text-sr-ink mt-4 text-[19px] font-semibold tracking-[-0.02em]">
                  Chord Drill
                </h2>
                <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                  Play Major, Minor, and 7th chords &amp; inversions together on MIDI or keys.
                </p>
              </div>
              <div className="mt-5">
                <span className="bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                  <span>Practice chords</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
            </Link>

            {/* Ear Quiz */}
            <Link
              to="/ear-quiz"
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '190ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#34c759] text-white shadow-sm">
                    <Music2 className="h-5 w-5" strokeWidth={2.1} />
                  </div>
                  <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                    By ear
                  </span>
                </div>
                <h2 className="text-sr-ink mt-4 text-[19px] font-semibold tracking-[-0.02em]">
                  Ear Quiz
                </h2>
                <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                  Identify intervals and Major, Minor, Diminished, or 7th chords by ear.
                </p>
              </div>
              <div className="mt-5">
                <span className="bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                  <span>Train your ear</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
            </Link>

            {/* Scale Studio */}
            <Link
              to="/scale-studio"
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex flex-col justify-between rounded-[26px] border p-6 backdrop-blur-xl"
              style={{ animationDelay: '220ms' }}
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#30b0c7] text-white shadow-sm">
                    <ListMusic className="h-5 w-5" strokeWidth={2.1} />
                  </div>
                  <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                    Treble &amp; Bass
                  </span>
                </div>
                <h2 className="text-sr-ink mt-4 text-[19px] font-semibold tracking-[-0.02em]">
                  Scale Studio
                </h2>
                <p className="text-sr-ink-2 mt-1 text-[13px] leading-relaxed">
                  Major, Minor, and Chromatic scales across all 12 keys with metronome sync.
                </p>
              </div>
              <div className="mt-5">
                <span className="bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                  <span>Open Scale Studio</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
            </Link>

            {/* Pulse Lab */}
            <Link
              to="/pulse-lab"
              onPointerMove={updateSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/85 flex items-center justify-between gap-4 rounded-[26px] border p-6 backdrop-blur-xl sm:col-span-2 lg:col-span-3"
              style={{ animationDelay: '250ms' }}
            >
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#0a84ff] text-white shadow-sm">
                  <Drum className="h-5 w-5" strokeWidth={2.1} />
                </div>
                <div>
                  <h2 className="text-sr-ink text-[19px] font-semibold tracking-[-0.02em]">
                    Pulse Lab
                  </h2>
                  <p className="text-sr-ink-2 text-[13px]">
                    4/4 rhythm timing trainer with Spacebar or touch. No piano needed.
                  </p>
                </div>
              </div>
              <span className="bg-sr-ink text-sr-surface inline-flex shrink-0 items-center rounded-full px-4 py-1.5 text-xs font-semibold">
                <span>Open Pulse Lab</span>
                <span className="lm-pill-arrow" aria-hidden="true">
                  →
                </span>
              </span>
            </Link>
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
