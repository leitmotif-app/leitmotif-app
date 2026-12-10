import { AppBar, MarketingFooter } from '@/components'
import { useSongManifest } from '@/features/data/library'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import {
  importMusicFiles,
  loadAllSongMastery,
  masteryMapAtom,
} from '@/features/persist'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import {
  Ear,
  FileMusic,
  Keyboard,
  Library,
  Music2,
  Target,
  Upload,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { BentoCardDeck } from './BentoCardDeck'
import { FeaturedSongsPreview } from './FeaturedSongsPreview'
import { MiniPlayableKeys } from './MiniPlayableKeys'

const FORMAT_DETAILS: Array<{ ext: string; label: string; desc: string }> = [
  { ext: '.mid', label: 'MIDI', desc: 'Standard piano MIDI with CC64 sustain.' },
  { ext: '.musicxml', label: 'MusicXML', desc: 'Grand-staff scores, ties & pedal marks.' },
  { ext: '.mxl', label: 'MXL', desc: 'Compressed MusicXML archives.' },
  { ext: '.abc', label: 'ABC', desc: 'Text-based melody & multi-voice notation.' },
  { ext: '.ly', label: 'LilyPond', desc: 'Relative-pitch & dual-staff .ly scores.' },
]

const DEMO_MASTERY_CELLS = [
  true, true, true, true,
  true, true, false, true,
  true, false, false, true,
  true, true, false, false,
]

export default function HomePage() {
  const navigate = useNavigate()
  const songs = useSongManifest()
  const masteryMap = useAtomValue(masteryMapAtom)
  const [selectedFormatIdx, setSelectedFormatIdx] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadAllSongMastery()
  }, [])

  const masteryOverview = useMemo(() => {
    const entries = Object.values(masteryMap)
    let mastered = 0
    let attempted = 0
    const cells: Array<'mastered' | 'attempted' | 'empty'> = []
    for (const song of entries) {
      for (const bar of Object.values(song.bars)) {
        const stat = bar.both ?? bar.right ?? bar.left
        if (stat?.mastered) {
          mastered++
          cells.push('mastered')
        } else if (stat && stat.attempts > 0) {
          attempted++
          cells.push('attempted')
        }
      }
    }
    if (cells.length === 0) {
      return {
        isDemo: true,
        mastered: 10,
        total: 16,
        cells: DEMO_MASTERY_CELLS.map((m) => (m ? ('mastered' as const) : ('empty' as const))),
      }
    }
    while (cells.length < 16) cells.push('empty')
    return {
      isDemo: false,
      mastered,
      total: mastered + attempted,
      cells: cells.slice(0, 16),
    }
  }, [masteryMap])

  const handleFiles = async (files: FileList | File[]) => {
    const imported = await importMusicFiles(files)
    if (imported.length > 0) {
      navigate(`/play?id=${encodeURIComponent(imported[0].id)}&source=local`)
    }
  }

  return (
    <>
      <title>Leitmotif</title>
      <div className="flex min-h-screen w-full flex-col bg-sr-surface text-sr-ink">
        <AppBar />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SUPPORTED_SONG_EXTENSIONS.join(',')}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFiles(e.target.files)
              e.target.value = ''
            }
          }}
        />

        <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col px-6 pb-16">
          {/* Compact Dialed.gg-style Editorial Intro */}
          <section className="lm-fade-up flex flex-wrap items-baseline justify-between gap-3 pt-4 pb-6">
            <h1 className="text-[18px] font-medium tracking-[-0.02em] text-sr-ink-2">
              Piano practice, stripped to the essentials.
            </h1>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group inline-flex cursor-pointer items-center gap-1 text-[14px] font-medium text-sr-ink-2 transition hover:text-sr-ink"
            >
              <span>import a file</span>
              <span className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
            </button>
          </section>

          {/* Asymmetric Bento Grid */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* ROW 1: Full-width Hero Score Stage Card */}
            <div
              className="lm-fade-up lm-card group relative col-span-1 grid grid-cols-1 overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] text-white shadow-xl md:col-span-3 lg:grid-cols-[minmax(0,320px)_1fr]"
              style={{ animationDelay: '40ms' }}
            >
              {/* Subtle indigo corner ambient glow */}
              <div
                className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full opacity-25 blur-3xl"
                style={{ background: 'radial-gradient(circle, #818cf8 0%, transparent 70%)' }}
              />

              <div className="relative z-10 flex flex-col justify-between p-7">
                <div>
                  <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-[13px] bg-[#818cf8] text-black shadow-md">
                    <Music2 className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <h2 className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-white">
                    score
                  </h2>
                  <p className="mt-3 text-[14px] leading-relaxed text-white/65">
                    Engraved grand-staff sheet music, Sheet Hero, and Piano Roll, live with your
                    MIDI keyboard.
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-2.5">
                  <Link
                    to="/play?id=ode-to-joy.mid&source=builtin"
                    className="lm-pill-cta inline-flex items-center rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-white/90 active:scale-95"
                  >
                    <span>play score</span>
                    <span className="lm-pill-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                  <Link
                    to="/songs"
                    className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
                  >
                    library
                  </Link>
                </div>
              </div>

              <div className="relative z-10 p-4 lg:pl-0">
                <FeaturedSongsPreview className="h-[340px] rounded-[16px] border-white/10 shadow-none" />
              </div>
            </div>

            {/* ROW 2, COL 1: Library Card with Interactive 3D Card Deck */}
            <Link
              to="/songs"
              className="lm-fade-up lm-card group relative flex min-h-[390px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '100ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#818cf8] text-black">
                  <Library className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] text-white/60">
                  {songs.length} pieces
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                library
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                Built-in repertoire and your imported local scores, ready to play or practice.
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">
                  <span>browse</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
              <BentoCardDeck />
            </Link>

            {/* ROW 2, COL 2: Free Play Card with Real Playable 1-Octave Piano */}
            <Link
              to="/freeplay"
              className="lm-fade-up lm-card group relative flex min-h-[390px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '150ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#38bdf8] text-black">
                  <Keyboard className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-white/60">
                  try the keys
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                free play
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                Open canvas with live sustain pedal, 128 instruments, and instant MIDI recording.
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">
                  <span>play freely</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
              <MiniPlayableKeys />
            </Link>

            {/* ROW 2, COL 3: Sightread Game Card */}
            <Link
              to="/sightread"
              className="lm-fade-up lm-card group relative flex min-h-[390px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '200ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#34d399] text-black">
                  <Target className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
                  BPM &amp; range
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                sightread
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                Test your note reading speed with custom BPM and note ranges, live with MIDI or mic.
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">
                  <span>play sightread</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>

              <div className="mt-auto rounded-2xl border border-white/10 bg-[#18181d] p-3.5">
                <div className="flex items-center justify-between text-xs text-white/60">
                  <span>Wait for note</span>
                  <span className="font-mono text-emerald-400">ON</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-white/60">
                  <span>BPM</span>
                  <span className="font-mono text-white">20 – 140</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-white/60">
                  <span>Range</span>
                  <span className="font-mono text-white">C3 – C6</span>
                </div>
              </div>
            </Link>

            {/* ROW 2, COL 4: Speed / Mastery Training Card */}
            <Link
              to="/mastery"
              className="lm-fade-up lm-card group relative flex min-h-[390px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '250ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#f472b6] text-black">
                  <Target className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="rounded-full border border-pink-400/20 bg-pink-400/10 px-2.5 py-0.5 font-mono text-[11px] text-pink-300">
                  Speed &amp; accuracy
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                mastery
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                Dedicated speed &amp; accuracy drills to build muscle memory and clean execution.
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">
                  <span>start drill</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>

              <div className="mt-auto rounded-2xl border border-white/10 bg-[#18181d] p-3.5">
                <div className="mb-2.5 flex items-baseline justify-between">
                  <span className="font-mono text-xs font-semibold text-white">
                    {masteryOverview.mastered} / {masteryOverview.total} bars
                  </span>
                  <span className="text-[10px] text-white/45">
                    {masteryOverview.isDemo ? 'example' : 'your progress'}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {masteryOverview.cells.map((status, idx) => (
                    <div
                      key={idx}
                      className={clsx(
                        'h-6 rounded-md transition-transform duration-200 group-hover:scale-[1.04]',
                        status === 'mastered'
                          ? 'bg-emerald-400/85'
                          : status === 'attempted'
                            ? 'bg-indigo-400/55'
                            : 'bg-white/10',
                      )}
                    />
                  ))}
                </div>
              </div>
            </Link>

            {/* ROW 2, COL 3: Guess the Note Card */}
            <Link
              to="/guess"
              className="lm-fade-up lm-card group relative flex min-h-[390px] flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '280ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#a78bfa] text-black">
                  <Ear className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-2.5 py-0.5 font-mono text-[11px] text-violet-300">
                  Audio &amp; sight
                </span>
              </div>
              <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                guess the note
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                Easy, medium, and hard note guessing with an Audio Only mode for perfect pitch.
              </p>
              <div className="mt-4">
                <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">
                  <span>play</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
            </Link>

            {/* ROW 3, COL 1: Interactive Formats Card */}
            <div
              className="lm-fade-up lm-card relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/10 bg-[#111114] p-6 text-white shadow-xl"
              style={{ animationDelay: '250ms' }}
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#f59e0b] text-black">
                  <FileMusic className="h-5 w-5" strokeWidth={2.2} />
                </div>
                <h3 className="mt-4 text-[22px] font-semibold tracking-[-0.025em] text-white">
                  formats
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/60">
                  {FORMAT_DETAILS[selectedFormatIdx].desc}
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-1.5">
                {FORMAT_DETAILS.map((f, idx) => (
                  <button
                    key={f.ext}
                    type="button"
                    onMouseEnter={() => setSelectedFormatIdx(idx)}
                    onClick={() => setSelectedFormatIdx(idx)}
                    className={clsx(
                      'cursor-pointer rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold transition',
                      selectedFormatIdx === idx
                        ? 'bg-white text-black shadow-sm'
                        : 'border border-white/10 bg-white/5 text-white/65 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    {f.ext}
                  </button>
                ))}
              </div>
            </div>

            {/* ROW 3, COL 2-3: Drag-and-Drop Local-First Card (2-col span) */}
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleFiles(e.dataTransfer.files)
                }
              }}
              className={clsx(
                'lm-fade-up lm-card group relative col-span-1 flex flex-col justify-between overflow-hidden rounded-[22px] border p-7 text-white shadow-xl md:col-span-2',
                isDragging
                  ? 'border-[#818cf8] bg-[#181826]'
                  : 'border-white/10 bg-[#111114]',
              )}
              style={{ animationDelay: '300ms' }}
            >
              {/* Warm indigo ambient corner glow */}
              <div
                className="pointer-events-none absolute -right-20 -bottom-20 h-64 w-64 rounded-full opacity-25 blur-3xl"
                style={{ background: 'radial-gradient(circle, #6366f1 0%, transparent 70%)' }}
              />

              <div className="relative z-10 flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-white/70">
                    100% local · offline-ready
                  </span>
                  <h3 className="mt-4 text-[24px] leading-tight font-semibold tracking-[-0.025em] text-white">
                    drop any sheet music file.
                  </h3>
                  <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-white/60">
                    No accounts, no uploads, no subscriptions. Drag a MIDI, MusicXML, ABC, or
                    LilyPond file right here to start playing immediately.
                  </p>
                </div>
                <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/70 sm:flex">
                  <Upload className="h-5 w-5" />
                </div>
              </div>

              <div className="relative z-10 mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="lm-pill-cta inline-flex cursor-pointer items-center rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-white/90 active:scale-95"
                >
                  <span>choose files</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
                <span className="text-xs text-white/45">
                  {isDragging ? 'Release to import & open…' : 'or drag & drop anywhere on this card'}
                </span>
              </div>
            </div>
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
