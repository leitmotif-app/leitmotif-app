import { Modal, Slider, Switch } from '@/components'
import midiState, {
  disableInputMidiDevice,
  disableOutputMidiDevice,
  enabledInputIdsAtom,
  enabledOutputIdsAtom,
  enableInputMidiDevice,
  enableOutputMidiDevice,
  KEYBOARD_PRESETS,
  KeyboardSize,
  keyboardSizeAtom,
  midiInputVolumeAtom,
  muteMidiInputAtom,
  setKeyboardSize,
  setMidiInputVolume,
  setMuteMidiInput,
} from '@/features/midi'
import { isMicInputActive, startMicInput, stopMicInput } from '@/features/midi/mic-input'
import {
  audioContextEnabledAtom,
  disableAudioContext,
  enableAudioContext,
} from '@/features/synth/utils'
import { useMidiInputs, useMidiOutputs } from '@/hooks'
import { KeyboardMusic, RefreshCw, Speaker } from '@/icons'
import { MidiStateEvent } from '@/types'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { Mic, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

interface MidiModalProps {
  isOpen: boolean
  onClose: () => void
}

export function MidiModal(props: MidiModalProps) {
  const { isOpen, onClose } = props
  const { inputs, refreshInput } = useMidiInputs()
  const { outputs, refreshOutput } = useMidiOutputs()
  const [refreshing, setRefreshing] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [detectedMin, setDetectedMin] = useState<number | null>(null)
  const [detectedMax, setDetectedMax] = useState<number | null>(null)
  const [micEnabled, setMicEnabled] = useState(() => isMicInputActive())
  const [micError, setMicError] = useState<string | null>(null)

  const refreshMidiDevices = () => {
    refreshInput()
    refreshOutput()
  }

  const audioContextEnabled = useAtomValue(audioContextEnabledAtom)
  const enabledInputIds = useAtomValue(enabledInputIdsAtom)
  const enabledOutputIds = useAtomValue(enabledOutputIdsAtom)
  const keyboardSize = useAtomValue(keyboardSizeAtom)
  const muteMidiInput = useAtomValue(muteMidiInputAtom)
  const midiInputVolume = useAtomValue(midiInputVolumeAtom)

  useEffect(() => {
    if (!detecting || !isOpen) return
    const handleEvent = (ev: MidiStateEvent) => {
      if (ev.type !== 'down') return
      setDetectedMin((prev) => (prev === null ? ev.note : Math.min(prev, ev.note)))
      setDetectedMax((prev) => (prev === null ? ev.note : Math.max(prev, ev.note)))
    }
    midiState.subscribe(handleEvent)
    return () => {
      midiState.unsubscribe(handleEvent)
    }
  }, [detecting, isOpen])

  useEffect(() => {
    if (!detecting || detectedMin === null || detectedMax === null || detectedMin === detectedMax) {
      return
    }
    const span = detectedMax - detectedMin + 1
    const match =
      [...KEYBOARD_PRESETS].reverse().find((p) => p.maxNote - p.minNote + 1 >= span) ??
      KEYBOARD_PRESETS[0]
    setKeyboardSize(match.size)
  }, [detecting, detectedMin, detectedMax])

  const enabledInputCount = inputs
    ? Array.from(inputs.values()).filter((d) => enabledInputIds.has(d.id)).length
    : 0

  return (
    <Modal
      show={isOpen}
      onClose={() => {
        setDetecting(false)
        onClose()
      }}
      className="w-[min(100vw,540px)] rounded-xl border border-sr-line bg-sr-surface text-sr-ink shadow-2xl [&>button]:hidden"
      modalClassName="bg-transparent border-none shadow-none"
      overlayClassName="bg-black/40 backdrop-blur-[2px]"
    >
      <div className="relative flex flex-col text-sm">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sr-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <KeyboardMusic className="h-4 w-4 text-sr-accent" />
            <h2 className="text-sm font-semibold text-sr-ink">Device setup</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                refreshMidiDevices()
                setRefreshing(true)
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-sr-line-2 bg-sr-surface px-2.5 py-1 text-xs font-medium text-sr-ink-2 transition hover:bg-sr-surface-2 hover:text-sr-ink"
            >
              <RefreshCw
                className={clsx('h-3.5 w-3.5', refreshing && 'animate-spin')}
                onAnimationEnd={() => setRefreshing(false)}
              />
              Refresh
            </button>
            <button
              type="button"
              aria-label="Close"
              onClick={() => {
                setDetecting(false)
                onClose()
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-sr-ink-2 transition hover:bg-sr-surface-2 hover:text-sr-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-5 px-5 py-4">
          {/* INPUT DEVICES */}
          <MidiSection
            label={`INPUT DEVICES (${enabledInputCount} enabled)`}
            icon={<KeyboardMusic className="h-3.5 w-3.5 text-sr-ink-2" />}
          >
            <DeviceList
              emptyState={{
                icon: <KeyboardMusic className="h-4 w-4 text-sr-ink-2" />,
                title: 'No MIDI Input Devices Found',
                body: 'Ensure devices are connected and powered on, then refresh.',
              }}
              devices={
                inputs
                  ? Array.from(inputs.values()).map((device: MIDIInput) => ({
                      id: device.id,
                      name: device.name ?? 'Unknown device',
                      sublabel: device.manufacturer ? device.manufacturer : 'USB Connection',
                      enabled: enabledInputIds.has(device.id),
                      onToggle: async () => {
                        if (enabledInputIds.has(device.id)) {
                          disableInputMidiDevice(device)
                        } else {
                          enableInputMidiDevice(device)
                        }
                      },
                    }))
                  : []
              }
            />

            {/* Acoustic Piano (Microphone) */}
            <div className="mt-2 flex items-center justify-between rounded-lg border border-sr-line bg-sr-surface-2/60 px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <Mic className="h-4 w-4 text-sr-ink-2" />
                <div>
                  <p className="text-xs font-semibold text-sr-ink">
                    Microphone (Acoustic Piano)
                  </p>
                  <p className="text-[11px] text-sr-ink-2">
                    {micError ?? 'Listen for single-note pitches via your device mic'}
                  </p>
                </div>
              </div>
              <Switch
                aria-label="Microphone input"
                isSelected={micEnabled}
                onChange={async (checked) => {
                  setMicError(null)
                  if (checked) {
                    try {
                      await startMicInput()
                      setMicEnabled(true)
                      setMuteMidiInput(true)
                    } catch (err) {
                      setMicEnabled(false)
                      setMicError(
                        err instanceof Error
                          ? err.message
                          : 'Microphone permission denied or unavailable',
                      )
                    }
                  } else {
                    stopMicInput()
                    setMicEnabled(false)
                  }
                }}
              >
                {null}
              </Switch>
            </div>

            {/* MIDI Input Volume */}
            <div className="mt-2 flex items-center justify-between gap-4 rounded-lg border border-sr-line bg-sr-surface-2/60 px-3 py-2.5">
              <div>
                <p className="text-xs font-semibold text-sr-ink">MIDI Input Volume</p>
                <p className="text-[11px] text-sr-ink-2">
                  {Math.round(midiInputVolume * 100)}%
                </p>
              </div>
              <div className="w-36">
                <Slider
                  orientation="horizontal"
                  min={0}
                  max={1}
                  step={0.01}
                  value={[midiInputVolume]}
                  onValueChange={(val) => setMidiInputVolume(val[0])}
                  className="h-2 w-full"
                />
              </div>
            </div>

            {/* Mute MIDI input + Keyboard size */}
            <div className="mt-2 space-y-2.5 rounded-lg border border-sr-line bg-sr-surface-2/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-sr-ink">
                    Mute sound from MIDI keyboards
                  </span>
                  <span className="text-[11px] text-sr-ink-2">
                    Prevent double audio when using a digital piano with built-in speakers.
                  </span>
                </div>
                <Switch
                  isSelected={muteMidiInput}
                  onChange={(checked) => setMuteMidiInput(checked)}
                >
                  <span className="sr-only">Mute sound from MIDI keyboards</span>
                </Switch>
              </div>

              <div className="flex flex-col gap-1.5 border-t border-sr-line pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="keyboard-size-select" className="text-xs font-medium text-sr-ink">
                    My keyboard has
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      id="keyboard-size-select"
                      value={keyboardSize}
                      onChange={(e) => setKeyboardSize(Number(e.target.value) as KeyboardSize)}
                      className="rounded-md border border-sr-line-2 bg-sr-surface px-2.5 py-1 text-xs font-medium text-sr-ink outline-none focus:border-sr-accent"
                    >
                      {KEYBOARD_PRESETS.map((preset) => (
                        <option key={preset.size} value={preset.size}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (detecting) {
                          setDetecting(false)
                        } else {
                          setDetectedMin(null)
                          setDetectedMax(null)
                          setDetecting(true)
                        }
                      }}
                      className={clsx(
                        'cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition',
                        detecting
                          ? 'border-sr-accent bg-sr-accent/10 text-sr-accent'
                          : 'border-sr-line-2 bg-sr-surface text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
                      )}
                    >
                      {detecting ? 'Listening…' : 'Detect'}
                    </button>
                  </div>
                </div>
                <span className="text-[11px] text-sr-ink-2">
                  {detecting
                    ? 'Press the lowest and highest keys on your MIDI keyboard to detect its size.'
                    : 'Notes outside range play themselves in Wait mode.'}
                </span>
              </div>
            </div>
          </MidiSection>

          {/* OUTPUT DEVICES */}
          <MidiSection
            label="OUTPUT DEVICES"
            icon={<Speaker className="h-3.5 w-3.5 text-sr-ink-2" />}
          >
            <DeviceList
              emptyState={{
                icon: <Speaker className="h-4 w-4 text-sr-ink-2" />,
                title: 'No MIDI Output Devices Detected',
                body: 'Verify connections or check device drivers.',
              }}
              devices={[
                {
                  id: 'local',
                  name: 'This Device',
                  sublabel: 'Internal Synth',
                  enabled: audioContextEnabled,
                  onToggle: async () => {
                    if (audioContextEnabled) {
                      disableAudioContext()
                    } else {
                      enableAudioContext()
                    }
                  },
                },
                ...(outputs
                  ? Array.from(outputs.values()).map((device) => ({
                      id: device.id,
                      name: device.name ?? 'Unknown device',
                      sublabel: device.manufacturer ? device.manufacturer : 'Hardware Port',
                      enabled: enabledOutputIds.has(device.id),
                      onToggle: async () => {
                        if (enabledOutputIds.has(device.id)) {
                          disableOutputMidiDevice(device as any)
                        } else {
                          enableOutputMidiDevice(device as any)
                        }
                      },
                    }))
                  : []),
              ]}
            />
          </MidiSection>
        </div>
      </div>
    </Modal>
  )
}

function MidiSection({
  label,
  icon,
  children,
}: {
  label: string
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sr-ink-2 uppercase">
        {icon}
        <span>{label}</span>
      </div>
      {children}
    </div>
  )
}

function DeviceList({
  devices,
  emptyState,
}: {
  devices: Array<{
    id: string
    name: string
    sublabel: string
    enabled: boolean
    onToggle: () => void
  }>
  emptyState: { icon: ReactNode; title: string; body: string }
}) {
  if (devices.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed border-sr-line-2 bg-sr-surface-2/40 px-3.5 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-sr-surface-2">
          {emptyState.icon}
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-medium text-sr-ink">{emptyState.title}</span>
          <span className="text-[11px] text-sr-ink-2">{emptyState.body}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="divide-y divide-sr-line overflow-hidden rounded-lg border border-sr-line bg-sr-surface">
      {devices.map((device) => (
        <div key={device.id} className="flex items-center justify-between px-3.5 py-2.5">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-sr-ink">{device.name}</span>
            <span className="text-[11px] text-sr-ink-2">{device.sublabel}</span>
          </div>
          <Switch isSelected={device.enabled} onChange={device.onToggle}>
            <span className="sr-only">{device.name}</span>
          </Switch>
        </div>
      ))}
    </div>
  )
}
