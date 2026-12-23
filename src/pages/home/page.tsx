import { AppBar, MarketingFooter, Modal } from '@/components'
import { ImportChooserModal } from '@/components/ImportChooserModal'
import { useSongManifest } from '@/features/data/library'
import { SUPPORTED_SONG_EXTENSIONS } from '@/features/parsers'
import { importMusicFiles } from '@/features/persist'
import ScanSheetModal from '@/pages/songs/components/ScanSheetModal'
import { Calendar, Gamepad2, Gauge, Keyboard, Library, Timer, Upload } from 'lucide-react'
import { PointerEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { BentoCardDeck } from './BentoCardDeck'
import { MiniPlayableKeys } from './MiniPlayableKeys'

function updateCardSpotlight(e: PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`)
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

function formatPitch(midi: number): string {
  const oct = Math.floor(midi / 12) - 1
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${oct}`
}

export default function HomePage() {
  const navigate = useNavigate()
  const songs = useSongManifest()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const [isImportChooserOpen, setImportChooserOpen] = useState(false)
  const [isScanModalOpen, setScanModalOpen] = useState(false)
  const [initialScanBlob, setInitialScanBlob] = useState<Blob | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [keyMidis, setKeyMidis] = useState<number[]>([])
  const [gamesHovered, setGamesHovered] = useState(false)
  const [demoBpm, setDemoBpm] = useState(72)

  useEffect(() => {
    if (!gamesHovered) {
      setDemoBpm(72)
      return
    }
    const id = window.setInterval(() => {
      setDemoBpm((b) => (b >= 96 ? 72 : b + 2))
    }, 420)
    return () => window.clearInterval(id)
  }, [gamesHovered])

  const handleFiles = async (files: FileList | File[]) => {
    const imported = await importMusicFiles(files)
    if (imported.length > 0) {
      navigate(`/play?id=${encodeURIComponent(imported[0].id)}&source=local`)
    }
  }

  return (
    <>
      <title>Leitmotif</title>
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setIsDraggingFile(true)
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) {
            setIsDraggingFile(false)
          }
        }}
        onDrop={(e) => {
          e.preventDefault()
          setIsDraggingFile(false)
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            void handleFiles(e.dataTransfer.files)
          }
        }}
        className="lm-studio-bg text-sr-ink relative flex min-h-screen w-full flex-col overflow-x-clip select-none"
        onDragStart={(e) => e.preventDefault()}
      >
        <AppBar />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={[...SUPPORTED_SONG_EXTENSIONS, '.png', '.jpg', '.jpeg', '.webp', 'image/*'].join(
            ',',
          )}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              const files = Array.from(e.target.files)
              const musicFiles = files.filter((f) => !f.type.startsWith('image/'))
              if (musicFiles.length > 0) {
                void handleFiles(musicFiles)
              } else {
                const firstImage = files.find((f) => f.type.startsWith('image/'))
                if (firstImage) {
                  setInitialScanBlob(firstImage)
                  setScanModalOpen(true)
                }
              }
              e.target.value = ''
            }
          }}
        />

        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              const files = Array.from(e.target.files)
              const musicFiles = files.filter((f) => !f.type.startsWith('image/'))
              if (musicFiles.length > 0) {
                void handleFiles(musicFiles)
              } else {
                const firstImage = files.find((f) => f.type.startsWith('image/'))
                if (firstImage) {
                  setInitialScanBlob(firstImage)
                  setScanModalOpen(true)
                }
              }
              e.target.value = ''
            }
          }}
        />

        <ImportChooserModal
          show={isImportChooserOpen}
          onClose={() => setImportChooserOpen(false)}
          onPickFolder={() => folderInputRef.current?.click()}
          onPickFile={() => fileInputRef.current?.click()}
          onPickScreenshot={() => {
            setInitialScanBlob(null)
            setScanModalOpen(true)
          }}
        />

        <Modal
          show={isScanModalOpen}
          onClose={() => {
            setScanModalOpen(false)
            setInitialScanBlob(null)
          }}
          className="text-sr-ink max-h-[90vh] w-[min(94vw,820px)] overflow-visible bg-transparent p-0 [&>button]:hidden"
          modalClassName="w-auto max-w-none bg-transparent border-none shadow-none p-0"
          overlayClassName="bg-black/65 backdrop-blur-sm"
        >
          <ScanSheetModal
            initialImageBlob={initialScanBlob}
            onClose={() => {
              setScanModalOpen(false)
              setInitialScanBlob(null)
            }}
            onImported={(songId, options) => {
              setScanModalOpen(false)
              setInitialScanBlob(null)
              const tempSuffix = options?.temporary ? '&temp=1' : ''
              navigate(`/play?id=${encodeURIComponent(songId)}&source=local${tempSuffix}`)
            }}
          />
        </Modal>

        {/* Full-page Drop Overlay */}
        {isDraggingFile && (
          <div className="bg-sr-surface/75 fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-xl">
            <div className="border-sr-accent bg-sr-surface-2 flex max-w-md flex-col items-center gap-3 rounded-[28px] border-2 border-dashed px-10 py-12 text-center shadow-2xl">
              <Upload className="text-sr-accent h-8 w-8" />
              <p className="text-sr-ink text-lg font-semibold">Drop sheet music to open</p>
              <p className="text-sr-ink-2 text-xs">
                Supports MIDI, MusicXML, MXL, ABC, and LilyPond files.
              </p>
            </div>
          </div>
        )}

        <main className="relative z-10 mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center px-6 pt-14 pb-20">
          {/* Calm, Welcoming Hero */}
          <section className="lm-fade-up mx-auto flex max-w-2xl flex-col items-center text-center">
            <h1 className="text-sr-ink text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">
              Sit down and play.
            </h1>
            <p className="text-sr-ink-2 mt-3.5 max-w-lg text-[16px] leading-relaxed">
              Engraved sheet music, expressive free play, and focused rhythm &amp; reading games.
              Built to feel effortless from the first note.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/songs"
                className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold shadow-sm transition hover:opacity-90 active:scale-95"
              >
                <span>Open Library</span>
                <span className="lm-pill-arrow" aria-hidden="true">
                  →
                </span>
              </Link>

              <button
                type="button"
                onClick={() => setImportChooserOpen(true)}
                className="border-sr-line bg-sr-surface-2/85 text-sr-ink hover:border-sr-line-2 hover:bg-sr-surface-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-medium backdrop-blur-md transition active:scale-95"
              >
                <Upload className="text-sr-ink-2 h-3.5 w-3.5" />
                <span>Import</span>
              </button>
            </div>
          </section>

          {/* 3 Interactive iOS Cards */}
          <section className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* Library Card */}
            <Link
              to="/songs"
              onPointerMove={updateCardSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/90 text-sr-ink relative flex min-h-[385px] flex-col overflow-hidden rounded-[28px] border p-6"
              style={{ animationDelay: '60ms' }}
            >
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#30b0c7] text-white shadow-sm transition-transform duration-300 group-hover:scale-105">
                  <Library className="h-5 w-5" strokeWidth={2.1} />
                </div>
                <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                  {songs.length} pieces
                </span>
              </div>
              <h2 className="text-sr-ink mt-5 text-[22px] font-semibold tracking-[-0.025em]">
                Library
              </h2>
              <p className="text-sr-ink-2 mt-1.5 text-[13.5px] leading-relaxed">
                Classical repertoire and your imported MIDI, MusicXML, ABC, and LilyPond scores.
              </p>
              <div className="mt-4">
                <span className="bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                  <span>Browse</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </div>
              <BentoCardDeck songs={songs} />
            </Link>

            {/* Free Play Card (Multi-Key Interactive Keyboard) */}
            <div
              onPointerMove={updateCardSpotlight}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/90 text-sr-ink relative flex min-h-[385px] flex-col overflow-hidden rounded-[28px] border p-6"
              style={{ animationDelay: '120ms' }}
            >
              <div className="flex items-start justify-between">
                <Link
                  to="/freeplay"
                  aria-label="Open Free Play"
                  className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#007aff] text-white shadow-sm transition-transform duration-300 group-hover:scale-105"
                >
                  <Keyboard className="h-5 w-5" strokeWidth={2.1} />
                </Link>
                <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors">
                  {keyMidis.length > 0
                    ? keyMidis.slice(0, 4).map(formatPitch).join(' · ')
                    : '128 sounds'}
                </span>
              </div>
              <Link to="/freeplay" className="mt-5 block">
                <h2 className="text-sr-ink text-[22px] font-semibold tracking-[-0.025em]">
                  Free Play
                </h2>
                <p className="text-sr-ink-2 mt-1.5 text-[13.5px] leading-relaxed">
                  Open canvas with live sustain pedal, metronome, 128 instruments, and MIDI
                  recording.
                </p>
              </Link>
              <div className="mt-4 flex items-center justify-between gap-2">
                <Link
                  to="/freeplay"
                  className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <span>Play freely</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
                <span className="text-sr-ink-3 font-mono text-[10px]">Keys A-K</span>
              </div>
              <MiniPlayableKeys onActiveNotesChange={setKeyMidis} />
            </div>

            {/* Games Card (Individually Clickable Quick-Launch Rows + Live BPM Preview) */}
            <div
              onPointerMove={updateCardSpotlight}
              onMouseEnter={() => setGamesHovered(true)}
              onMouseLeave={() => setGamesHovered(false)}
              className="lm-fade-up lm-card lm-spotlight-card group border-sr-line bg-sr-surface-2/90 text-sr-ink relative flex min-h-[385px] flex-col overflow-hidden rounded-[28px] border p-6"
              style={{ animationDelay: '180ms' }}
            >
              <div className="flex items-start justify-between">
                <Link
                  to="/games"
                  aria-label="Open Games Hub"
                  className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#34c759] text-white shadow-sm transition-transform duration-300 group-hover:scale-105"
                >
                  <Gamepad2 className="h-5 w-5" strokeWidth={2.1} />
                </Link>
                <span className="border-sr-line bg-sr-surface text-sr-ink-2 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
                  8 modes
                </span>
              </div>
              <Link to="/games" className="mt-5 block">
                <h2 className="text-sr-ink text-[22px] font-semibold tracking-[-0.025em]">Games</h2>
                <p className="text-sr-ink-2 mt-1.5 text-[13.5px] leading-relaxed">
                  Daily sight-reading, speed drills, scale sprints, and rhythm training.
                </p>
              </Link>
              <div className="mt-4">
                <Link
                  to="/games"
                  className="lm-pill-cta bg-sr-ink text-sr-surface inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <span>Explore games</span>
                  <span className="lm-pill-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              </div>

              {/* Interactive iOS Quick-Launch List */}
              <div className="divide-sr-line border-sr-line bg-sr-surface mt-auto flex flex-col divide-y overflow-hidden rounded-2xl border">
                <Link
                  to="/daily"
                  className="hover:bg-sr-surface-2 flex items-center justify-between px-3.5 py-2.5 text-xs transition"
                >
                  <span className="text-sr-ink flex items-center gap-2 font-medium">
                    <Calendar className="h-3.5 w-3.5 text-[#34c759]" />
                    Daily Étude
                  </span>
                  <span className="text-sr-ink-2 text-[11px]">Play →</span>
                </Link>
                <Link
                  to="/tempo-climb"
                  className="hover:bg-sr-surface-2 flex items-center justify-between px-3.5 py-2.5 text-xs transition"
                >
                  <span className="text-sr-ink flex items-center gap-2 font-medium">
                    <Gauge className="h-3.5 w-3.5 text-[#ff2d55]" />
                    Tempo Climb
                  </span>
                  <span className="text-sr-ink-2 font-mono text-[11px] transition-all">
                    {demoBpm} BPM
                  </span>
                </Link>
                <Link
                  to="/scale-sprint"
                  className="hover:bg-sr-surface-2 flex items-center justify-between px-3.5 py-2.5 text-xs transition"
                >
                  <span className="text-sr-ink flex items-center gap-2 font-medium">
                    <Timer className="h-3.5 w-3.5 text-[#ff9500]" />
                    Scale Sprint
                  </span>
                  <span className="text-sr-ink-2 text-[11px]">60s →</span>
                </Link>
              </div>
            </div>
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
