import { AppBar, MarketingFooter } from '@/components'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'What file formats does Leitmotif support?',
    a: 'MIDI, MusicXML, ABC notation, and LilyPond.',
  },
  {
    q: 'How do I import a whole folder of songs?',
    a: 'Open the Library and click "folders". Chromium browsers support live-synced local folders, and Firefox/other browsers can use "Select Folder" to import all supported files at once.',
  },
  {
    q: 'Are my imported songs uploaded anywhere?',
    a: 'No. Imported files and practice progress stay 100% local in your browser and are never sent to a server.',
  },
  {
    q: 'Can I practice with a real MIDI keyboard or microphone?',
    a: 'Yes. Plug in any USB or Bluetooth MIDI keyboard, or open the MIDI icon in the top bar and toggle Microphone (Acoustic Piano) on to listen for single-note pitches from a real piano (over HTTPS or localhost, with synth playback muted automatically).',
  },
]

const FAQ_SONGS_SEEN_KEY = 'leitmotif-faq-songs-seen'

export default function BlogPage() {
  const [songsFaqSeen, setSongsFaqSeen] = useState(true)

  useEffect(() => {
    try {
      setSongsFaqSeen(localStorage.getItem(FAQ_SONGS_SEEN_KEY) === '1')
    } catch {
      setSongsFaqSeen(false)
    }
  }, [])

  const markSongsFaqSeen = () => {
    setSongsFaqSeen(true)
    try {
      localStorage.setItem(FAQ_SONGS_SEEN_KEY, '1')
    } catch {}
  }

  return (
    <>
      <title>Frequently Asked Questions</title>
      <div className="flex min-h-screen flex-col bg-[#0b0b0e] text-zinc-100">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[740px] flex-1 flex-col gap-8 px-6 pt-10 pb-20">
          <header className="lm-fade-up flex flex-col gap-2.5">
            <span className="font-mono text-[11px] font-medium tracking-widest text-zinc-400 uppercase">
              FAQ
            </span>
            <h1 className="text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
              Frequently Asked Questions
            </h1>
            <p className="text-sm leading-relaxed text-zinc-400">
              Answers to common questions about Leitmotif.
            </p>
          </header>

          <section className="lm-fade-up flex flex-col gap-2.5">
            <details
              onToggle={(e) => {
                if ((e.currentTarget as HTMLDetailsElement).open) {
                  markSongsFaqSeen()
                }
              }}
              className={
                songsFaqSeen
                  ? 'rounded-xl border border-white/10 bg-[#141418] px-4 py-3 transition'
                  : 'animate-pulse rounded-xl border border-violet-400/70 bg-violet-500/15 px-4 py-3 shadow-[0_0_22px_rgba(139,92,246,0.3)] transition'
              }
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-white">
                <span>Where can I get songs?</span>
                {!songsFaqSeen && (
                  <span className="rounded-full bg-violet-500/25 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                    Click to read
                  </span>
                )}
              </summary>
              <div className="mt-3 flex flex-col gap-4 text-sm leading-relaxed text-zinc-300">
                <ul className="flex flex-col gap-2">
                  <li>
                    <strong className="font-semibold text-white">MuseScore:</strong> Official scores
                    and community arrangements you can download with a MuseScore account.
                  </li>
                  <li>
                    <strong className="font-semibold text-white">IMSLP &amp; Mutopia Project:</strong>{' '}
                    Free public-domain classical sheet music and editions.
                  </li>
                  <li>
                    <strong className="font-semibold text-white">Your own files:</strong> Import
                    your personal sheet music or MIDI files directly in the{' '}
                    <Link to="/songs" className="text-white underline underline-offset-4">
                      Library
                    </Link>
                    .
                  </li>
                </ul>

                <div className="border-l-2 border-emerald-500 pl-3.5">
                  <p className="text-sm leading-relaxed text-emerald-300/90">
                    You should definitely{' '}
                    <strong className="font-bold text-emerald-400 underline decoration-2 underline-offset-4">
                      NOT!!
                    </strong>{' '}
                    use{' '}
                    <a
                      href="https://librescore.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-300 underline underline-offset-4 hover:text-emerald-200"
                    >
                      librescore.org
                    </a>{' '}
                    to get free MIDIs. Stick to official downloads, public-domain archives, and your
                    own personal files.
                  </p>
                </div>
              </div>
            </details>

            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-xl border border-white/10 bg-[#141418] px-4 py-3"
              >
                <summary className="cursor-pointer list-none text-sm font-semibold text-white">
                  {item.q}
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.a}</p>
              </details>
            ))}
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
