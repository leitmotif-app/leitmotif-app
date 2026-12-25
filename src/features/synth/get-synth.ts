import { isBrowser } from '@/utils'
import midi from '../midi'
import { getCustomSoundData, getCustomSoundRawId, isCustomSoundId } from './custom-sounds'
import gmInstruments from './instruments'
import { loadInstrument, soundfonts } from './loadInstrument'
import { InstrumentName, SoundFont, Synth } from './types'
import {
  getAudioContext,
  getKeyForSoundfont,
  getOutputDestination,
  isAudioContextEnabled,
} from './utils'

function isValidInstrument(instrument: InstrumentName | undefined) {
  return instrument && gmInstruments.find((s) => s === instrument)
}

type SynthOptions = {
  metronome?: boolean
}

export function applyPedalEvent(synth: Synth, controllerOrNote: number, active: boolean) {
  if (controllerOrNote === 67) {
    synth.setSoftPedal?.(active)
  } else if (controllerOrNote === 66) {
    synth.setSostenuto?.(active)
  } else {
    synth.setSustain?.(active)
  }
}

export async function getSynth(
  instrument: InstrumentName | number,
  options: SynthOptions = {},
): Promise<Synth> {
  if (!isBrowser()) {
    return {
      playNote() {},
      stopNote() {},
      setSustain() {},
      setSoftPedal() {},
      setSostenuto() {},
      setMasterVolume() {},
      getInstrument() {
        return gmInstruments[0]
      },
    }
  }

  if (typeof instrument === 'string' && isCustomSoundId(instrument)) {
    const rawId = getCustomSoundRawId(instrument)
    const customData = await getCustomSoundData(rawId)
    if (customData) {
      return new CustomSampleSynth(instrument, customData.buffer, customData.rootNote, options)
    }
    console.log('Custom sound not found: ', instrument, 'reverting to acoustic_grand_piano.')
    instrument = gmInstruments[0]
  }

  if (typeof instrument === 'number') {
    instrument = gmInstruments[instrument]
  }
  if (!isValidInstrument(instrument)) {
    console.log('Invalid instrument: ', instrument, 'reverting to acoustic_grand_piano.')
    instrument = gmInstruments[0]
  }

  await loadInstrument(instrument)
  return new InstrumentSynth(instrument, options)
}

export function getSynthStub(
  instrument: InstrumentName | number,
  options: SynthOptions = {},
): Synth {
  return new SynthStub(instrument, options)
}

// TODO one synth per instrument
class SynthStub implements Synth {
  synth: Synth | undefined
  masterVolume: number

  constructor(instrument: InstrumentName | number, options: SynthOptions) {
    this.masterVolume = 1.0
    getSynth(instrument, options).then((s) => {
      this.synth = s
      this.synth.setMasterVolume(this.masterVolume)
    })
  }
  playNote(note: number, velocity?: number) {
    this.synth?.playNote(note, velocity)
  }
  stopNote(note: number) {
    this.synth?.stopNote(note)
  }
  setSustain(active: boolean) {
    this.synth?.setSustain?.(active)
  }
  setSoftPedal(active: boolean) {
    this.synth?.setSoftPedal?.(active)
  }
  setSostenuto(active: boolean) {
    this.synth?.setSostenuto?.(active)
  }
  setMasterVolume(vol: number) {
    this.masterVolume = vol
    this.synth?.setMasterVolume(vol)
  }

  getInstrument(): InstrumentName {
    return this.synth?.getInstrument() ?? gmInstruments[0]
  }
}

const INSTRUMENT_GAIN_SCALE = 3.0

function computeDynamicGain(
  velocity: number,
  masterVolume: number,
  softPedal: boolean,
  isMetronome = false,
): number {
  const norm = Math.max(0, Math.min(1, velocity / 127))
  // Musical exponential curve gives clear contrast between pp (~32), mf (~80), and ff (~120)
  const curve = Math.pow(norm, 1.55)
  const softFactor = softPedal ? 0.56 : 1
  const scale = isMetronome ? 1 : INSTRUMENT_GAIN_SCALE
  return curve * masterVolume * softFactor * scale
}

class InstrumentSynth implements Synth {
  /** Must be one of the 127 GM Instruments */
  soundfont: SoundFont
  masterVolume: number
  instrument: InstrumentName
  metronome: boolean

  /** Map from note to currently BufferSource */
  playing: Map<
    number,
    {
      gainNode: GainNode
      velocity: number
      softApplied: boolean
      sourceNode: AudioBufferSourceNode
    }
  > = new Map()
  activelyHeldNotes: Set<number> = new Set()
  sustainActive = false
  sustainedNotes: Set<number> = new Set()
  softPedalActive = false
  sostenutoActive = false
  sostenutoCapturedNotes: Set<number> = new Set()
  sostenutoHeldVoices: Set<number> = new Set()

  constructor(instrument: InstrumentName, options: SynthOptions) {
    const soundfont = soundfonts[instrument]
    if (!soundfont) {
      throw new Error('May not instantiate a synth before its instrument has loaded: ' + instrument)
    }
    this.instrument = instrument
    this.soundfont = soundfont
    this.masterVolume = 1
    this.metronome = options.metronome ?? false
  }

  playNote(note: number, velocity = 127 / 2) {
    if (!this.metronome) {
      midi.pressOutput(note, this.masterVolume)
    }
    if (!this.metronome && !isAudioContextEnabled()) {
      this.activelyHeldNotes.add(note)
      return
    }
    // Release any previous ringing instance of the same pitch cleanly before re-attacking
    if (this.playing.has(note)) {
      this.releaseNoteNow_(note)
    }

    const key = getKeyForSoundfont(note)
    const audioContext = getAudioContext()
    const sourceNode = audioContext.createBufferSource()
    sourceNode.buffer = this.soundfont[key]

    const softApplied = this.softPedalActive && !this.metronome
    const gainNode = audioContext.createGain()
    gainNode.gain.value = computeDynamicGain(
      velocity,
      this.masterVolume,
      softApplied,
      this.metronome,
    )

    if (softApplied) {
      const filter = audioContext.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 1650
      filter.Q.value = 0.65
      sourceNode.connect(filter)
      filter.connect(gainNode)
    } else {
      sourceNode.connect(gainNode)
    }
    gainNode.connect(getOutputDestination())
    sourceNode.start()

    this.activelyHeldNotes.add(note)
    this.sustainedNotes.delete(note)
    this.sostenutoHeldVoices.delete(note)
    this.playing.set(note, { gainNode, velocity, softApplied, sourceNode })
  }

  stopNote(note: number) {
    if (!this.metronome) {
      midi.releaseOutput(note)
    }
    this.activelyHeldNotes.delete(note)
    if (!this.playing.has(note)) {
      return
    }
    if (this.sustainActive && !this.metronome) {
      this.sustainedNotes.add(note)
      return
    }
    if (this.sostenutoActive && this.sostenutoCapturedNotes.has(note) && !this.metronome) {
      this.sostenutoHeldVoices.add(note)
      return
    }
    this.releaseNoteNow_(note)
  }

  setSustain(active: boolean) {
    if (this.sustainActive === active) return
    this.sustainActive = active
    if (!this.metronome) {
      midi.sendSustainOutput(active)
    }
    if (!active) {
      const toRelease = Array.from(this.sustainedNotes)
      this.sustainedNotes.clear()
      for (const note of toRelease) {
        if (this.activelyHeldNotes.has(note)) continue
        if (this.sostenutoActive && this.sostenutoCapturedNotes.has(note)) {
          this.sostenutoHeldVoices.add(note)
          continue
        }
        this.releaseNoteNow_(note)
      }
    }
  }

  setSoftPedal(active: boolean) {
    if (this.softPedalActive === active) return
    this.softPedalActive = active
    if (!this.metronome) {
      midi.sendSoftPedalOutput?.(active)
    }
  }

  setSostenuto(active: boolean) {
    if (this.sostenutoActive === active) return
    this.sostenutoActive = active
    if (!this.metronome) {
      midi.sendSostenutoOutput?.(active)
    }
    if (active) {
      // Snapshot ONLY notes already pressed at the moment middle pedal engages
      this.sostenutoCapturedNotes = new Set(this.activelyHeldNotes)
    } else {
      this.sostenutoCapturedNotes.clear()
      const toRelease = Array.from(this.sostenutoHeldVoices)
      this.sostenutoHeldVoices.clear()
      for (const note of toRelease) {
        if (this.activelyHeldNotes.has(note)) continue
        if (this.sustainActive) {
          this.sustainedNotes.add(note)
          continue
        }
        this.releaseNoteNow_(note)
      }
    }
  }

  private releaseNoteNow_(note: number) {
    if (!this.playing.has(note)) {
      return
    }
    if (!this.metronome && !isAudioContextEnabled()) {
      this.playing.delete(note)
      return
    }
    const audioContext = getAudioContext()
    const currTime = audioContext.currentTime
    const { gainNode, sourceNode } = this.playing.get(note)!

    // cannot be 0, instead using the lowest possible value
    gainNode.gain.exponentialRampToValueAtTime(
      gainNode.gain.value === 0 ? parseFloat('1.40130e-44') : gainNode.gain.value,
      currTime,
    )
    gainNode.gain.exponentialRampToValueAtTime(0.01, currTime + 0.5)
    sourceNode.stop(currTime + 0.5)

    this.playing.delete(note)
  }

  setMasterVolume(volume: number) {
    this.masterVolume = volume
    for (let { gainNode, velocity, softApplied } of this.playing.values()) {
      gainNode.gain.value = computeDynamicGain(
        velocity,
        this.masterVolume,
        softApplied,
        this.metronome,
      )
    }
  }

  getInstrument() {
    return this.instrument
  }
}

class CustomSampleSynth implements Synth {
  private instrument: InstrumentName
  private buffer: AudioBuffer
  private fallbackRootNote: number
  private rawId: string
  private playing: Map<
    number,
    { gainNode: GainNode; sourceNode: AudioBufferSourceNode; velocity: number }
  >
  private sustainedNotes: Set<number>
  private sustainActive: boolean
  private masterVolume: number
  private metronome: boolean

  constructor(
    instrument: InstrumentName,
    buffer: AudioBuffer,
    rootNote: number,
    options: SynthOptions = {},
  ) {
    this.instrument = instrument
    this.rawId = getCustomSoundRawId(instrument)
    this.buffer = buffer
    this.fallbackRootNote = rootNote
    this.playing = new Map()
    this.sustainedNotes = new Set()
    this.sustainActive = false
    this.masterVolume = 1.0
    this.metronome = !!options.metronome
  }

  playNote(note: number, velocity = 127) {
    if (!this.metronome && !isAudioContextEnabled()) return
    const audioContext = getAudioContext()
    this.stopImmediate_(note)

    const sourceNode = audioContext.createBufferSource()
    sourceNode.buffer = this.buffer
    const root = this.fallbackRootNote
    sourceNode.playbackRate.value = Math.pow(2, (note - root) / 12)

    const gainNode = audioContext.createGain()
    const level = Math.max(0.01, (velocity / 127) * this.masterVolume)
    gainNode.gain.setValueAtTime(level, audioContext.currentTime)

    sourceNode.connect(gainNode)
    gainNode.connect(getOutputDestination())
    sourceNode.start(0)
    this.playing.set(note, { gainNode, sourceNode, velocity })
    void getCustomSoundData(this.rawId).then((latest) => {
      if (latest) this.fallbackRootNote = latest.rootNote
    })
  }

  stopNote(note: number) {
    if (this.sustainActive) {
      this.sustainedNotes.add(note)
      return
    }
    this.releaseNoteNow_(note)
  }

  setSustain(active: boolean) {
    this.sustainActive = active
    if (!active) {
      for (const note of this.sustainedNotes) {
        this.releaseNoteNow_(note)
      }
      this.sustainedNotes.clear()
    }
  }

  private releaseNoteNow_(note: number) {
    const voice = this.playing.get(note)
    if (!voice) return
    const audioContext = getAudioContext()
    const now = audioContext.currentTime
    const startVal = Math.max(0.0001, voice.gainNode.gain.value)
    voice.gainNode.gain.cancelScheduledValues(now)
    voice.gainNode.gain.setValueAtTime(startVal, now)
    voice.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.18)
    try {
      voice.sourceNode.stop(now + 0.2)
    } catch {
      // Ignore already-stopped nodes
    }
    this.playing.delete(note)
  }

  private stopImmediate_(note: number) {
    const voice = this.playing.get(note)
    if (!voice) return
    try {
      voice.sourceNode.stop()
    } catch {
      // Ignore already-stopped nodes
    }
    this.playing.delete(note)
  }

  setMasterVolume(volume: number) {
    this.masterVolume = volume
    for (const { gainNode, velocity } of this.playing.values()) {
      gainNode.gain.value = Math.max(0.01, (velocity / 127) * this.masterVolume)
    }
  }

  getInstrument() {
    return this.instrument
  }
}
