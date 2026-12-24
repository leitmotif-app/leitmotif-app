import { getNote } from '@/features/theory'
import { MidiStateEvent } from '@/types'
import { isBrowser } from '@/utils'
import * as tonejs from '@tonejs/midi'
import { atom, getDefaultStore } from 'jotai'
import { useRef, useState } from 'react'

export async function getMidiInputs(): Promise<MIDIInputMap> {
  if (!isBrowser() || !window.navigator.requestMIDIAccess) {
    return new Map()
  }

  try {
    const midiAccess = await window.navigator.requestMIDIAccess()
    return midiAccess.inputs
  } catch (error) {
    console.error('Error accessing MIDI devices: ' + error)
    return new Map()
  }
}

export async function getMidiOutputs(): Promise<MIDIOutputMap> {
  if (!isBrowser() || !window.navigator.requestMIDIAccess) {
    return new Map()
  }

  try {
    const midiAccess = await window.navigator.requestMIDIAccess({ sysex: false })
    return midiAccess.outputs
  } catch (error) {
    console.error('Error accessing MIDI devices: ' + error)
    return new Map()
  }
}

type JotaiStore = ReturnType<typeof getDefaultStore>
const store: JotaiStore = getDefaultStore()

const enabledInputDevices: Map<string, MIDIInput> = new Map()
const enabledOutputDevices: Map<string, MIDIOutput> = new Map()

export const enabledInputIdsAtom = atom<Set<string>>(new Set<string>())
export const enabledOutputIdsAtom = atom<Set<string>>(new Set<string>())
export const sustainActiveAtom = atom<boolean>(false)
export const softPedalActiveAtom = atom<boolean>(false)
export const sostenutoActiveAtom = atom<boolean>(false)

export type KeyboardSize = 88 | 76 | 61 | 49 | 37 | 25

export const KEYBOARD_PRESETS: Array<{
  size: KeyboardSize
  label: string
  minNote: number
  maxNote: number
}> = [
  { size: 88, label: '88 keys · A0–C8', minNote: 21, maxNote: 108 },
  { size: 76, label: '76 keys · E1–G7', minNote: 28, maxNote: 103 },
  { size: 61, label: '61 keys · C2–C7', minNote: 36, maxNote: 96 },
  { size: 49, label: '49 keys · C2–C6', minNote: 36, maxNote: 84 },
  { size: 37, label: '37 keys · C2–C5', minNote: 36, maxNote: 72 },
  { size: 25, label: '25 keys · C3–C5', minNote: 48, maxNote: 72 },
]

function loadSavedKeyboardSize(): KeyboardSize {
  if (!isBrowser()) return 88
  const raw = Number(localStorage.getItem('sightread:keyboard-size'))
  if (KEYBOARD_PRESETS.some((p) => p.size === raw)) {
    return raw as KeyboardSize
  }
  return 88
}

function loadSavedMuteMidiInput(): boolean {
  if (!isBrowser()) return false
  return localStorage.getItem('sightread:mute-midi-input') === 'true'
}

function loadSavedMidiInputVolume(): number {
  if (!isBrowser()) return 1
  const raw = Number(localStorage.getItem('sightread:midi-input-volume'))
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 1
}

export const keyboardSizeAtom = atom<KeyboardSize>(loadSavedKeyboardSize())
export const muteMidiInputAtom = atom<boolean>(loadSavedMuteMidiInput())
export const midiInputVolumeAtom = atom<number>(loadSavedMidiInputVolume())

export function setKeyboardSize(size: KeyboardSize) {
  store.set(keyboardSizeAtom, size)
  if (isBrowser()) {
    try {
      localStorage.setItem('sightread:keyboard-size', String(size))
    } catch {}
    window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
  }
}

export function setMuteMidiInput(muted: boolean) {
  store.set(muteMidiInputAtom, muted)
  if (isBrowser()) {
    try {
      localStorage.setItem('sightread:mute-midi-input', String(muted))
    } catch {}
    window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
  }
}

export function setMidiInputVolume(volume: number) {
  const clamped = Math.max(0, Math.min(1, volume))
  store.set(midiInputVolumeAtom, clamped)
  if (isBrowser()) {
    try {
      localStorage.setItem('sightread:midi-input-volume', String(clamped))
    } catch {}
    window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
  }
}

export function getKeyboardRange(size: KeyboardSize = store.get(keyboardSizeAtom)) {
  const preset = KEYBOARD_PRESETS.find((p) => p.size === size) ?? KEYBOARD_PRESETS[0]
  return { minNote: preset.minNote, maxNote: preset.maxNote }
}

function setEnabledIds(
  atomRef: typeof enabledInputIdsAtom | typeof enabledOutputIdsAtom,
  id: string,
  enabled: boolean,
) {
  const next = new Set(store.get(atomRef))
  if (enabled) {
    next.add(id)
  } else {
    next.delete(id)
  }
  store.set(atomRef, next)
}

export function isInputMidiDeviceEnabled(device: MIDIInput) {
  return enabledInputDevices.has(device.id)
}
export function isOutputMidiDeviceEnabled(device: MIDIOutput) {
  return enabledOutputDevices.has(device.id)
}

export function enableInputMidiDevice(device: MIDIInput) {
  device.open()
  device.addEventListener('midimessage', onMidiMessage)
  enabledInputDevices.set(device.id, device)
  setEnabledIds(enabledInputIdsAtom, device.id, true)
}
export function enableOutputMidiDevice(device: MIDIOutput) {
  device.open()
  enabledOutputDevices.set(device.id, device)
  setEnabledIds(enabledOutputIdsAtom, device.id, true)
}

export function disableInputMidiDevice(deviceParam: MIDIInput) {
  const device = enabledInputDevices.get(deviceParam.id)
  if (!device) {
    return
  }
  device.removeEventListener('midimessage', onMidiMessage as any)
  device.close()
  enabledInputDevices.delete(device.id)
  setEnabledIds(enabledInputIdsAtom, device.id, false)
}

export function disableOutputMidiDevice(deviceParam: MIDIOutput) {
  const device = enabledOutputDevices.get(deviceParam.id)
  if (!device) {
    return
  }
  device.removeEventListener('midimessage', onMidiMessage as any)
  device.close()
  enabledOutputDevices.delete(device.id)
  setEnabledIds(enabledOutputIdsAtom, device.id, false)
}

setupMidiDeviceListeners()

// Sets up listeners for all non-virtual MIDI input devices.
// Skips "through" ports (often used for routing/echo) to avoid feedback loops.
// Output devices are ignored by default and must be enabled manually.
async function setupMidiDeviceListeners() {
  const inputs = await getMidiInputs()
  for (const device of inputs.values()) {
    if (device.name?.toLowerCase().includes('through')) {
      continue
    }
    enableInputMidiDevice(device)
  }
}

export type MidiEvent = {
  type: 'on' | 'off' | 'sustain'
  velocity: number
  note: number
  sustain?: boolean
  timeStamp: number
}

function parseMidiMessage(event: MIDIMessageEvent): MidiEvent | null {
  const data = event.data!
  if (data.length !== 3) {
    return null
  }

  let status = data[0]
  let command = status >>> 4

  // 0xB = Control Change, controller 64 = Sustain (Damper), 66 = Sostenuto, 67 = Soft (Una Corda)
  if (command === 0xb && (data[1] === 64 || data[1] === 66 || data[1] === 67)) {
    return {
      type: 'sustain',
      note: data[1],
      velocity: data[2],
      sustain: data[2] >= 64,
      timeStamp: event.timeStamp,
    }
  }

  // 0x8 = Note Off, 0x9 = Note On
  if (command !== 0x8 && command !== 0x9) {
    return null
  }

  return {
    type: command === 0x9 ? 'on' : 'off',
    note: data[1],
    velocity: data[2],
    timeStamp: event.timeStamp,
  }
}

function getKeyConfig() {
  const white = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
  const black = ['Db', 'Eb', 'Gb', 'Ab', 'Bb']

  const layouts = [
    { keys: 'zxcvbnm', notes: white, octave: 4 },
    { keys: 'sdghj', notes: black, octave: 4 },
    { keys: 'qwertyu', notes: white, octave: 5 },
    { keys: '23567', notes: black, octave: 5 },
  ]

  const map: Record<string, [string, number]> = {}
  for (const { keys, notes, octave } of layouts) {
    for (let i = 0; i < keys.length; i++) {
      const c = keys[i]
      const prefix = /\d/.test(c) ? 'Digit' : 'Key'
      const code = prefix + c.toUpperCase()
      map[code] = [notes[i], octave]
    }
  }
  return map
}

const keyboardConfig: { [key: string]: [string, number] } = getKeyConfig()

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

class MidiState {
  octaveDiff = 0
  pressedNotes = new Map<number, { time: number; vel: number }>()
  keyPressedNotes = new Set<number>()
  listeners: Array<Function> = []

  handleKeyDown(e: KeyboardEvent) {
    if (isEditableTarget(e.target)) {
      return
    }
    let { key, code, metaKey, ctrlKey, altKey } = e

    if (metaKey || ctrlKey || altKey) {
      return
    }
    if (!(code in keyboardConfig) && code !== 'Comma' && code !== 'Period') {
      return
    }

    e.preventDefault()
    e.stopPropagation()

    // Some OSes / browsers will automatically repeat a letter when held down.
    // We don't want to count those.
    if (e.repeat) {
      return
    }

    if (code === 'Period') {
      this.octaveDiff = Math.min(4, this.octaveDiff + 1)
      this.keyPressedNotes.forEach((n) => this.release(n))
      this.keyPressedNotes.clear()
    } else if (code === 'Comma') {
      this.octaveDiff = Math.max(-4, this.octaveDiff - 1)
      this.keyPressedNotes.forEach((n) => this.release(n))
      this.keyPressedNotes.clear()
    } else if (code in keyboardConfig) {
      const [note, octave] = keyboardConfig[code]
      const computedOctave = octave + this.octaveDiff
      const computedNote = getNote(note + computedOctave)
      if (computedNote) {
        this.keyPressedNotes.add(computedNote)
        this.press(computedNote, 80)
      }
    }
  }

  handleKeyUp(e: KeyboardEvent) {
    if (isEditableTarget(e.target)) {
      return
    }
    const code = e.code
    if (code in keyboardConfig) {
      const [note, octave] = keyboardConfig[code]
      const computedOctave = octave + this.octaveDiff
      const computedNote = getNote(note + computedOctave)
      this.keyPressedNotes.delete(computedNote)
      this.release(computedNote)
    }
  }

  getListenerProps(): {
    onKeyDown: React.KeyboardEventHandler
    onKeyUp: React.KeyboardEventHandler
    tabIndex: number
  } {
    return {
      onKeyDown: (e: React.KeyboardEvent) => this.handleKeyDown(e as any),
      onKeyUp: (e: React.KeyboardEvent) => this.handleKeyUp(e as any),
      tabIndex: -1,
    }
  }

  getPressedNotes(): ReadonlyMap<number, { time: number; vel: number }> {
    return this.pressedNotes
  }

  press(note: number, velocity: number) {
    const time = Date.now()
    this.pressedNotes.set(note, { time, vel: velocity })
    this.notify({ note, velocity, type: 'down', time })
  }
  pressOutput(note: number, volume: number) {
    for (const output of enabledOutputDevices) {
      const midiNoteOnCh1 = 144
      const velocity = volume * 127
      var data = [midiNoteOnCh1, note, velocity]
      output[1]?.send(data)
    }
  }

  release(note: number) {
    this.pressedNotes.delete(note)
    this.notify({ note, type: 'up', time: Date.now() })
  }

  releaseOutput(note: number) {
    const midiNoteOffCh1 = 128
    for (const output of enabledOutputDevices) {
      var data = [midiNoteOffCh1, note, 127]
      output[1]?.send(data)
    }
  }

  setSustain(active: boolean) {
    store.set(sustainActiveAtom, active)
    this.notify({ note: 64, type: 'sustain', sustain: active, time: Date.now() })
  }

  setSoftPedal(active: boolean) {
    store.set(softPedalActiveAtom, active)
    this.notify({ note: 67, type: 'sustain', sustain: active, time: Date.now() })
  }

  setSostenuto(active: boolean) {
    store.set(sostenutoActiveAtom, active)
    this.notify({ note: 66, type: 'sustain', sustain: active, time: Date.now() })
  }

  sendSustainOutput(active: boolean) {
    this.sendControlChangeOutput(64, active ? 127 : 0)
  }

  sendSoftPedalOutput(active: boolean) {
    this.sendControlChangeOutput(67, active ? 127 : 0)
  }

  sendSostenutoOutput(active: boolean) {
    this.sendControlChangeOutput(66, active ? 127 : 0)
  }

  sendProgramChangeOutput(program: number) {
    const safeProgram = Math.max(0, Math.min(127, Math.round(program)))
    const midiProgramChangeCh1 = 0xc0
    for (const output of enabledOutputDevices) {
      output[1]?.send([midiProgramChangeCh1, safeProgram])
    }
  }

  private sendControlChangeOutput(controller: number, value: number) {
    const midiCcCh1 = 0xb0
    for (const output of enabledOutputDevices) {
      output[1]?.send([midiCcCh1, controller, value])
    }
  }

  notify(e: MidiStateEvent) {
    this.listeners.forEach((fn) => fn(e))
  }

  subscribe(cb: (e: MidiStateEvent) => void) {
    this.listeners.push(cb)
  }

  unsubscribe(cb: Function) {
    let i = this.listeners.indexOf(cb)
    this.listeners.splice(i, 1)
  }
}

const midiState = new MidiState()

function onMidiMessage(e: MIDIMessageEvent) {
  const msg: MidiEvent | null = parseMidiMessage(e)
  if (!msg) {
    return
  }

  if (msg.type === 'sustain') {
    if (msg.note === 67) {
      midiState.setSoftPedal(Boolean(msg.sustain))
    } else if (msg.note === 66) {
      midiState.setSostenuto(Boolean(msg.sustain))
    } else {
      midiState.setSustain(Boolean(msg.sustain))
    }
    return
  }

  const { note, velocity } = msg
  if (msg.type === 'on' && msg.velocity > 0) {
    midiState.press(note, velocity)
  } else {
    midiState.release(note)
  }
}

function midiEventsToMidi(events: MidiEvent[]) {
  const midi = new tonejs.Midi()
  const track = midi.addTrack()
  const openNotes = new Map<number, MidiEvent>()
  let lastTimeStamp = 0

  for (const event of events) {
    lastTimeStamp = Math.max(lastTimeStamp, event.timeStamp)
    if (event.type === 'sustain') {
      track.addCC({
        number: event.note === 66 || event.note === 67 ? event.note : 64,
        time: event.timeStamp / 1000,
        value: event.sustain ? 1 : 0,
      })
      continue
    }
    if (event.type === 'on') {
      // Close previous overlapping instance of same note if any
      const prev = openNotes.get(event.note)
      if (prev) {
        track.addNote({
          midi: prev.note,
          time: prev.timeStamp / 1000,
          duration: Math.max(0.05, (event.timeStamp - prev.timeStamp) / 1000),
          velocity: prev.velocity,
        })
      }
      openNotes.set(event.note, event)
    } else {
      const start = openNotes.get(event.note)
      if (!start) {
        continue
      }
      openNotes.delete(event.note)
      const end = event
      track.addNote({
        midi: start.note,
        time: start.timeStamp / 1000,
        duration: Math.max(0.05, (end.timeStamp - start.timeStamp) / 1000),
        velocity: start.velocity,
        noteOffVelocity: end.velocity,
      })
    }
  }

  // Close any notes still held when Stop Recording was clicked
  for (const start of openNotes.values()) {
    track.addNote({
      midi: start.note,
      time: start.timeStamp / 1000,
      duration: Math.max(0.15, (lastTimeStamp - start.timeStamp) / 1000),
      velocity: start.velocity,
    })
  }

  return midi.toArray()
}

export function record(midiState: MidiState) {
  const recording: MidiEvent[] = []
  // Offset times so first note in the recording occurs at ts=0
  let initialTime: number | null = null
  function listener(midiStateEvent: MidiStateEvent) {
    if (initialTime === null) {
      initialTime = midiStateEvent.time
    }
    const midiEvent: MidiEvent =
      midiStateEvent.type === 'sustain'
        ? {
            type: 'sustain',
            velocity: midiStateEvent.sustain ? 127 : 0,
            note: 64,
            sustain: midiStateEvent.sustain,
            timeStamp: midiStateEvent.time - initialTime!,
          }
        : {
            type: midiStateEvent.type === 'down' ? 'on' : 'off',
            velocity: midiStateEvent.velocity ?? 127,
            note: midiStateEvent.note,
            timeStamp: midiStateEvent.time - initialTime!,
          }
    recording.push(midiEvent)
  }
  midiState.subscribe(listener)
  return () => {
    midiState.unsubscribe(listener)
    if (recording.length > 0) {
      return midiEventsToMidi(recording)
    }
    return null
  }
}

export function useRecordMidi(state = midiState) {
  const [isRecording, setIsRecording] = useState(false)
  const recordCb = useRef<(() => Uint8Array | null) | null>(null)
  function startRecording() {
    setIsRecording(true)
    // Cleanup whatever recording was already happening
    if (recordCb.current) {
      recordCb.current?.()
    }
    recordCb.current = record(state)
  }
  function stopRecording() {
    setIsRecording(false)
    const midiBytes = recordCb.current?.() ?? new Uint8Array()
    recordCb.current = null
    return midiBytes
  }

  return { startRecording, stopRecording, isRecording }
}

export default midiState
