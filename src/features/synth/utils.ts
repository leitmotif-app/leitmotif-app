import { isBrowser } from '@/utils'
import { atom, getDefaultStore } from 'jotai'
import { getOctave } from '../theory'

// convert a MIDI.js javascript soundfont file to json
async function parseMidiJsSoundfont(text: string): Promise<{ [key: string]: AudioBuffer }> {
  const marker = text.indexOf('MIDI.Soundfont.')
  if (marker < 0) throw Error('Invalid MIDI.js Soundfont format:')
  const begin = text.indexOf('{', marker)
  const end = text.lastIndexOf('}')
  if (begin < 0 || end < begin) throw Error('Invalid MIDI.js Soundfont format:')
  const jsonText = text.slice(begin, end + 1).replace(/,\s*\}$/, '}')
  let json: { [key: string]: string } = JSON.parse(jsonText)

  const audioBufferPromises = Object.entries(json).map(async ([key, dataUri]) => {
    const base64 = dataUri.slice(dataUri.indexOf(',') + 1)
    const arrayBuf = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer
    const audioBuf = decodeAudio(arrayBuf)
    return [key, await audioBuf]
  })
  const audioBuffers = await Promise.all(audioBufferPromises)
  return Object.fromEntries(audioBuffers)
}

// Makes a promise version that is compatible with Safari.
// For now, Safari only understands callback version.
function decodeAudio(arrayBuf: ArrayBufferLike) {
  return new Promise((res, rej) => {
    getAudioContext().decodeAudioData(arrayBuf as ArrayBuffer, res, rej)
  })
}

let AudioContext: AudioContext | undefined
let MasterLimiter: DynamicsCompressorNode | undefined
function getAudioContext() {
  if (AudioContext === undefined) {
    const AC = window.AudioContext || (window as any).webkitAudioContext
    AudioContext = new AC()
  }
  return AudioContext
}

/**
 * Shared soft-knee limiter before speakers so boosted synth gains (up to 300%)
 * play cleanly without digital clipping on dense chords.
 */
function getOutputDestination(): AudioNode {
  const ctx = getAudioContext()
  if (!MasterLimiter || MasterLimiter.context !== ctx) {
    MasterLimiter = ctx.createDynamicsCompressor()
    MasterLimiter.threshold.value = -6
    MasterLimiter.knee.value = 12
    MasterLimiter.ratio.value = 6
    MasterLimiter.attack.value = 0.003
    MasterLimiter.release.value = 0.14
    MasterLimiter.connect(ctx.destination)
  }
  return MasterLimiter
}

type JotaiStore = ReturnType<typeof getDefaultStore>
let store: JotaiStore = getDefaultStore()
export const audioContextEnabledAtom = atom(true)

export function disableAudioContext() {
  store.set(audioContextEnabledAtom, false)
  resetAudioContext()
}

// When just suspending and resuming an AC, there's a stutter. By completely
// closing and re-minting an AC, all of the audio buffer is reset.
function resetAudioContext() {
  getAudioContext().close()
  AudioContext = undefined
  MasterLimiter = undefined
}
export function enableAudioContext() {
  store.set(audioContextEnabledAtom, true)
}

export function isAudioContextEnabled() {
  return store.get(audioContextEnabledAtom)
}

// The sound fonts need the key in C Major with only flat accidentals.
// No sharps.
function getKeyForSoundfont(note: number) {
  const soundFontIndex = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
  return soundFontIndex[note % 12] + getOctave(note)
}

if (isBrowser()) {
  // iOS 6-8 for touchstart, iOS 9+ for touchend
  document.addEventListener('touchstart', iOSAudioContextFix)
  document.addEventListener('touchend', iOSAudioContextFix)
}

// iOS AC won't allow audio to play on a page unless it was created from a touch event.
function iOSAudioContextFix() {
  const audioContext = getAudioContext()
  if (!audioContext) {
    return
  }

  // Creates an empty buffer and plays it.
  var buffer = audioContext.createBuffer(1, 1, 22050)
  var source = audioContext.createBufferSource()
  source.buffer = buffer
  source.connect(audioContext.destination)

  if (source.start) {
    source.start(0)
  } else if ((source as any).play) {
    ;(source as any).play(0)
  } else if ((source as any).noteOn) {
    ;(source as any).noteOn(0)
  }

  // Remove events
  document.removeEventListener('touchstart', iOSAudioContextFix)
  document.removeEventListener('touchend', iOSAudioContextFix)
}

export { getAudioContext, getOutputDestination, parseMidiJsSoundfont, getKeyForSoundfont }
