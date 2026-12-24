import { Tooltip } from '@/components'
import { enabledInputIdsAtom } from '@/features/midi'
import { PIANO_ROLL_PALETTES } from '@/features/SongVisualization/handColors'
import {
  DEFAULT_PIANO_ROLL_OPTIONS,
  DEFAULT_PRACTICE_OPTIONS,
  DEFAULT_SCORE_OPTIONS,
} from '@/features/SongVisualization/utils'
import { getKeySignatures, KEY_SIGNATURE, NOTE_LABELS } from '@/features/theory'
import { useWhenClickedOutside } from '@/hooks'
import { ArrowLeft, KeyboardMusic } from '@/icons'
import {
  PianoRollOptions,
  PianoRollPaletteId,
  PianoStyle,
  PracticeOptions,
  ScoreCursorMode,
  ScoreMeasureNumbersMode,
  ScoreOptions,
  Song,
  SongConfig,
  VisualizationMode,
} from '@/types'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { ChevronDown, Moon, Pencil, Settings, Sun, Target } from 'lucide-react'
import React, { MouseEvent, PropsWithChildren, useEffect, useRef, useState } from 'react'
import { Button, TooltipTrigger } from 'react-aria-components'

type TopBarProps = {
  title?: string
  subtitle?: string
  song?: Song
  config: SongConfig
  onChangeConfig: (config: SongConfig) => void
  onClickBack: () => void
  onClickMidi: (e: MouseEvent<any>) => void
  onClickStats: (e: MouseEvent<any>) => void
  statsVisible: boolean
  isSettingsOpen: boolean
  onToggleSettings: () => void
  isEditMode?: boolean
  onToggleEditMode?: () => void
}

const MODE_ITEMS: Array<{ id: VisualizationMode; label: string }> = [
  { id: 'score', label: 'score' },
  { id: 'sheet', label: 'sheet hero' },
  { id: 'falling-notes', label: 'piano roll' },
]

export default function TopBar({
  onClickBack,
  title,
  song,
  config,
  onChangeConfig,
  onClickMidi,
  statsVisible,
  onClickStats,
  isSettingsOpen,
  onToggleSettings,
  isEditMode = false,
  onToggleEditMode,
}: TopBarProps) {
  const [modeOptionsOpen, setModeOptionsOpen] = useState(false)
  const [practiceOptionsOpen, setPracticeOptionsOpen] = useState(false)
  const [isDark, setIsDark] = useState(true)

  const modePopoverRef = useRef<HTMLDivElement>(null)
  const practicePopoverRef = useRef<HTMLDivElement>(null)
  const enabledInputIds = useAtomValue(enabledInputIdsAtom)
  const hasMidiConnected = enabledInputIds.size > 0

  useWhenClickedOutside(() => setModeOptionsOpen(false), modePopoverRef)
  useWhenClickedOutside(() => setPracticeOptionsOpen(false), practicePopoverRef)

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('leitmotif-theme') : null
    const dark = saved !== 'light'
    setIsDark(dark)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'

    const handleThemeSync = (e: Event) => {
      const theme = (e as CustomEvent<{ theme?: string }>).detail?.theme
      if (theme === 'dark' || theme === 'light') {
        setIsDark(theme === 'dark')
      }
    }
    window.addEventListener('leitmotif-theme-change', handleThemeSync)
    return () => window.removeEventListener('leitmotif-theme-change', handleThemeSync)
  }, [])

  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    try {
      localStorage.setItem('leitmotif-theme', next ? 'dark' : 'light')
    } catch {}
    window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
  }

  const scoreOptions: ScoreOptions = {
    ...DEFAULT_SCORE_OPTIONS,
    ...config.scoreOptions,
  }

  const practiceOptions: PracticeOptions = {
    ...DEFAULT_PRACTICE_OPTIONS,
    ...config.practiceOptions,
  }
  const pianoRollOptions: PianoRollOptions = {
    ...DEFAULT_PIANO_ROLL_OPTIONS,
    ...config.pianoRollOptions,
    customColors: {
      ...DEFAULT_PIANO_ROLL_OPTIONS.customColors!,
      ...config.pianoRollOptions?.customColors,
    },
  }
  const isDarkScore = Boolean(scoreOptions.darkScore)

  const updateScoreOptions = (patch: Partial<ScoreOptions>) => {
    onChangeConfig({
      ...config,
      scoreOptions: { ...scoreOptions, ...patch },
    })
  }

  const updatePianoRollOptions = (patch: Partial<PianoRollOptions>) => {
    onChangeConfig({
      ...config,
      pianoRollOptions: {
        ...pianoRollOptions,
        ...patch,
        customColors: {
          ...pianoRollOptions.customColors!,
          ...patch.customColors,
        },
      },
    })
  }

  const updatePracticeOptions = (patch: Partial<PracticeOptions>) => {
    onChangeConfig({
      ...config,
      practiceOptions: { ...practiceOptions, ...patch },
    })
  }

  const activeModeLabel =
    config.visualization === 'score'
      ? 'Score options'
      : config.visualization === 'sheet'
        ? 'Sheet hero options'
        : 'Piano roll options'

  return (
    <header className="border-sr-line bg-sr-surface text-sr-ink relative z-20 h-13 w-full border-b px-4">
      <div className="grid h-full grid-cols-[minmax(0,1fr)_auto_1fr] items-center gap-3">
        {/* Left cluster: Back + Title */}
        <div className="flex min-w-0 items-center gap-2.5">
          <ButtonWithTooltip tooltip="Back" onClick={onClickBack}>
            <ArrowLeft size={18} />
          </ButtonWithTooltip>
          {title && (
            <span
              className="text-sr-ink truncate text-[13px] font-semibold tracking-[-0.01em]"
              title={title}
            >
              {title}
            </span>
          )}
        </div>

        {/* Center cluster: Mode switcher + inline mode options popover */}
        <div className="relative" ref={modePopoverRef}>
          <div
            className={clsx(
              'border-sr-line bg-sr-surface-2 flex h-[30px] w-[308px] items-center border p-0.5 text-[11px] font-semibold transition-all',
              modeOptionsOpen ? 'rounded-t-2xl rounded-b-none' : 'rounded-full',
            )}
          >
            <div className="grid flex-1 grid-cols-3 gap-0.5">
              {MODE_ITEMS.map((item) => {
                const isActive = config.visualization === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onChangeConfig({ ...config, visualization: item.id })}
                    className={clsx(
                      'h-[24px] cursor-pointer rounded-full px-2 text-center transition-all duration-200',
                      isActive
                        ? 'bg-sr-surface text-sr-ink shadow-sm'
                        : 'text-sr-ink-2 hover:text-sr-ink',
                    )}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <TooltipTrigger delay={200}>
              <Button
                aria-label={activeModeLabel}
                aria-expanded={modeOptionsOpen}
                aria-controls="visualization-options"
                onPress={() => setModeOptionsOpen((prev) => !prev)}
                className={clsx(
                  'border-sr-line/60 text-sr-ink-2 hover:text-sr-ink ml-0.5 flex h-[24px] w-7 cursor-pointer items-center justify-center rounded-full border-l transition outline-none',
                  modeOptionsOpen && 'bg-sr-surface text-sr-ink',
                )}
              >
                <ChevronDown
                  className={clsx(
                    'h-3.5 w-3.5 transition-transform',
                    modeOptionsOpen && 'rotate-180',
                  )}
                />
              </Button>
              <Tooltip>{activeModeLabel}</Tooltip>
            </TooltipTrigger>
          </div>

          {modeOptionsOpen && (
            <div
              id="visualization-options"
              className="border-sr-line bg-sr-surface/95 text-sr-ink absolute top-full left-0 z-30 w-[308px] space-y-2.5 rounded-t-none rounded-b-2xl border border-t-0 px-3.5 py-3 text-xs shadow-xl backdrop-blur-md"
            >
              {config.visualization === 'score' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Cursor</span>
                    <div className="border-sr-line bg-sr-surface-2 flex rounded-md border p-0.5 text-[11px] font-medium">
                      {(
                        [
                          { id: 'continuous', label: 'Continuous' },
                          { id: 'snap', label: 'Snap to note' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateScoreOptions({ cursor: opt.id as ScoreCursorMode })}
                          className={clsx(
                            'cursor-pointer rounded-[4px] px-2 py-0.5 transition',
                            scoreOptions.cursor === opt.id
                              ? 'bg-sr-surface text-sr-ink shadow-xs'
                              : 'text-sr-ink-2 hover:text-sr-ink',
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Measure numbers</span>
                    <select
                      aria-label="Measure numbers"
                      value={scoreOptions.measureNumbers}
                      onChange={(e) =>
                        updateScoreOptions({
                          measureNumbers: e.target.value as ScoreMeasureNumbersMode,
                        })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="every">Every measure</option>
                      <option value="every-4th">Every 4th</option>
                      <option value="every-8th">Every 8th</option>
                      <option value="system-starts">System starts</option>
                      <option value="none">None</option>
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Emphasize sounding notes</span>
                    <input
                      type="checkbox"
                      checked={scoreOptions.emphasizeSoundingNotes}
                      onChange={(e) =>
                        updateScoreOptions({ emphasizeSoundingNotes: e.target.checked })
                      }
                      className="accent-sr-accent h-3.5 w-3.5"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Dark score</span>
                    <input
                      type="checkbox"
                      checked={isDarkScore}
                      onChange={(e) => updateScoreOptions({ darkScore: e.target.checked })}
                      className="accent-sr-accent h-3.5 w-3.5"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Note labels</span>
                    <select
                      aria-label="Note labels"
                      value={config.noteLabels}
                      onChange={(e) =>
                        onChangeConfig({ ...config, noteLabels: e.target.value as NOTE_LABELS })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="none">None</option>
                      <option value="alphabetical">Alphabetical</option>
                      <option value="fixed-do">Fixed Do</option>
                    </select>
                  </div>
                </>
              )}

              {config.visualization === 'sheet' && (
                <>
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Dark score</span>
                    <input
                      type="checkbox"
                      checked={isDarkScore}
                      onChange={(e) => updateScoreOptions({ darkScore: e.target.checked })}
                      className="accent-sr-accent h-3.5 w-3.5"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Note labels</span>
                    <select
                      aria-label="Note labels"
                      value={config.noteLabels}
                      onChange={(e) =>
                        onChangeConfig({ ...config, noteLabels: e.target.value as NOTE_LABELS })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="none">None</option>
                      <option value="alphabetical">Alphabetical</option>
                      <option value="fixed-do">Fixed Do</option>
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Colored notes</span>
                    <input
                      type="checkbox"
                      checked={config.coloredNotes}
                      onChange={(e) =>
                        onChangeConfig({ ...config, coloredNotes: e.target.checked })
                      }
                      className="accent-sr-accent h-3.5 w-3.5"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Key signature</span>
                    <select
                      aria-label="Key signature"
                      value={config.keySignature ?? song?.keySignature ?? 'unknown'}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          keySignature:
                            e.target.value === 'unknown'
                              ? undefined
                              : (e.target.value as KEY_SIGNATURE),
                        })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="unknown">Unknown</option>
                      {getKeySignatures().map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {config.visualization === 'falling-notes' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Piano style</span>
                    <select
                      aria-label="Piano style"
                      value={pianoRollOptions.pianoStyle}
                      onChange={(e) =>
                        updatePianoRollOptions({ pianoStyle: e.target.value as PianoStyle })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="studio">Studio</option>
                      <option value="classic">Classic</option>
                      <option value="minimal">Minimal flat</option>
                      <option value="midnight">Midnight dark</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Note colors</span>
                    <select
                      aria-label="Note colors"
                      value={pianoRollOptions.colorPreset}
                      onChange={(e) =>
                        updatePianoRollOptions({
                          colorPreset: e.target.value as PianoRollPaletteId,
                        })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      {Object.entries(PIANO_ROLL_PALETTES).map(([id, entry]) => (
                        <option key={id} value={id}>
                          {entry.label}
                        </option>
                      ))}
                      <option value="custom">Custom</option>
                    </select>
                  </div>
                  {pianoRollOptions.colorPreset === 'custom' && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="text-sr-ink-2 flex items-center gap-1.5">
                        <span>LH</span>
                        <input
                          type="color"
                          aria-label="Left hand note color"
                          value={pianoRollOptions.customColors?.left ?? '#f29b5c'}
                          onChange={(e) =>
                            updatePianoRollOptions({
                              colorPreset: 'custom',
                              customColors: {
                                right: pianoRollOptions.customColors?.right ?? '#68a4d8',
                                left: e.target.value,
                              },
                            })
                          }
                          className="border-sr-line-2 h-5 w-7 cursor-pointer rounded border bg-transparent"
                        />
                      </label>
                      <label className="text-sr-ink-2 flex items-center gap-1.5">
                        <span>RH</span>
                        <input
                          type="color"
                          aria-label="Right hand note color"
                          value={pianoRollOptions.customColors?.right ?? '#68a4d8'}
                          onChange={(e) =>
                            updatePianoRollOptions({
                              colorPreset: 'custom',
                              customColors: {
                                left: pianoRollOptions.customColors?.left ?? '#f29b5c',
                                right: e.target.value,
                              },
                            })
                          }
                          className="border-sr-line-2 h-5 w-7 cursor-pointer rounded border bg-transparent"
                        />
                      </label>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sr-ink-2 font-medium">Note labels</span>
                    <select
                      aria-label="Note labels"
                      value={config.noteLabels}
                      onChange={(e) =>
                        onChangeConfig({ ...config, noteLabels: e.target.value as NOTE_LABELS })
                      }
                      className="border-sr-line-2 bg-sr-surface text-sr-ink focus:border-sr-accent rounded border px-2 py-1 text-[11px] font-medium outline-none"
                    >
                      <option value="none">None</option>
                      <option value="alphabetical">Alphabetical</option>
                      <option value="fixed-do">Fixed Do</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right cluster: Practice pill + Song settings + MIDI + Theme */}
        <div className="flex items-center gap-1.5 justify-self-end">
          <div className="relative" ref={practicePopoverRef}>
            <div className="border-sr-line bg-sr-surface-2 flex h-[30px] items-center rounded-full border p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                aria-pressed={practiceOptions.enabled}
                onClick={() => updatePracticeOptions({ enabled: !practiceOptions.enabled })}
                className={clsx(
                  'flex h-[24px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 transition',
                  practiceOptions.enabled
                    ? 'bg-sr-surface text-sr-accent shadow-sm'
                    : 'text-sr-ink-2 hover:text-sr-ink',
                )}
              >
                <Target className="h-3.5 w-3.5" />
                <span>practice</span>
              </button>
              <button
                type="button"
                aria-label="Practice options"
                aria-expanded={practiceOptionsOpen}
                onClick={() => setPracticeOptionsOpen((prev) => !prev)}
                className={clsx(
                  'border-sr-line/60 text-sr-ink-2 hover:text-sr-ink ml-0.5 flex h-[24px] w-6 cursor-pointer items-center justify-center rounded-full border-l transition',
                  practiceOptionsOpen && 'bg-sr-surface text-sr-ink',
                )}
              >
                <ChevronDown
                  className={clsx(
                    'h-3.5 w-3.5 transition-transform',
                    practiceOptionsOpen && 'rotate-180',
                  )}
                />
              </button>
            </div>
            {practiceOptionsOpen && (
              <div className="border-sr-line bg-sr-surface/95 text-sr-ink absolute top-full right-0 z-30 mt-1.5 w-52 space-y-2.5 rounded-2xl border px-3.5 py-3 text-xs shadow-xl backdrop-blur-md">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Show floating stats</span>
                  <input
                    type="checkbox"
                    checked={statsVisible || practiceOptions.showFloatingStats}
                    onChange={(e) => {
                      updatePracticeOptions({ showFloatingStats: e.target.checked })
                      onClickStats(e as any)
                    }}
                    className="accent-sr-accent h-3.5 w-3.5"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Toast after each bar</span>
                  <input
                    type="checkbox"
                    checked={practiceOptions.toastAfterBar}
                    onChange={(e) => updatePracticeOptions({ toastAfterBar: e.target.checked })}
                    className="accent-sr-accent h-3.5 w-3.5"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Toast after each run</span>
                  <input
                    type="checkbox"
                    checked={practiceOptions.toastAfterRun}
                    onChange={(e) => updatePracticeOptions({ toastAfterRun: e.target.checked })}
                    className="accent-sr-accent h-3.5 w-3.5"
                  />
                </label>
              </div>
            )}
          </div>

          {config.visualization === 'score' && onToggleEditMode && (
            <TooltipTrigger delay={350}>
              <button
                type="button"
                aria-label={isEditMode ? 'Exit note editing' : 'Edit notes'}
                aria-pressed={isEditMode}
                onClick={onToggleEditMode}
                className={clsx(
                  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition active:scale-95',
                  isEditMode
                    ? 'border-[#0a84ff]/40 bg-[#0a84ff]/15 text-[#0a84ff]'
                    : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
                )}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <Tooltip placement="bottom" offset={10}>
                {isEditMode ? 'Exit note editing' : 'Edit notes'}
              </Tooltip>
            </TooltipTrigger>
          )}

          <TooltipTrigger delay={350}>
            <button
              type="button"
              onClick={onClickMidi}
              onMouseDown={(event) => event.preventDefault()}
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition active:scale-95"
            >
              {hasMidiConnected ? (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              ) : (
                <KeyboardMusic className="h-3.5 w-3.5" />
              )}
              <span>MIDI</span>
            </button>
            <Tooltip placement="bottom" offset={10}>
              {hasMidiConnected ? 'MIDI connected' : 'Choose a MIDI device'}
            </Tooltip>
          </TooltipTrigger>

          <TooltipTrigger delay={350}>
            <button
              type="button"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={toggleTheme}
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition active:scale-95"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Tooltip placement="bottom" offset={10}>
              {isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            </Tooltip>
          </TooltipTrigger>

          <TooltipTrigger delay={350}>
            <button
              type="button"
              aria-label="Song settings"
              aria-pressed={isSettingsOpen}
              onClick={onToggleSettings}
              className={clsx(
                'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition active:scale-95',
                isSettingsOpen
                  ? 'border-sr-line-2 bg-sr-surface-3 text-sr-ink'
                  : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
              )}
            >
              <Settings className="h-4 w-4" />
            </button>
            <Tooltip placement="bottom" offset={10}>
              Song settings
            </Tooltip>
          </TooltipTrigger>
        </div>
      </div>
    </header>
  )
}

type ButtonWithTooltipProps = PropsWithChildren<
  React.ComponentProps<typeof Button> & { tooltip: string; isActive?: boolean }
>

export function ButtonWithTooltip({
  tooltip,
  children,
  isActive,
  className,
  ...rest
}: ButtonWithTooltipProps) {
  return (
    <TooltipTrigger delay={200}>
      <Button
        {...rest}
        aria-label={rest['aria-label'] ?? tooltip}
        aria-pressed={typeof isActive === 'boolean' ? isActive : undefined}
        className={clsx(
          'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition outline-none active:scale-95',
          isActive
            ? 'bg-sr-surface-2 text-sr-accent'
            : 'text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
          className,
        )}
      >
        {children}
      </Button>
      <Tooltip>{tooltip}</Tooltip>
    </TooltipTrigger>
  )
}
