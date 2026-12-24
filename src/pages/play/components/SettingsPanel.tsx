import { Select, Tooltip } from '@/components'
import { SelectItem } from '@/components/Select'
import { PickInstrument } from '@/features/controls'
import midiState from '@/features/midi'
import { Player, usePlayer } from '@/features/player'
import { PIANO_ROLL_PALETTES, resolveHandColors } from '@/features/SongVisualization/handColors'
import {
  DEFAULT_PIANO_ROLL_OPTIONS,
  DEFAULT_SCORE_OPTIONS,
  getDefaultSongSettings,
} from '@/features/SongVisualization/utils'
import { gmInstruments, InstrumentName } from '@/features/synth'
import { getKeySignatures, KEY_SIGNATURE, NOTE_LABELS } from '@/features/theory'
import { useOnUnmount } from '@/hooks'
import {
  PianoRollOptions,
  PianoRollPaletteId,
  PianoStyle,
  ScoreCursorMode,
  ScoreMeasureNumbersMode,
  ScoreOptions,
  Song,
  SongConfig,
  VisualizationMode,
} from '@/types'
import clsx from 'clsx'
import { getDefaultStore, useAtomValue } from 'jotai'
import {
  AudioWaveform,
  ChevronDown,
  Key,
  ListMusic,
  Monitor,
  Pause,
  Play,
  SlidersHorizontal,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { PropsWithChildren, useMemo, useState } from 'react'
import { Switch as AriaSwitch, TooltipTrigger } from 'react-aria-components'

type SidebarProps = {
  onChange: (settings: SongConfig) => void
  config: SongConfig
  song?: Song
  onClose?: () => void
  isLooping: boolean
  onLoopToggled: (b: boolean) => void
}

const TRANSPOSE_OPTIONS = Array.from({ length: 25 }, (_, index) => index - 12).map((value) => ({
  id: value.toString(),
  name: value === 0 ? '0' : value > 0 ? `+${value}` : value.toString(),
}))

const PIANO_STYLE_ITEMS: Array<{ id: PianoStyle; name: string }> = [
  { id: 'studio', name: 'Studio' },
  { id: 'classic', name: 'Classic' },
  { id: 'minimal', name: 'Minimal flat' },
  { id: 'midnight', name: 'Midnight dark' },
]

const PIANO_PALETTE_ITEMS: Array<{ id: PianoRollPaletteId; name: string }> = [
  ...Object.entries(PIANO_ROLL_PALETTES).map(([id, entry]) => ({
    id: id as PianoRollPaletteId,
    name: entry.label,
  })),
  { id: 'custom', name: 'Custom' },
]

const miniPlayer = new Player(getDefaultStore())

export default function SettingsPanel(props: SidebarProps) {
  const { visualization, noteLabels, coloredNotes, keySignature, transpose } = props.config
  const { onClose } = props
  const player = usePlayer()
  const [playingTrack, setPlayingTrack] = useState<number | null>(null)
  const miniPlayerState = useAtomValue(miniPlayer.state, { store: getDefaultStore() })
  const miniPlayerIsPlaying = miniPlayerState === 'Playing' || miniPlayerState === 'CountingDown'

  const defaultSongSettings = getDefaultSongSettings(props.song)
  const scoreOptions: ScoreOptions = {
    ...DEFAULT_SCORE_OPTIONS,
    ...props.config.scoreOptions,
  }
  const pianoRollOptions: PianoRollOptions = {
    ...DEFAULT_PIANO_ROLL_OPTIONS,
    ...props.config.pianoRollOptions,
    customColors: {
      ...DEFAULT_PIANO_ROLL_OPTIONS.customColors!,
      ...props.config.pianoRollOptions?.customColors,
    },
  }
  const activeHandColors = resolveHandColors(pianoRollOptions)

  const updateScoreOptions = (patch: Partial<ScoreOptions>) => {
    props.onChange({
      ...props.config,
      scoreOptions: {
        ...scoreOptions,
        ...patch,
      },
    })
  }
  const updatePianoRollOptions = (patch: Partial<PianoRollOptions>) => {
    props.onChange({
      ...props.config,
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
  const metronomeConfig = props.config.metronome ?? defaultSongSettings.metronome

  useOnUnmount(() => miniPlayer.stop())

  const trackCount = useMemo(() => {
    if (props.song?.tracks) {
      return Object.keys(props.song.tracks).length
    }
    return Object.keys(props.config.tracks ?? {}).length
  }, [props.song, props.config.tracks])
  const trackEntries = useMemo(() => {
    return Object.entries(props.config.tracks)
      .map(([id, track]) => ({ id: Number(id), track }))
      .sort((a, b) => a.id - b.id)
  }, [props.config.tracks])

  const handleVisualization = (visualization: VisualizationMode) => {
    props.onChange({ ...props.config, visualization })
  }

  const handleNoteLabels = (noteLabels: NOTE_LABELS) => {
    props.onChange({ ...props.config, noteLabels })
  }

  const handleColoredNotes = () => {
    props.onChange({ ...props.config, coloredNotes: !coloredNotes })
  }

  const handleKeySignature = (keySignature: KEY_SIGNATURE) => {
    props.onChange({ ...props.config, keySignature })
  }

  const handleKeySignatureSelection = (key: string) => {
    if (key === 'unknown') {
      props.onChange({ ...props.config, keySignature: undefined })
      return
    }
    handleKeySignature(key as KEY_SIGNATURE)
  }

  const resetToDefaults = () => {
    const defaults = getDefaultSongSettings(props.song)
    props.onChange(defaults)

    Object.keys(defaults.tracks).forEach((id) => {
      const trackSound = defaults.tracks[+id]?.sound
      player.setTrackVolume(+id, trackSound === false ? 0 : 1)
    })
  }

  const updateTrack = (trackId: number, track: SongConfig['tracks'][number]) => {
    props.onChange({
      ...props.config,
      tracks: { ...props.config.tracks, [trackId]: track },
    })
  }

  const handleSelectHand = (trackId: number, hand: 'left' | 'right' | 'none') => {
    const current = props.config.tracks[trackId]
    if (!current) {
      return
    }
    updateTrack(trackId, { ...current, hand: current.hand === hand ? 'none' : hand })
  }

  const handleSelectInstrument = (trackId: number, instrument: InstrumentName) => {
    const current = props.config.tracks[trackId]
    if (!current) {
      return
    }
    player.setTrackInstrument(trackId, instrument)
    updateTrack(trackId, { ...current, instrument })
    const program = gmInstruments.indexOf(instrument)
    if (program >= 0) {
      midiState.sendProgramChangeOutput(program)
    }
  }

  const handleSelectAllInstruments = (instrument: InstrumentName) => {
    const nextTracks = { ...props.config.tracks }
    for (const key of Object.keys(nextTracks)) {
      const trackId = Number(key)
      player.setTrackInstrument(trackId, instrument)
      nextTracks[trackId] = { ...nextTracks[trackId], instrument }
    }
    props.onChange({ ...props.config, tracks: nextTracks })
    const program = gmInstruments.indexOf(instrument)
    if (program >= 0) {
      midiState.sendProgramChangeOutput(program)
    }
  }

  const handleToggleTrackSound = (trackId: number, enabled: boolean) => {
    const current = props.config.tracks[trackId]
    if (!current) {
      return
    }
    player.setTrackVolume(trackId, enabled ? 1 : 0)
    updateTrack(trackId, { ...current, sound: enabled })
  }

  const playTrack = async (trackId: number) => {
    if (!props.song) {
      return
    }
    const songConfig: SongConfig = {
      ...props.config,
      waiting: false,
      countdownEnabled: false,
      metronome: { ...metronomeConfig, enabled: false },
    }
    await miniPlayer.setSong(props.song, songConfig)
    setPlayingTrack(trackId)
    Object.keys(props.song.tracks).forEach((id) =>
      miniPlayer.setTrackVolume(+id, trackId === +id ? 1 : 0),
    )
    const firstNote = props.song.notes.find((note) => note.track === trackId)
    if (firstNote) {
      miniPlayer.seek(firstNote.time)
      miniPlayer.play()
    }
  }

  const stopMiniPlayer = () => {
    setPlayingTrack(null)
    miniPlayer.stop()
  }

  const handlePlayTrackChange = (trackId: number) => {
    const isPlaying = miniPlayerIsPlaying && playingTrack === trackId
    if (isPlaying) {
      stopMiniPlayer()
    } else {
      playTrack(trackId)
    }
  }

  return (
    <div className="flex h-full w-full flex-col text-white">
      <div className="flex items-center justify-between border-b border-[#2b2a33] px-4 py-3">
        <h2 className="text-base font-semibold tracking-tight">Settings</h2>
        <button
          type="button"
          className="flex size-8 items-center justify-center rounded-full text-gray-400 transition hover:bg-white/10 hover:text-white"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto pt-0">
        <Section title="Playback" icon={<AudioWaveform className="h-4 w-4 text-sky-400" />}>
          <SettingRow
            icon={<Key className="h-4 w-4" />}
            title="Transpose"
            subtitle="Shift semitones"
          >
            <Select
              aria-label="Transpose"
              className="w-16"
              size="sm"
              selectedKey={(transpose ?? 0).toString()}
              onSelectionChange={(key) => {
                props.onChange({ ...props.config, transpose: Number(key) })
              }}
              items={TRANSPOSE_OPTIONS}
            >
              {(item) => <SelectItem>{item.name}</SelectItem>}
            </Select>
          </SettingRow>
        </Section>

        <Section title="Display" icon={<SlidersHorizontal className="h-4 w-4 text-sky-400" />}>
          <SettingRow icon={<Monitor className="h-4 w-4" />} title="Visualizer">
            <Select
              aria-label="Visualizer"
              className="w-32"
              size="md"
              selectedKey={visualization}
              onSelectionChange={(key) => handleVisualization(key as VisualizationMode)}
              items={[
                { id: 'score', name: 'Score' },
                { id: 'falling-notes', name: 'Falling notes' },
                { id: 'sheet', name: 'Sheet hero' },
              ]}
            >
              {(item) => <SelectItem>{item.name}</SelectItem>}
            </Select>
          </SettingRow>
          {visualization === 'falling-notes' && (
            <div className="ml-2 flex flex-col gap-3 border-l border-[#2b2a33] pl-9">
              <SettingRow title="Piano style" subtitle="Keyboard appearance">
                <Select
                  aria-label="Piano style"
                  className="w-32"
                  size="sm"
                  selectedKey={pianoRollOptions.pianoStyle}
                  onSelectionChange={(key) =>
                    updatePianoRollOptions({ pianoStyle: key as PianoStyle })
                  }
                  items={PIANO_STYLE_ITEMS}
                >
                  {(item) => <SelectItem>{item.name}</SelectItem>}
                </Select>
              </SettingRow>
              <SettingRow title="Note colors" subtitle="Left & right hand palette">
                <Select
                  aria-label="Note colors"
                  className="w-36"
                  size="sm"
                  selectedKey={pianoRollOptions.colorPreset}
                  onSelectionChange={(key) =>
                    updatePianoRollOptions({ colorPreset: key as PianoRollPaletteId })
                  }
                  items={PIANO_PALETTE_ITEMS}
                >
                  {(item) => <SelectItem>{item.name}</SelectItem>}
                </Select>
              </SettingRow>
              {pianoRollOptions.colorPreset === 'custom' && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 text-gray-300">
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
                      className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-gray-300">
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
                      className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
          {visualization === 'score' && (
            <div className="ml-2 flex flex-col gap-3 border-l border-[#2b2a33] pl-9">
              <SettingRow title="Cursor" subtitle="Playhead tracking style">
                <SegmentedToggle
                  className="w-[160px]"
                  value={scoreOptions.cursor}
                  onChange={(value) => updateScoreOptions({ cursor: value as ScoreCursorMode })}
                  options={[
                    { id: 'continuous', label: 'Continuous' },
                    { id: 'snap', label: 'Snap' },
                  ]}
                />
              </SettingRow>
              <SettingRow title="Measure numbers" subtitle="Bar number display">
                <Select
                  aria-label="Measure numbers"
                  className="w-32"
                  size="sm"
                  selectedKey={scoreOptions.measureNumbers}
                  onSelectionChange={(key) =>
                    updateScoreOptions({ measureNumbers: key as ScoreMeasureNumbersMode })
                  }
                  items={[
                    { id: 'every', name: 'Every measure' },
                    { id: 'every-4th', name: 'Every 4th' },
                    { id: 'every-8th', name: 'Every 8th' },
                    { id: 'system-starts', name: 'System starts' },
                    { id: 'none', name: 'None' },
                  ]}
                >
                  {(item) => <SelectItem>{item.name}</SelectItem>}
                </Select>
              </SettingRow>
              <SettingRow
                title="Emphasize sounding notes"
                subtitle="Highlight active notes on the staff"
              >
                <SidebarSwitch
                  isSelected={scoreOptions.emphasizeSoundingNotes}
                  onChange={(value) => updateScoreOptions({ emphasizeSoundingNotes: value })}
                />
              </SettingRow>
              <SettingRow title="Dark score" subtitle="Black sheet background with white notes">
                <SidebarSwitch
                  isSelected={Boolean(scoreOptions.darkScore)}
                  onChange={(value) => updateScoreOptions({ darkScore: value })}
                />
              </SettingRow>
              <SettingRow title="Key signature" subtitle="Affects sharps/flats display">
                <Select
                  aria-label="Key signature"
                  className="w-16"
                  size="sm"
                  selectedKey={keySignature ?? props.song?.keySignature ?? 'unknown'}
                  onSelectionChange={(key) => handleKeySignatureSelection(key as string)}
                  items={[
                    { id: 'unknown', name: 'Unknown' },
                    ...getKeySignatures().map((keySig) => ({ id: keySig, name: keySig })),
                  ]}
                >
                  {(item) => <SelectItem>{item.name}</SelectItem>}
                </Select>
              </SettingRow>
            </div>
          )}
          {visualization === 'sheet' && (
            <div className="ml-2 flex flex-col gap-3 border-l border-[#2b2a33] pl-9">
              <SettingRow title="Colored notes" subtitle="Identify notes easier">
                <SidebarSwitch isSelected={coloredNotes} onChange={handleColoredNotes} />
              </SettingRow>
              <SettingRow title="Dark score" subtitle="Black sheet background with white notes">
                <SidebarSwitch
                  isSelected={Boolean(scoreOptions.darkScore)}
                  onChange={(value) => updateScoreOptions({ darkScore: value })}
                />
              </SettingRow>
              <SettingRow title="Key signature" subtitle="Affects sharps/flats display">
                <Select
                  aria-label="Key signature"
                  className="w-16"
                  size="sm"
                  selectedKey={keySignature ?? props.song?.keySignature ?? 'unknown'}
                  onSelectionChange={(key) => handleKeySignatureSelection(key as string)}
                  items={[
                    { id: 'unknown', name: 'Unknown' },
                    ...getKeySignatures().map((keySig) => ({ id: keySig, name: keySig })),
                  ]}
                >
                  {(item) => <SelectItem>{item.name}</SelectItem>}
                </Select>
              </SettingRow>
            </div>
          )}
          <SettingRow icon={<Type className="h-4 w-4" />} title="Note labels">
            <Select
              aria-label="Note labels"
              className="w-32"
              size="md"
              selectedKey={noteLabels}
              onSelectionChange={(key) => handleNoteLabels(key as NOTE_LABELS)}
              items={[
                { id: 'none', name: 'None' },
                { id: 'alphabetical', name: 'Alphabetical' },
                { id: 'fixed-do', name: 'Fixed Do' },
              ]}
            >
              {(item) => <SelectItem>{item.name}</SelectItem>}
            </Select>
          </SettingRow>
        </Section>

        <Section
          title="Tracks"
          icon={<ListMusic className="h-4 w-4 text-sky-400" />}
          badge={
            <span className="rounded-full border border-[#322e3b] bg-[#262030] px-2 py-0.5 text-[10px] text-gray-500">
              {trackCount}
            </span>
          }
        >
          <div>
            {trackEntries.length > 1 && (
              <div className="mb-3 space-y-1.5 rounded-md border border-[#2b2a33] bg-[#1f1e26] p-3">
                <div className="text-xs font-medium text-gray-300">All tracks tone</div>
                <PickInstrument
                  className="w-full"
                  value={trackEntries[0]?.track.instrument ?? 'acoustic_grand_piano'}
                  onChange={handleSelectAllInstruments}
                />
              </div>
            )}
            <div className="space-y-2">
              {trackEntries.map((entry, index) => {
                const noteCount =
                  props.song?.notes.filter((note) => note.track === entry.id).length ?? 0
                const isPlaying = miniPlayerIsPlaying && playingTrack === entry.id
                return (
                  <div
                    key={entry.id}
                    className={clsx(
                      'group/track rounded-md border border-transparent bg-[#1f1e26] p-3 transition-all hover:border-[#3a3444]',
                      entry.track.sound === false && 'opacity-75 hover:opacity-100',
                    )}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="flex size-5 items-center justify-center rounded-full bg-[#0a84ff]/15 text-[10px] font-bold text-[#0a84ff]">
                          {index + 1}
                        </span>
                        <span className="text-sm font-medium text-white">Track {index + 1}</span>
                        <button
                          type="button"
                          className="ml-1 flex items-center justify-center text-gray-500 hover:text-[#0a84ff]"
                          title="Sample Sound"
                          onClick={() => handlePlayTrackChange(entry.id)}
                        >
                          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                        <span className="ml-1 text-[10px] font-medium text-gray-500">
                          {noteCount.toLocaleString()} notes
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="flex items-center justify-center rounded-md p-1 text-gray-400 transition hover:text-white"
                          aria-label={`Toggle sound for track ${index + 1}`}
                          title="Toggle Sound"
                          onClick={() =>
                            handleToggleTrackSound(entry.id, entry.track.sound === false)
                          }
                        >
                          {entry.track.sound === false ? (
                            <VolumeX className="h-4 w-4" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                        </button>
                        <div className="flex rounded-md bg-black/40 p-0.5">
                          <button
                            type="button"
                            className={clsx(
                              'rounded px-2 py-1 text-[10px] font-semibold text-gray-500 transition-all',
                              entry.track.hand === 'left' && 'text-white',
                            )}
                            style={
                              entry.track.hand === 'left'
                                ? { backgroundColor: activeHandColors.left.white }
                                : undefined
                            }
                            onClick={() => handleSelectHand(entry.id, 'left')}
                          >
                            LH
                          </button>
                          <button
                            type="button"
                            className={clsx(
                              'rounded px-2 py-1 text-[10px] font-semibold text-gray-500 transition-all',
                              entry.track.hand === 'right' && 'text-white',
                            )}
                            style={
                              entry.track.hand === 'right'
                                ? { backgroundColor: activeHandColors.right.white }
                                : undefined
                            }
                            onClick={() => handleSelectHand(entry.id, 'right')}
                          >
                            RH
                          </button>
                        </div>
                      </div>
                    </div>
                    <PickInstrument
                      className="w-full"
                      value={entry.track.instrument}
                      onChange={(instrument) => handleSelectInstrument(entry.id, instrument)}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        </Section>
      </div>
      <div className="border-t border-[#2b2a33] bg-[#191720] px-4 py-3">
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#2d2638] px-3 py-2 text-xs font-semibold text-gray-200 transition hover:bg-[#3a3347]"
          onClick={resetToDefaults}
        >
          Reset to Defaults
        </button>
      </div>
    </div>
  )
}

type SectionProps = PropsWithChildren<{
  title: string
  icon: React.ReactNode
  defaultOpen?: boolean
  badge?: React.ReactNode
}>

function Section({ children, title, icon, defaultOpen = false, badge }: SectionProps) {
  return (
    <details
      className="group overflow-hidden border-t border-[#2b2a33] first:border-t-0"
      open={defaultOpen}
    >
      <summary className="flex cursor-pointer items-center justify-between px-5 py-3 transition hover:bg-white/5">
        <div className="flex items-center gap-3">
          {icon}
          <span className="text-sm font-semibold text-gray-100">{title}</span>
          {badge}
        </div>
        <ChevronDown className="h-4 w-4 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-5 px-5 py-4">{children}</div>
    </details>
  )
}

type SettingRowProps = PropsWithChildren<{
  icon?: React.ReactNode
  title: string
  subtitle?: string
  titleClassName?: string
}>

function SettingRow({ icon, title, subtitle, titleClassName, children }: SettingRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {icon && (
          <div className="flex size-8 items-center justify-center rounded-lg bg-[#322e3b] text-gray-300">
            {icon}
          </div>
        )}
        <div className="flex flex-col">
          <span className={clsx('text-sm font-medium text-white', titleClassName)}>{title}</span>
          {subtitle && <span className="text-xs text-gray-500">{subtitle}</span>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

type SidebarSwitchProps = {
  isSelected: boolean
  onChange: (value: boolean) => void
  size?: 'sm' | 'md'
}

function SidebarSwitch({ isSelected, onChange, size = 'md' }: SidebarSwitchProps) {
  const trackClass = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const thumbClass = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
  const translateClass = size === 'sm' ? 'translate-x-4' : 'translate-x-5'

  return (
    <AriaSwitch isSelected={isSelected} onChange={onChange} className="group inline-flex">
      {({ isSelected }) => (
        <div
          className={clsx(
            'relative inline-flex items-center rounded-full border border-transparent transition',
            trackClass,
            isSelected ? 'bg-[#0a84ff]' : 'bg-[#322e3b]',
          )}
        >
          <span
            className={clsx(
              'absolute left-1 rounded-full bg-white transition-transform',
              thumbClass,
              isSelected && translateClass,
            )}
          />
        </div>
      )}
    </AriaSwitch>
  )
}

type SegmentedOption = {
  id: string
  label: string
}

type SegmentedToggleProps = {
  value: string
  options: SegmentedOption[]
  onChange: (id: string) => void
  className?: string
}

function SegmentedToggle({ value, options, onChange, className }: SegmentedToggleProps) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  )
  const indicatorWidth = `${100 / options.length}%`

  return (
    <div
      className={clsx(
        'relative flex rounded-md bg-black/30 p-0.5 text-[10px] font-semibold text-gray-500 uppercase',
        className,
      )}
    >
      <div
        className="absolute inset-y-0 left-0 rounded-md bg-[#0a84ff] transition-transform duration-200"
        style={{
          width: indicatorWidth,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((option) => {
        const isActive = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            className={clsx(
              'relative z-10 flex-1 rounded px-2 py-1 transition-colors',
              isActive ? 'text-white' : 'text-gray-500 hover:text-gray-300',
            )}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
