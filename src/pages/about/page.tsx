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
      <div className="lm-studio-bg flex min-h-screen w-full flex-col text-sr-ink">
        <AppBar />

        <main className="mx-auto flex w-full max-w-[780px] flex-1 flex-col gap-6 px-6 py-12">
          <section className="space-y-4 rounded-[26px] border border-sr-line bg-sr-surface-2/80 p-7">
            <div className="flex items-center gap-3">
              <Logo width={34} height={34} />
              <h1 className="text-3xl font-semibold tracking-[-0.03em] text-sr-ink">Leitmotif</h1>
            </div>
            <p className="text-[15px] leading-relaxed text-sr-ink-2">
              Leitmotif is an open-source, local-first piano practice studio. Connect any USB or
              Bluetooth MIDI keyboard and practice repertoire with traditional engraved sheet music,
              Sheet Hero, or Piano Roll, with per-bar mastery tracking, live sustain pedal support,
              and zero accounts or subscriptions.
            </p>
          </section>

          <section className="space-y-3 rounded-[26px] border border-sr-line bg-sr-surface-2/80 p-7">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-sr-ink">
              Visualization Modes
            </h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-sr-ink-2">
              <li>
                <strong className="font-semibold text-sr-ink">Score:</strong> Traditional
                multi-system grand-staff engraving with continuous or snap-to-note playhead,
                sounding-note emphasis, measure numbers, and an optional Dark score theme.
              </li>
              <li>
                <strong className="font-semibold text-sr-ink">Sheet Hero:</strong> Scrolling grand
                staff with horizontal duration tails and optional note labels.
              </li>
              <li>
                <strong className="font-semibold text-sr-ink">Piano Roll:</strong> Falling notes
                aligned directly above an interactive 88-key keyboard.
              </li>
            </ul>
          </section>

          <section className="space-y-3 rounded-[26px] border border-sr-line bg-sr-surface-2/80 p-7">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-sr-ink">
              Supported File Formats
            </h2>
            <p className="text-sm leading-relaxed text-sr-ink-2">
              Import individual files or local folders directly from your computer. All parsing and
              storage stays on your device.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {['MIDI (.mid, .midi)', 'MusicXML (.musicxml, .xml, .mxl)', 'ABC (.abc)', 'LilyPond (.ly)'].map(
                (label) => (
                  <span
                    key={label}
                    className="rounded-full border border-sr-line bg-sr-surface px-3 py-1 text-xs font-medium text-sr-ink"
                  >
                    {label}
                  </span>
                ),
              )}
            </div>
          </section>

          <section className="space-y-3 rounded-[26px] border border-sr-line bg-sr-surface-2/80 p-7">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-sr-ink">
              Keyboard Shortcuts
            </h2>
            <div className="divide-y divide-sr-line overflow-hidden rounded-2xl border border-sr-line bg-sr-surface">
              {SHORTCUTS.map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-sr-ink-2">{desc}</span>
                  <kbd className="rounded-md border border-sr-line-2 bg-sr-surface-2 px-2 py-0.5 font-mono text-xs font-medium text-sr-ink">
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
