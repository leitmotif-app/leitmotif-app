import { Tooltip } from '@/components'
import { PickInstrument } from '@/features/controls'
import { enabledInputIdsAtom } from '@/features/midi'
import { getSynthStub, InstrumentName } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import { ArrowLeft, KeyboardMusic, Metronome, StartRecord, StopRecord } from '@/icons'
import { ButtonWithTooltip } from '@/pages/play/components/TopBar'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { ChevronDown, ChevronUp, Settings } from 'lucide-react'
import React, { MouseEvent, useEffect, useRef, useState } from 'react'
import { TooltipTrigger } from 'react-aria-components'
import { Link } from 'react-router'

type TopBarProps = {
  isError: boolean
  isLoading: boolean
  isRecordingAudio: boolean
  isSettingsOpen: boolean
  value: InstrumentName
  onChange: (instrument: InstrumentName) => void
  onClickMidi: (e: MouseEvent<any>) => void
  onClickRecord: (e: MouseEvent<any>) => void
  onToggleSettings: () => void
}

type AccentMeter = 0 | 2 | 3 | 4 | 6
const ACCENT_CYCLE: AccentMeter[] = [4, 3, 2, 6, 0]
const ACCENT_LABELS: Record<AccentMeter, string> = {
  4: '1st · 4/4',
  3: '1st · 3/4',
  2: '1st · 2/4',
  6: '1st · 6/8',
  0: '1st · Off',
}

export default function TopBar({
  isError,
  isLoading,
  isRecordingAudio,
  isSettingsOpen,
  value,
  onChange,
  onClickMidi,
  onClickRecord,
  onToggleSettings,
}: TopBarProps) {
  const enabledInputIds = useAtomValue(enabledInputIdsAtom)
  const hasMidiConnected = enabledInputIds.size > 0
  const recordTooltip = isRecordingAudio ? 'Stop recording' : 'Start recording audio'
  const [autoHide, setAutoHide] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isMetronomeOpen, setMetronomeOpen] = useState(false)
  const metronomeRef = useRef<HTMLDivElement | null>(null)

  const [metronomeOn, setMetronomeOn] = useState(false)
  const [metronomeBpm, setMetronomeBpm] = useState(120)
  const [bpmInput, setBpmInput] = useState('120')
  const [metronomeSpeed, setMetronomeSpeed] = useState<0.5 | 1 | 2>(1)
  const [accentEvery, setAccentEvery] = useState<AccentMeter>(4)
  const [metronomeVolume, setMetronomeVolume] = useState(0.65)
  const metronomeSynth = useLazyStableRef(() => getSynthStub('woodblock', { metronome: true }))
  const beatRef = useRef(0)
  const holdTimeoutRef = useRef<number | null>(null)
  const holdIntervalRef = useRef<number | null>(null)

  const showControls = !autoHide || isHovered || isMetronomeOpen || isSettingsOpen || isRecordingAudio

  const stopBpmHold = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current)
      holdTimeoutRef.current = null
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current)
      holdIntervalRef.current = null
    }
  }

  const startBpmHold = (delta: number) => {
    stopBpmHold()
    const step = (amount: number) =>
      setMetronomeBpm((b) => Math.max(20, Math.min(300, b + amount)))
    step(delta)
    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        step(delta * 2)
      }, 40)
    }, 220)
  }

  useEffect(() => {
    setBpmInput(String(metronomeBpm))
  }, [metronomeBpm])

  useEffect(() => stopBpmHold, [])

  useEffect(() => {
    if (!isMetronomeOpen) return
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      if (metronomeRef.current && !metronomeRef.current.contains(e.target as Node)) {
        setMetronomeOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMetronomeOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [isMetronomeOpen])

  useEffect(() => {
    if (!metronomeOn) {
      beatRef.current = 0
      return
    }

    const playClick = () => {
      const isFirst = accentEvery > 0 && beatRef.current % accentEvery === 0
      beatRef.current++
      const vel = Math.round(metronomeVolume * 127)
      if (vel > 0) {
        metronomeSynth.playNote(isFirst ? 90 : 75, Math.max(1, Math.min(127, vel)))
      }
    }

    playClick()
    const effectiveBpm = Math.max(20, Math.min(300, metronomeBpm)) * metronomeSpeed
    const intervalMs = Math.max(100, Math.round((60 / effectiveBpm) * 1000))
    const id = window.setInterval(playClick, intervalMs)
    return () => window.clearInterval(id)
  }, [
    metronomeOn,
    metronomeBpm,
    metronomeSpeed,
    accentEvery,
    metronomeVolume,
    metronomeSynth,
  ])

  return (
    <>
      {/* Always-visible return button stays pinned in the exact top-left spot */}
      <div className="fixed top-3 left-4 z-30 flex items-center gap-3">
        <ButtonWithTooltip tooltip="Back">
          <Link
            to="/"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-sr-line bg-sr-surface-2/95 text-sr-ink shadow-sm backdrop-blur-md transition hover:bg-sr-surface-3"
          >
            <ArrowLeft size={16} />
          </Link>
        </ButtonWithTooltip>
        <span
          className={clsx(
            'text-sm font-semibold tracking-[-0.01em] text-sr-ink transition-opacity duration-200',
            showControls ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          Free Play
        </span>
      </div>

      {/* Hover trigger zone at top edge when bar is hidden */}
      <div
        className={clsx(
          'fixed top-0 left-0 right-0 z-20 transition-all duration-200',
          autoHide && !showControls ? 'h-5' : 'h-14',
        )}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div
          className={clsx(
            'flex h-14 w-full items-center border-b border-sr-line bg-sr-surface px-4 text-sr-ink transition-all duration-200 ease-out',
            showControls
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-full opacity-0',
          )}
        >
          <div className="ml-auto flex items-center gap-2">
            {/* Minimized Metronome button with popover */}
            <div ref={metronomeRef} className="relative">
              <button
                type="button"
                onClick={() => setMetronomeOpen((o) => !o)}
                title="Metronome controls"
                className={clsx(
                  'flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition',
                  metronomeOn
                    ? 'border-[#0a84ff]/40 bg-[#0a84ff] text-white shadow-sm'
                    : isMetronomeOpen
                      ? 'border-sr-line-2 bg-sr-surface-3 text-sr-ink'
                      : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
                )}
              >
                <Metronome size={13} />
                <span>{metronomeOn ? `${metronomeBpm}` : 'Metronome'}</span>
              </button>

              {isMetronomeOpen && (
                <div className="absolute right-0 z-50 mt-2 w-64 space-y-3 rounded-2xl border border-sr-line bg-sr-surface p-3.5 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-sr-ink">Metronome</span>
                    <button
                      type="button"
                      onClick={() => setMetronomeOn((m) => !m)}
                      className={clsx(
                        'cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition',
                        metronomeOn
                          ? 'bg-[#0a84ff] text-white'
                          : 'bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
                      )}
                    >
                      {metronomeOn ? 'Stop' : 'Start'}
                    </button>
                  </div>

                  {/* BPM row */}
                  <div className="flex items-center justify-between rounded-xl border border-sr-line bg-sr-surface-2 px-2 py-1.5">
                    <span className="pl-1 text-[11px] text-sr-ink-2">BPM</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease BPM"
                        onPointerDown={() => startBpmHold(-1)}
                        onPointerUp={stopBpmHold}
                        onPointerLeave={stopBpmHold}
                        onPointerCancel={stopBpmHold}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-xs text-sr-ink select-none transition hover:bg-sr-surface-3"
                      >
                        -
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Metronome BPM"
                        value={bpmInput}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 3)
                          setBpmInput(digits)
                          if (digits.length > 0) {
                            const parsed = Number(digits)
                            if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 300) {
                              setMetronomeBpm(parsed)
                            }
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number(bpmInput)
                          const clamped =
                            bpmInput.length > 0 && Number.isFinite(parsed)
                              ? Math.max(20, Math.min(300, parsed))
                              : metronomeBpm
                          setMetronomeBpm(clamped)
                          setBpmInput(String(clamped))
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            ;(e.currentTarget as HTMLInputElement).blur()
                          }
                        }}
                        className="w-11 bg-transparent text-center font-mono text-xs font-medium text-sr-ink outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase BPM"
                        onPointerDown={() => startBpmHold(1)}
                        onPointerUp={stopBpmHold}
                        onPointerLeave={stopBpmHold}
                        onPointerCancel={stopBpmHold}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-xs text-sr-ink select-none transition hover:bg-sr-surface-3"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Speed multiplier */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-sr-ink-2">Speed</span>
                    <div className="flex items-center rounded-full border border-sr-line bg-sr-surface-2 p-0.5">
                      {([0.5, 1, 2] as const).map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => setMetronomeSpeed(sp)}
                          className={clsx(
                            'cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition',
                            metronomeSpeed === sp
                              ? 'bg-sr-ink text-sr-surface shadow-xs'
                              : 'text-sr-ink-2 hover:text-sr-ink',
                          )}
                        >
                          {sp === 0.5 ? '1/2' : `${sp}x`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Accent & Volume */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccentEvery(
                          (cur) => ACCENT_CYCLE[(ACCENT_CYCLE.indexOf(cur) + 1) % ACCENT_CYCLE.length],
                        )
                      }
                      title="Cycle first-beat emphasis (4/4, 3/4, 2/4, 6/8, Off)"
                      className={clsx(
                        'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition',
                        accentEvery > 0
                          ? 'bg-[#0a84ff]/15 text-[#0a84ff] dark:text-[#38bdf8]'
                          : 'bg-sr-surface-2 text-sr-ink-2 hover:text-sr-ink',
                      )}
                    >
                      {ACCENT_LABELS[accentEvery]}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMetronomeVolume((v) => (v < 0.5 ? 0.65 : v < 0.85 ? 0.95 : 0.35))
                      }
                      title="Metronome volume"
                      className="cursor-pointer rounded-full bg-sr-surface-2 px-2.5 py-1 text-[11px] font-medium text-sr-ink-2 transition hover:bg-sr-surface-3 hover:text-sr-ink"
                    >
                      Vol: {metronomeVolume < 0.5 ? 'Low' : metronomeVolume < 0.85 ? 'Med' : 'High'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <RecordPillButton
              isRecording={isRecordingAudio}
              tooltip={recordTooltip}
              onClick={onClickRecord}
            />

            <TooltipTrigger delay={200}>
              <button
                type="button"
                onClick={onClickMidi}
                onMouseDown={(event) => event.preventDefault()}
                className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 px-3 text-xs font-medium text-sr-ink-2 transition hover:bg-sr-surface-3 hover:text-sr-ink"
              >
                {hasMidiConnected ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                ) : (
                  <KeyboardMusic className="h-3.5 w-3.5" />
                )}
                <span>MIDI</span>
              </button>
              <Tooltip>{hasMidiConnected ? 'MIDI connected' : 'Choose a MIDI device'}</Tooltip>
            </TooltipTrigger>

            <PickInstrument
              className="w-auto min-w-[165px]"
              isLoading={isLoading}
              errorMessage={isError ? 'Error loading instruments' : undefined}
              value={value}
              onChange={onChange}
            />

            <TooltipTrigger delay={400}>
              <button
                type="button"
                aria-label="Toggle settings"
                onClick={onToggleSettings}
                className={clsx(
                  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition',
                  isSettingsOpen
                    ? 'border-sr-line-2 bg-sr-surface-3 text-sr-ink'
                    : 'border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
                )}
              >
                <Settings className="h-4 w-4" />
              </button>
              <Tooltip placement="bottom" offset={10}>
                Settings
              </Tooltip>
            </TooltipTrigger>

            <TooltipTrigger delay={400}>
              <button
                type="button"
                aria-label={autoHide ? 'Pin top bar' : 'Auto-hide top bar'}
                onClick={() => {
                  setAutoHide((prev) => {
                    const next = !prev
                    if (next) setIsHovered(false)
                    return next
                  })
                }}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface-2 text-sr-ink-2 transition hover:bg-sr-surface-3 hover:text-sr-ink"
              >
                {autoHide ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </button>
              <Tooltip placement="bottom" offset={10}>
                {autoHide ? 'Pin top bar' : 'Auto-hide top bar'}
              </Tooltip>
            </TooltipTrigger>
          </div>
        </div>
      </div>

      {/* Spacer when bar is pinned so canvas starts right below it */}
      {!autoHide && <div className="h-14 shrink-0" />}
    </>
  )
}

type RecordPillButtonProps = {
  isRecording: boolean
  tooltip: string
  onClick: (e: MouseEvent<any>) => void
  className?: string
}

function RecordPillButton({ isRecording, tooltip, onClick, className }: RecordPillButtonProps) {
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    if (!isRecording) {
      setElapsedSec(0)
      return
    }
    const start = Date.now()
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000))
    }, 500)
    return () => window.clearInterval(id)
  }, [isRecording])

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0')
  const ss = String(elapsedSec % 60).padStart(2, '0')

  return (
    <TooltipTrigger>
      <button
        type="button"
        className={clsx(
          className,
          'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium transition',
          isRecording
            ? 'border border-rose-500/40 bg-rose-500/15 text-rose-500 hover:bg-rose-500/20'
            : 'border border-sr-line bg-sr-surface-2 text-sr-ink-2 hover:bg-sr-surface-3 hover:text-sr-ink',
        )}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
      >
        {isRecording ? (
          <StopRecord size={13} />
        ) : (
          <StartRecord size={13} className="text-red-500" />
        )}
        <span>{isRecording ? `Stop ${mm}:${ss}` : 'Record'}</span>
      </button>
      <Tooltip>{tooltip}</Tooltip>
    </TooltipTrigger>
  )
}
