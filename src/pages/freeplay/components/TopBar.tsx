import { Tooltip } from '@/components'
import { PickInstrument } from '@/features/controls'
import { InstrumentName } from '@/features/synth'
import { ArrowLeft, KeyboardMusic, StartRecord, StopRecord } from '@/icons'
import { ButtonWithTooltip } from '@/pages/play/components/TopBar'
import clsx from 'clsx'
import React, { MouseEvent } from 'react'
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

  return (
    <div className="relative z-10 h-14 w-screen border-b border-sr-line bg-sr-surface px-4 text-sr-ink">
      <div className="flex h-full items-center gap-3">
        <ButtonWithTooltip tooltip="Back">
          <Link to="/">
            <ArrowLeft size={20} />
          </Link>
        </ButtonWithTooltip>
        <span className="text-sm font-semibold tracking-[-0.01em] text-sr-ink">Free Play</span>
        <RecordPillButton
          className="ml-auto"
          isRecording={isRecordingAudio}
          tooltip={recordTooltip}
          onClick={onClickRecord}
        />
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
