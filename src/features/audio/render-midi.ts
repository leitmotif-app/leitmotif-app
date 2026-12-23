import { loadInstrument, soundfonts } from '@/features/synth/loadInstrument'
import { InstrumentName } from '@/features/synth/types'
import { getAudioContext, getKeyForSoundfont } from '@/features/synth/utils'
import { Midi } from '@tonejs/midi'

const TAIL_SECONDS = 1.2
const NOTE_RELEASE_SECONDS = 0.5
const MP3_BITRATE = 192
const MP3_BLOCK_SIZE = 1152

function buildSustainIntervals(
  cc64: Array<{ time: number; value: number }>,
): Array<[number, number]> {
  const intervals: Array<[number, number]> = []
  let activeStart: number | null = null
  const sorted = [...cc64].sort((a, b) => a.time - b.time)
  for (const ev of sorted) {
    const down = ev.value >= 0.5
    if (down && activeStart === null) {
      activeStart = ev.time
    } else if (!down && activeStart !== null) {
      intervals.push([activeStart, ev.time])
      activeStart = null
    }
  }
  if (activeStart !== null) {
    intervals.push([activeStart, Infinity])
  }
  return intervals
}

function getSustainedEndTime(
  noteOffTime: number,
  intervals: Array<[number, number]>,
  maxSongTime: number,
): number {
  for (const [start, end] of intervals) {
    if (noteOffTime >= start && noteOffTime <= end) {
      return Number.isFinite(end) ? Math.max(noteOffTime, end) : maxSongTime
    }
  }
  return noteOffTime
}

function normalizeChannelPair(
  left: Float32Array,
  right?: Float32Array,
): [Float32Array, Float32Array?] {
  let maxAbs = 0
  for (let i = 0; i < left.length; i++) {
    const a = Math.abs(left[i])
    if (a > maxAbs) maxAbs = a
    if (right) {
      const b = Math.abs(right[i])
      if (b > maxAbs) maxAbs = b
    }
  }
  const scale = maxAbs > 0.92 ? 0.92 / maxAbs : 1
  if (scale === 1) {
    return [left, right]
  }
  const outL = new Float32Array(left.length)
  const outR = right ? new Float32Array(right.length) : undefined
  for (let i = 0; i < left.length; i++) {
    outL[i] = left[i] * scale
    if (outR && right) outR[i] = right[i] * scale
  }
  return [outL, outR]
}

async function encodeMp3(audioBuffer: AudioBuffer): Promise<Blob> {
  const { createMp3Encoder } = await import('wasm-media-encoders')
  const encoder = await createMp3Encoder()
  const channels = Math.min(audioBuffer.numberOfChannels, 2) as 1 | 2
  const rawLeft = audioBuffer.getChannelData(0)
  const rawRight = channels > 1 ? audioBuffer.getChannelData(1) : undefined
  const [leftChannel, rightChannel] = normalizeChannelPair(rawLeft, rawRight)

  encoder.configure({ channels, sampleRate: audioBuffer.sampleRate, bitrate: MP3_BITRATE })
  const mp3Chunks: BlobPart[] = []

  for (let i = 0; i < leftChannel.length; i += MP3_BLOCK_SIZE) {
    const leftChunk = leftChannel.subarray(i, i + MP3_BLOCK_SIZE)
    const samples = rightChannel
      ? ([leftChunk, rightChannel.subarray(i, i + MP3_BLOCK_SIZE)] as const)
      : ([leftChunk] as const)
    const mp3Buffer = encoder.encode(samples)
    if (mp3Buffer.length > 0) {
      mp3Chunks.push(mp3Buffer.slice())
    }
  }

  const endBuffer = encoder.finalize()
  if (endBuffer.length > 0) {
    mp3Chunks.push(endBuffer.slice())
  }

  return new Blob(mp3Chunks, { type: 'audio/mpeg' })
}

export async function renderMidiToMp3(
  midiBytes: Uint8Array,
  instrument: InstrumentName,
): Promise<Blob> {
  await loadInstrument(instrument)
  const soundfont = soundfonts[instrument]
  if (!soundfont) {
    throw new Error(`Missing soundfont for ${instrument}.`)
  }

  const midi = new Midi(midiBytes)
  const durationSeconds = Math.max(midi.duration, 0.2)
  const sampleRate = getAudioContext().sampleRate || 44100
  const totalFrames = Math.ceil((durationSeconds + TAIL_SECONDS) * sampleRate)
  const offlineContext = new OfflineAudioContext(2, totalFrames, sampleRate)

  const masterGain = offlineContext.createGain()
  masterGain.gain.value = 0.85
  masterGain.connect(offlineContext.destination)

  midi.tracks.forEach((track) => {
    const sustainIntervals = buildSustainIntervals(track.controlChanges?.[64] ?? [])

    track.notes.forEach((note) => {
      const key = getKeyForSoundfont(note.midi)
      const buffer = soundfont[key]
      if (!buffer) return

      const source = offlineContext.createBufferSource()
      source.buffer = buffer

      const startTime = Math.max(0, note.time)
      const noteOffTime = startTime + Math.max(0.05, note.duration)
      const sustainedReleaseStart = getSustainedEndTime(
        noteOffTime,
        sustainIntervals,
        durationSeconds,
      )
      const maxStopTime = startTime + buffer.duration
      const stopTime = Math.min(maxStopTime, sustainedReleaseStart + NOTE_RELEASE_SECONDS)
      const releaseStart = Math.max(startTime, Math.min(sustainedReleaseStart, stopTime - 0.04))

      const initialGain = Math.max(0.05, Math.min(1, note.velocity))
      const gainNode = offlineContext.createGain()
      gainNode.gain.setValueAtTime(initialGain, startTime)
      gainNode.gain.setValueAtTime(initialGain, releaseStart)
      gainNode.gain.exponentialRampToValueAtTime(0.004, stopTime)

      source.connect(gainNode)
      gainNode.connect(masterGain)

      source.start(startTime)
      source.stop(stopTime + 0.01)
    })
  })

  const rendered = await offlineContext.startRendering()
  return encodeMp3(rendered)
}
