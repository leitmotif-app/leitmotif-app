import { Tooltip } from '@/components'
import { PickInstrument } from '@/features/controls'
import { getSynthStub, InstrumentName } from '@/features/synth'
import { useLazyStableRef } from '@/hooks'
import { ArrowLeft, KeyboardMusic, Metronome, StartRecord, StopRecord } from '@/icons'
import { ButtonWithTooltip } from '@/pages/play/components/TopBar'
import clsx from 'clsx'
import React, { MouseEvent, useEffect, useRef, useState } from 'react'
import { TooltipTrigger } from 'react-aria-components'
import { Link } from 'react-router'

type TopBarProps = {
  isError: boolean
  isLoading: boolean
  isRecordingAudio: boolean
  value: InstrumentName
  onChange: (instrument: InstrumentName) => void
  onClickMidi: (e: MouseEvent<any>) => void
  onClickRecord: (e: MouseEvent<any>) => void
}

export default function TopBar({
  isError,
  isLoading,
  isRecordingAudio,
  value,
  onChange,
  onClickMidi,
  onClickRecord,
}: TopBarProps) {
  const recordTooltip = isRecordingAudio ? 'Stop recording' : 'Start recording audio'
  const [metronomeOn, setMetronomeOn] = useState(false)
  const [metronomeBpm, setMetronomeBpm] = useState(120)
  const [metronomeSpeed, setMetronomeSpeed] = useState<0.5 | 1 | 2>(1)
  const [accentFirst, setAccentFirst] = useState(true)
  const [metronomeVolume, setMetronomeVolume] = useState(0.65)
  const metronomeSynth = useLazyStableRef(() => getSynthStub('woodblock', { metronome: true }))
  const metronomeAccentedSynth = useLazyStableRef(() =>
    getSynthStub('agogo', { metronome: true }),
  )
  const beatRef = useRef(0)

  useEffect(() => {
    if (!metronomeOn) {
      beatRef.current = 0
      return
    }

    const playClick = () => {
      const isFirst = accentFirst && beatRef.current % 4 === 0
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
    accentFirst,
    metronomeVolume,
    metronomeSynth,
  ])

  return (
    <div className="relative z-10 h-14 w-screen border-b border-sr-line bg-sr-surface px-4 text-sr-ink">
      <div className="flex h-full items-center gap-3">
        <ButtonWithTooltip tooltip="Back">
          <Link to="/">
            <ArrowLeft size={20} />
          </Link>
        </ButtonWithTooltip>
        <span className="text-sm font-semibold tracking-[-0.01em] text-sr-ink">Free Play</span>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-sr-line-2 bg-sr-surface-2 px-2 py-1">
            <button
              type="button"
              onClick={() => setMetronomeOn((m) => !m)}
              title={metronomeOn ? 'Stop metronome' : 'Start metronome'}
              className={clsx(
                'flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition',
                metronomeOn
                  ? 'bg-sr-accent text-white'
                  : 'text-sr-ink-2 hover:text-sr-ink',
              )}
            >
              <Metronome size={14} />
              <span>{metronomeOn ? 'On' : 'Metronome'}</span>
            </button>
            <input
              type="number"
              aria-label="Metronome BPM"
              min={20}
              max={300}
              value={metronomeBpm}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (Number.isFinite(v)) setMetronomeBpm(v)
              }}
              className="w-12 rounded bg-transparent text-center font-mono text-xs text-sr-ink outline-none"
            />
            <span className="pr-1 font-mono text-[10px] text-sr-ink-2">BPM</span>
            <div className="flex items-center gap-0.5 border-l border-sr-line-2 pl-1.5">
              {([0.5, 1, 2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setMetronomeSpeed(sp)}
                  className={clsx(
                    'cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold transition',
                    metronomeSpeed === sp
                      ? 'bg-sr-ink text-sr-surface'
                      : 'text-sr-ink-2 hover:text-sr-ink',
                  )}
                >
                  {sp === 0.5 ? '1/2' : `${sp}x`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAccentFirst((a) => !a)}
              title="Emphasize beat 1"
              className={clsx(
                'cursor-pointer rounded border-l border-sr-line-2 px-2 py-0.5 text-[10px] font-semibold transition',
                accentFirst ? 'text-sr-accent' : 'text-sr-ink-2 hover:text-sr-ink',
              )}
            >
              1st
            </button>
            <button
              type="button"
              onClick={() =>
                setMetronomeVolume((v) => (v < 0.5 ? 0.65 : v < 0.85 ? 0.95 : 0.35))
              }
              title="Metronome volume"
              className="cursor-pointer rounded border-l border-sr-line-2 px-1.5 py-0.5 text-[10px] font-semibold text-sr-ink-2 hover:text-sr-ink"
            >
              {metronomeVolume < 0.5 ? 'low' : metronomeVolume < 0.85 ? 'med' : 'high'}
            </button>
          </div>
          <RecordPillButton
            isRecording={isRecordingAudio}
            tooltip={recordTooltip}
            onClick={onClickRecord}
          />
        </div>
        <PillActionButton
          tooltip="Choose a MIDI device"
          onClick={onClickMidi}
          icon={<KeyboardMusic />}
        >
          MIDI
        </PillActionButton>
        <PickInstrument
          className="w-auto min-w-[160px]"
          isLoading={isLoading}
          errorMessage={isError ? 'Error loading instruments' : undefined}
          value={value}
          onChange={onChange}
        />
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
  return (
    <TooltipTrigger>
      <button
        type="button"
        className={clsx(
          className,
          'flex h-8 items-center gap-2 rounded px-3 text-sm font-medium transition',
          isRecording
            ? 'border border-rose-500/40 bg-rose-500/15 text-rose-500 hover:bg-rose-500/20'
            : 'border border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
        )}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
      >
        {isRecording ? (
          <StopRecord size={14} />
        ) : (
          <StartRecord size={14} className="text-red-500" />
        )}
        <span>Record</span>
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
          'flex h-8 items-center gap-2 rounded px-3 text-sm font-medium text-gray-300 transition',
          'border border-transparent bg-[#1e2028] hover:bg-[#232633]',
        )}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
      >
        {React.cloneElement(icon, {
          className: 'h-4 w-4 text-gray-300',
        })}
        <span>{children}</span>
      </button>
      <Tooltip>{tooltip}</Tooltip>
    </TooltipTrigger>
  )
}
