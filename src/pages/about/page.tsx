import { AppBar, MarketingFooter } from '@/components'
import { Logo } from '@/icons'

const SHORTCUTS: Array<[string, string]> = [
  ['Space', 'Play / Pause'],
  ['Shift + , / .', 'Previous / Next measure'],
  [', / .', 'Nudge backward / forward'],
  ['- / =', 'Decrease / Increase tempo'],
  ['[ / ]', 'Toggle Left / Right hand'],
  ["Shift + '", 'Cycle Score / Sheet Hero / Piano Roll'],
  [';', 'Toggle Wait Mode'],
  ['P', 'Toggle Loop Section'],
  ['/', 'Toggle Practice & Mastery stats'],
  ['0', 'Restart from beginning'],
]

export default function AboutPage() {
  return (
    <>
      <title>About</title>
      <div className="lm-studio-bg text-sr-ink flex min-h-screen w-full flex-col">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[780px] flex-1 flex-col gap-6 px-6 py-12">
          <section className="border-sr-line bg-sr-surface-2/80 space-y-4 rounded-[26px] border p-7">
            <div className="flex items-center gap-3">
              <Logo width={34} height={34} />
              <h1 className="text-sr-ink text-3xl font-semibold tracking-[-0.03em]">Leitmotif</h1>
            </div>
            <p className="text-sr-ink-2 text-[15px] leading-relaxed">
              Leitmotif is an open-source, local-first piano practice studio. Connect any USB or
              Bluetooth MIDI keyboard and practice repertoire with traditional engraved sheet music,
              Sheet Hero, or Piano Roll, with per-bar mastery tracking, live sustain pedal support,
              and zero accounts or subscriptions.
            </p>
          </section>

          <section className="border-sr-line bg-sr-surface-2/80 space-y-3 rounded-[26px] border p-7">
            <h2 className="text-sr-ink text-lg font-semibold tracking-[-0.02em]">
              Visualization Modes
            </h2>
            <ul className="text-sr-ink-2 space-y-2.5 text-sm leading-relaxed">
              <li>
                <strong className="text-sr-ink font-semibold">Score:</strong> Traditional
                multi-system grand-staff engraving with continuous or snap-to-note playhead,
                sounding-note emphasis, measure numbers, and an optional Dark score theme.
              </li>
              <li>
                <strong className="text-sr-ink font-semibold">Sheet Hero:</strong> Scrolling grand
                staff with horizontal duration tails and optional note labels.
              </li>
              <li>
                <strong className="text-sr-ink font-semibold">Piano Roll:</strong> Falling notes
                aligned directly above an interactive 88-key keyboard.
              </li>
            </ul>
          </section>

          <section className="border-sr-line bg-sr-surface-2/80 space-y-3 rounded-[26px] border p-7">
            <h2 className="text-sr-ink text-lg font-semibold tracking-[-0.02em]">
              Supported File Formats
            </h2>
            <p className="text-sr-ink-2 text-sm leading-relaxed">
              Import individual files or local folders directly from your computer. All parsing and
              storage stays on your device.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {[
                'MIDI (.mid, .midi)',
                'MusicXML (.musicxml, .xml, .mxl)',
                'ABC (.abc)',
                'LilyPond (.ly)',
              ].map((label) => (
                <span
                  key={label}
                  className="border-sr-line bg-sr-surface text-sr-ink rounded-full border px-3 py-1 text-xs font-medium"
                >
                  {label}
                </span>
              ))}
            </div>
          </section>

          <section className="border-sr-line bg-sr-surface-2/80 space-y-3 rounded-[26px] border p-7">
            <h2 className="text-sr-ink text-lg font-semibold tracking-[-0.02em]">
              Keyboard Shortcuts
            </h2>
            <div className="divide-sr-line border-sr-line bg-sr-surface divide-y overflow-hidden rounded-2xl border">
              {SHORTCUTS.map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-sr-ink-2">{desc}</span>
                  <kbd className="border-sr-line-2 bg-sr-surface-2 text-sr-ink rounded-md border px-2 py-0.5 font-mono text-xs font-medium">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </main>

        <MarketingFooter />
      </div>
    </>
  )
}
