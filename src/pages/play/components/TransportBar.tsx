import { Popover, Slider, Tooltip } from '@/components'
import { useSongScrubTimes } from '@/features/controls'
import { usePlayer } from '@/features/player'
import { useWhenClickedOutside } from '@/hooks'
import { Check, Gauge, Hourglass, Metronome, Pause, Play, Repeat, SkipBack, Volume2 } from '@/icons'
import { SongConfig } from '@/types'
import { round } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { ChevronDown, Timer } from 'lucide-react'
import React, { useRef, useState } from 'react'
import { Button, Menu, MenuItem, MenuTrigger, TooltipTrigger } from 'react-aria-components'
import { getSpeedPresetOptions } from './speedPresets'

type TransportBarProps = {
  isPlaying: boolean
  isLoading: boolean
  onTogglePlaying: () => void
  onClickRestart: () => void
  isLooping: boolean
  onToggleLoop: () => void
  isWaiting: boolean
  onToggleWaiting: () => void
  isMetronomeOn: boolean
  onToggleMetronome: () => void
  isCountdownOn: boolean
  onToggleCountdown: () => void
  handsMode: 'both' | 'left' | 'right'
  onChangeHands: (mode: 'both' | 'left' | 'right') => void
  metronome: SongConfig['metronome']
  onChangeMetronome: (patch: Partial<SongConfig['metronome']>) => void
}

const METRONOME_SPEEDS = [0.25, 0.5, 1, 2, 4]

export default function TransportBar({
  isPlaying,
  isLoading,
  onTogglePlaying,
  onClickRestart,
  isLooping,
  onToggleLoop,
  isWaiting,
  onToggleWaiting,
  isMetronomeOn,
  onToggleMetronome,
  isCountdownOn,
  onToggleCountdown,
  handsMode,
  onChangeHands,
  metronome,
  onChangeMetronome,
}: TransportBarProps) {
  const player = usePlayer()
  const { currentTime, duration } = useSongScrubTimes()
  const bpmModifier = useAtomValue(player.getBpmModifier())
  const bpm = useAtomValue(player.getBpm())
  const volume = useAtomValue(player.volume)
  const measure = player.getMeasureForTime(player.getTime())?.number ?? 1
  const isBpmModified = Math.abs(bpmModifier - 1) > 0.001

  const [metronomeMenuOpen, setMetronomeMenuOpen] = useState(false)
  const [customSpeedInput, setCustomSpeedInput] = useState('')
  const [customSpeedUnit, setCustomSpeedUnit] = useState<'%' | 'bpm'>('%')
  const metronomeRef = useRef<HTMLDivElement>(null)
  useWhenClickedOutside(() => setMetronomeMenuOpen(false), metronomeRef)

  const applyCustomSpeed = () => {
    const num = Number(customSpeedInput.trim())
    if (!Number.isFinite(num) || num <= 0) return
    if (customSpeedUnit === '%') {
      player.setBpmModifier(Math.max(0.1, Math.min(3, num / 100)))
    } else if (baseBpm > 0) {
      player.setBpmModifier(Math.max(0.1, Math.min(3, num / baseBpm)))
    }
    setCustomSpeedInput('')
  }

  const speedOptions = getSpeedPresetOptions(bpmModifier)
  const baseBpm = bpmModifier > 0 ? bpm / bpmModifier : bpm

  return (
    <div className="border-sr-line/60 text-sr-ink flex h-12 items-center justify-between border-t px-3.5">
      {/* Left group: Restart, Play/Pause circle, Volume */}
      <div className="flex items-center gap-3">
        <TooltipTrigger delay={200}>
          <Button
            aria-label="Restart"
            className="text-sr-ink-2 hover:text-sr-ink cursor-pointer transition outline-none"
            onPress={onClickRestart}
            onMouseDown={(event) => event.preventDefault()}
          >
            <SkipBack className="h-5 w-5" />
          </Button>
          <Tooltip>Restart</Tooltip>
        </TooltipTrigger>
        <Button
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="bg-sr-ink text-sr-surface flex h-10 w-10 cursor-pointer items-center justify-center rounded-full shadow-sm transition outline-none hover:opacity-90 active:scale-95"
          onPress={onTogglePlaying}
          onMouseDown={(event) => event.preventDefault()}
        >
          {isLoading ? (
            <div className="border-sr-surface/70 h-4 w-4 animate-spin rounded-full border-2 border-t-transparent" />
          ) : isPlaying ? (
            <Pause className="h-5 w-5" />
          ) : (
            <Play className="ml-0.5 h-5 w-5" />
          )}
        </Button>
        <div className="flex items-center gap-2 pl-1">
          <Volume2 className="text-sr-ink-2 h-4 w-4" />
          <div className="w-16 md:w-20 lg:w-24">
            <Slider
              orientation="horizontal"
              min={0}
              max={1}
              step={0.01}
              value={[volume]}
              onValueChange={(val) => player.setVolume(val[0])}
              className="h-2 w-full"
            />
          </div>
        </div>
      </div>

      {/* Right group: Time/Measure, Hands, Metronome, Wait, Countdown, Loop, Speed */}
      <div className="flex items-center gap-2 md:gap-4">
        <div className="flex flex-col items-end select-none">
          <div className="flex items-baseline gap-1 font-mono select-none">
            <span className="text-sr-ink text-sm font-semibold select-none">{currentTime}</span>
            <span className="text-sr-ink-2 text-[11px] select-none">/ {duration}</span>
          </div>
          <span className="text-sr-ink-2 text-[10px] font-semibold tracking-wider uppercase select-none">
            Measure {measure}
          </span>
        </div>

        <div className="bg-sr-line hidden h-6 w-px md:block" />

        {/* Hand switcher */}
        <div className="border-sr-line bg-sr-surface-2 hidden h-[26px] w-[156px] grid-cols-3 rounded-full border p-0.5 text-[10px] font-semibold uppercase md:grid">
          {(['both', 'left', 'right'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={handsMode === mode}
              onClick={() => onChangeHands(mode)}
              className={clsx(
                'cursor-pointer rounded-full transition',
                handsMode === mode
                  ? 'bg-sr-surface text-sr-ink shadow-xs'
                  : 'text-sr-ink-2 hover:text-sr-ink',
              )}
            >
              {mode}
            </button>
          ))}
        </div>

        {/* Practice toggles */}
        <div className="hidden items-center gap-1.5 lg:flex">
          {/* Metronome + popover */}
          <div className="relative flex items-center" ref={metronomeRef}>
            <TooltipTrigger delay={200}>
              <Button
                aria-label="Metronome"
                aria-pressed={isMetronomeOn}
                onPress={onToggleMetronome}
                onMouseDown={(event) => event.preventDefault()}
                className={clsx(
                  'flex h-[26px] cursor-pointer items-center justify-center rounded-l-full border px-2.5 text-xs font-medium transition outline-none',
                  isMetronomeOn
                    ? 'border-sr-accent bg-sr-accent/10 text-sr-accent'
                    : 'border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
                )}
              >
                <Metronome className="h-3.5 w-3.5" />
              </Button>
              <Tooltip>Metronome</Tooltip>
            </TooltipTrigger>
            <TooltipTrigger delay={200}>
              <Button
                aria-label="Metronome settings"
                aria-expanded={metronomeMenuOpen}
                onPress={() => setMetronomeMenuOpen((prev) => !prev)}
                className={clsx(
                  '-ml-px flex h-[26px] w-5 cursor-pointer items-center justify-center rounded-r-full border text-xs transition outline-none',
                  isMetronomeOn
                    ? 'border-sr-accent bg-sr-accent/10 text-sr-accent'
                    : 'border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
                )}
              >
                <ChevronDown className="h-3 w-3" />
              </Button>
              <Tooltip>Metronome settings</Tooltip>
            </TooltipTrigger>

            {metronomeMenuOpen && (
              <div className="border-sr-line bg-sr-surface text-sr-ink absolute right-0 bottom-full z-30 mb-2 w-56 space-y-2.5 rounded-md border p-3 text-xs shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Volume</span>
                  <div className="border-sr-line bg-sr-surface-2 flex rounded-md border p-0.5 text-[10px] font-semibold uppercase">
                    {(
                      [
                        { label: 'low', val: 0.35 },
                        { label: 'med', val: 0.65 },
                        { label: 'high', val: 0.95 },
                      ] as const
                    ).map((opt) => {
                      const active =
                        (opt.label === 'high' && metronome.volume >= 0.85) ||
                        (opt.label === 'med' &&
                          metronome.volume >= 0.5 &&
                          metronome.volume < 0.85) ||
                        (opt.label === 'low' && metronome.volume < 0.5)
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onChangeMetronome({ volume: opt.val })}
                          className={clsx(
                            'cursor-pointer rounded-[4px] px-2 py-0.5 transition',
                            active
                              ? 'bg-sr-surface text-sr-ink shadow-xs'
                              : 'text-sr-ink-2 hover:text-sr-ink',
                          )}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Speed</span>
                  <select
                    aria-label="Metronome speed"
                    value={metronome.speed}
                    onChange={(e) => onChangeMetronome({ speed: Number(e.target.value) })}
                    className="border-sr-line-2 bg-sr-surface text-sr-ink rounded border px-2 py-0.5 text-[11px] font-medium outline-none"
                  >
                    {METRONOME_SPEEDS.map((s) => (
                      <option key={s} value={s}>
                        {s === 0.25 ? '1/4×' : s === 0.5 ? '1/2×' : `${s}×`}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="text-sr-ink-2 font-medium">Emphasize first beat</span>
                  <input
                    type="checkbox"
                    checked={metronome.emphasizeFirst}
                    onChange={(e) => onChangeMetronome({ emphasizeFirst: e.target.checked })}
                    className="accent-sr-accent h-3.5 w-3.5"
                  />
                </label>
              </div>
            )}
          </div>

          <TogglePill
            isActive={isWaiting}
            label="Wait mode"
            icon={<Hourglass />}
            content="Wait"
            onPress={onToggleWaiting}
          />
          <TogglePill
            isActive={isCountdownOn}
            label="Countdown"
            icon={<Timer />}
            content="Countdown"
            onPress={onToggleCountdown}
          />
          <TogglePill
            isActive={isLooping}
            label="Loop section"
            icon={<Repeat />}
            content="Loop"
            onPress={onToggleLoop}
          />
        </div>

        <div className="bg-sr-line h-6 w-px" />

        {/* Playback speed */}
        <MenuTrigger>
          <TooltipTrigger delay={200}>
            <Button
              aria-label="Playback speed"
              className={clsx(
                'flex h-[26px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition outline-none',
                isBpmModified
                  ? 'border-sr-accent bg-sr-accent/10 text-sr-accent'
                  : 'border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
              )}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{round(bpmModifier * 100)}%</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </Button>
            <Tooltip>Playback speed</Tooltip>
          </TooltipTrigger>
          <Popover
            placement="top"
            className="border-sr-line bg-sr-surface min-w-[140px] rounded-md border p-1 text-sm shadow-lg"
          >
            <Menu
              className="outline-none"
              onAction={(key) => {
                const option = speedOptions.find((entry) => entry.id === key)
                if (!option) return
                player.setBpmModifier(option.value)
              }}
            >
              {speedOptions.map((option) => {
                const isSelected = Math.abs(option.value - bpmModifier) < 0.001
                const approxBpm = Math.round(baseBpm * option.value)
                return (
                  <MenuItem
                    id={option.id}
                    key={option.id}
                    className={clsx(
                      'text-sr-ink flex cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-1.5 text-xs font-medium transition outline-none',
                      'data-[focused]:bg-sr-surface-2',
                      isSelected && 'bg-sr-surface-2 text-sr-accent',
                    )}
                  >
                    <span>
                      {option.label} <span className="text-sr-ink-2">({approxBpm} BPM)</span>
                    </span>
                    {isSelected && <Check className="text-sr-accent h-3.5 w-3.5" />}
                  </MenuItem>
                )
              })}
            </Menu>
            <div className="border-sr-line/60 mt-1 flex items-center gap-1 border-t px-1.5 pt-1.5 pb-1">
              <input
                type="number"
                min={1}
                placeholder={customSpeedUnit === '%' ? 'e.g. 75' : `e.g. ${Math.round(baseBpm)}`}
                value={customSpeedInput}
                onChange={(e) => setCustomSpeedInput(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') applyCustomSpeed()
                }}
                className="border-sr-line-2 bg-sr-surface-2 text-sr-ink focus:border-sr-accent w-20 rounded border px-2 py-1 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setCustomSpeedUnit((u) => (u === '%' ? 'bpm' : '%'))}
                className="border-sr-line-2 bg-sr-surface-2 text-sr-ink-2 hover:text-sr-ink cursor-pointer rounded border px-2 py-1 text-[11px] font-semibold"
              >
                {customSpeedUnit === '%' ? '%' : 'BPM'}
              </button>
              <button
                type="button"
                onClick={applyCustomSpeed}
                className="bg-sr-ink text-sr-surface cursor-pointer rounded px-2 py-1 text-[11px] font-semibold hover:opacity-90"
              >
                Set
              </button>
            </div>
          </Popover>
        </MenuTrigger>
      </div>
    </div>
  )
}

type TogglePillProps = {
  isActive: boolean
  label: string
  icon: React.ReactElement<{ className: string }>
  content?: React.ReactNode
  onPress: () => void
}

function TogglePill({ isActive, label, icon, content, onPress }: TogglePillProps) {
  return (
    <TooltipTrigger delay={200}>
      <Button
        aria-label={label}
        aria-pressed={isActive}
        className={clsx(
          'flex h-[26px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition outline-none active:scale-95',
          isActive
            ? 'border-sr-accent bg-sr-accent/10 text-sr-accent'
            : 'border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
        )}
        onPress={onPress}
        onMouseDown={(event) => event.preventDefault()}
      >
        {React.cloneElement(icon, {
          className: 'h-3.5 w-3.5',
        })}
        {content}
      </Button>
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  )
}
