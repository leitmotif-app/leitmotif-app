import { AppBar, MarketingFooter } from '@/components'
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

export default function BlogPage() {
  return (
    <>
      <title>Frequently Asked Questions</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[740px] flex-1 flex-col gap-8 px-6 pt-10 pb-20">
          <header className="lm-fade-up flex flex-col gap-2.5">
            <span className="text-sr-ink-2 font-mono text-[11px] font-medium tracking-widest uppercase">
              FAQ
            </span>
            <h1 className="text-sr-ink text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Frequently Asked Questions
            </h1>
            <p className="text-sr-ink-2 text-sm leading-relaxed">
              Answers to common questions about Leitmotif.
            </p>
          </header>

          <section className="lm-fade-up flex flex-col gap-2.5">
            <details className="group border-sr-line bg-sr-surface-2/90 rounded-2xl border px-5 py-3.5">
              <summary className="text-sr-ink cursor-pointer list-none text-sm font-semibold">
                Where can I get songs?
              </summary>
              <div className="text-sr-ink-2 mt-3 flex flex-col gap-4 text-sm leading-relaxed">
                <ul className="flex flex-col gap-2">
                  <li>
                    <strong className="text-sr-ink font-semibold">MuseScore:</strong> Official
                    scores and community arrangements you can download with a MuseScore account.
                  </li>
                  <li>
                    <strong className="text-sr-ink font-semibold">
                      IMSLP &amp; Mutopia Project:
                    </strong>{' '}
                    Free public-domain classical sheet music and editions.
                  </li>
                  <li>
                    <strong className="text-sr-ink font-semibold">Your own files:</strong> Import
                    your personal sheet music or MIDI files directly in the{' '}
                    <Link
                      to="/songs"
                      className="text-sr-ink font-medium underline underline-offset-4"
                    >
                      Library
                    </Link>
                    .
                  </li>
                </ul>
              </div>
            </details>

            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group border-sr-line bg-sr-surface-2/90 rounded-2xl border px-5 py-3.5"
              >
                <summary className="text-sr-ink cursor-pointer list-none text-sm font-semibold">
                  {item.q}
                </summary>
                <p className="text-sr-ink-2 mt-2 text-sm leading-relaxed">{item.a}</p>
              </details>
            ))}
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
