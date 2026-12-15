import { Slider, Tooltip } from '@/components'
import { PickInstrument } from '@/features/controls'
import { getSynthStub, InstrumentName } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import { ArrowLeft, KeyboardMusic, Metronome, StartRecord, StopRecord } from '@/icons'
import { ButtonWithTooltip } from '@/pages/play/components/TopBar'
import clsx from 'clsx'
import { ListMusic, Volume2, VolumeX } from 'lucide-react'
import React, { MouseEvent, useEffect, useRef, useState } from 'react'
import { TooltipTrigger } from 'react-aria-components'
import { Link } from 'react-router'

type TopBarProps = {
  isError: boolean
  isLoading: boolean
  isRecordingAudio: boolean
  replaysCount?: number
  value: InstrumentName
  onChange: (instrument: InstrumentName) => void
  volume: number
  onChangeVolume: (volume: number) => void
  onClickMidi: (e: MouseEvent<any>) => void
  onClickRecord: (e: MouseEvent<any>) => void
  onClickReplays: (e: MouseEvent<any>) => void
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
  replaysCount = 0,
  value,
  onChange,
  volume,
  onChangeVolume,
  onClickMidi,
  onClickRecord,
  onClickReplays,
}: TopBarProps) {
  const prevVolumeRef = useRef(1)
  const recordTooltip = isRecordingAudio ? 'Stop recording' : 'Start recording audio'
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
    <div className="relative z-10 flex h-14 w-screen items-center border-b border-sr-line bg-sr-surface/85 px-4 text-sr-ink backdrop-blur-xl">
      <div className="flex w-full items-center gap-3">
        <ButtonWithTooltip tooltip="Back">
          <Link
            to="/"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-sr-line bg-sr-surface-2 text-sr-ink transition hover:bg-sr-surface-3"
          >
            <ArrowLeft size={16} />
          </Link>
        </ButtonWithTooltip>
        <span className="text-sm font-semibold tracking-[-0.01em] text-sr-ink">Free Play</span>

        <div className="ml-auto flex items-center gap-2">
          {/* Clean iOS-pill Metronome Cluster */}
          <div className="hidden items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 p-1 sm:flex">
            <button
              type="button"
              onClick={() => setMetronomeOn((m) => !m)}
              title={metronomeOn ? 'Stop metronome' : 'Start metronome'}
              className={clsx(
                'flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition',
                metronomeOn
                  ? 'bg-[#0a84ff] text-white shadow-sm'
                  : 'text-sr-ink-2 hover:bg-sr-surface hover:text-sr-ink',
              )}
            >
              <Metronome size={13} />
              <span>{metronomeOn ? 'On' : 'Metronome'}</span>
            </button>

            <div className="flex items-center gap-0.5 rounded-full border border-sr-line bg-sr-surface px-1.5 py-0.5">
              <button
                type="button"
                aria-label="Decrease BPM"
                onPointerDown={() => startBpmHold(-1)}
                onPointerUp={stopBpmHold}
                onPointerLeave={stopBpmHold}
                onPointerCancel={stopBpmHold}
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-xs text-sr-ink-2 select-none transition hover:bg-sr-surface-2 hover:text-sr-ink"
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
                className="w-10 bg-transparent text-center font-mono text-xs font-medium text-sr-ink outline-none"
              />
              <button
                type="button"
                aria-label="Increase BPM"
                onPointerDown={() => startBpmHold(1)}
                onPointerUp={stopBpmHold}
                onPointerLeave={stopBpmHold}
                onPointerCancel={stopBpmHold}
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-xs text-sr-ink-2 select-none transition hover:bg-sr-surface-2 hover:text-sr-ink"
              >
                +
              </button>
              <span className="pr-1 font-mono text-[10px] text-sr-ink-3">BPM</span>
            </div>

            <div className="flex items-center rounded-full border border-sr-line bg-sr-surface p-0.5">
              {([0.5, 1, 2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setMetronomeSpeed(sp)}
                  className={clsx(
                    'cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition',
                    metronomeSpeed === sp
                      ? 'bg-sr-ink text-sr-surface shadow-xs'
                      : 'text-sr-ink-2 hover:text-sr-ink',
                  )}
                >
                  {sp === 0.5 ? '1/2' : `${sp}x`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setAccentEvery((cur) => ACCENT_CYCLE[(ACCENT_CYCLE.indexOf(cur) + 1) % ACCENT_CYCLE.length])
              }
              title="Cycle first-beat emphasis (4/4, 3/4, 2/4, 6/8, Off)"
              className={clsx(
                'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition',
                accentEvery > 0
                  ? 'bg-[#0a84ff]/15 text-[#0a84ff] dark:text-[#38bdf8]'
                  : 'text-sr-ink-2 hover:text-sr-ink',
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
              className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-sr-ink-2 transition hover:bg-sr-surface hover:text-sr-ink"
            >
              {metronomeVolume < 0.5 ? 'Low' : metronomeVolume < 0.85 ? 'Med' : 'High'}
            </button>
          </div>

          <RecordPillButton
            isRecording={isRecordingAudio}
            tooltip={recordTooltip}
            onClick={onClickRecord}
          />
          <PillActionButton
            tooltip="Open saved replays"
            onClick={onClickReplays}
            icon={<ListMusic className="h-4 w-4" />}
          >
            {replaysCount > 0 ? `Replays (${replaysCount})` : 'Replays'}
          </PillActionButton>
          <PillActionButton
            tooltip="Choose a MIDI device"
            onClick={onClickMidi}
            icon={<KeyboardMusic />}
          >
            MIDI
          </PillActionButton>

          <div
            className="flex h-8 items-center gap-2 rounded-full border border-sr-line bg-sr-surface-2 px-3"
            title={`Output volume: ${Math.round(volume * 100)}%`}
          >
            <button
              type="button"
              aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
              onClick={() => {
                if (volume === 0) {
                  onChangeVolume(prevVolumeRef.current > 0 ? prevVolumeRef.current : 1)
                } else {
                  prevVolumeRef.current = volume
                  onChangeVolume(0)
                }
              }}
              className="flex cursor-pointer items-center justify-center text-sr-ink-2 transition hover:text-sr-ink"
            >
              {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <div className="w-16">
              <Slider
                orientation="horizontal"
                min={0}
                max={1}
                step={0.01}
                value={[volume]}
                onValueChange={(val) => onChangeVolume(val[0])}
                className="h-2 w-full"
              />
            </div>
            <span className="w-8 text-right font-mono text-[11px] font-medium text-sr-ink-2 tabular-nums">
              {Math.round(volume * 100)}%
            </span>
          </div>

          <PickInstrument
            className="w-auto min-w-[165px]"
            isLoading={isLoading}
            errorMessage={isError ? 'Error loading instruments' : undefined}
            value={value}
            onChange={onChange}
          />
        </div>
      </div>
    </div>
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

type PillActionButtonProps = {
  tooltip: string
  onClick: (e: MouseEvent<any>) => void
  icon: React.ReactElement<{ className?: string }>
  children: React.ReactNode
  className?: string
}

function PillActionButton({ tooltip, onClick, icon, children, className }: PillActionButtonProps) {
  return (
    <TooltipTrigger>
      <button
        type="button"
        className={clsx(
          className,
          'flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 px-3 text-xs font-medium text-sr-ink-2 transition hover:bg-sr-surface-3 hover:text-sr-ink',
        )}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
      >
        {React.cloneElement(icon, {
          className: 'h-3.5 w-3.5',
        })}
        <span>{children}</span>
      </button>
      <Tooltip>{tooltip}</Tooltip>
    </TooltipTrigger>
  )
}
