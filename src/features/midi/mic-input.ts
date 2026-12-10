import midiState from './index'

let micStream: MediaStream | null = null
let micCtx: AudioContext | null = null
let rafId: number | null = null
let currentNote: number | null = null
let pendingNote: number | null = null
let pendingFrames = 0

function autoCorrelate(buf: Float32Array, sampleRate: number): number | null {
  let energy = 0
  for (let i = 0; i < buf.length; i++) {
    energy += buf[i] * buf[i]
  }
  const rms = Math.sqrt(energy / buf.length)
  if (rms < 0.03 || energy === 0) return null

  const minLag = Math.floor(sampleRate / 4200) // ~C8
  const maxLag = Math.min(buf.length - 1, Math.floor(sampleRate / 27)) // ~A0

  let bestLag = -1
  let bestCorr = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0
    for (let i = 0; i < buf.length - lag; i++) {
      corr += buf[i] * buf[i + lag]
    }
    if (corr > bestCorr) {
      bestCorr = corr
      bestLag = lag
    }
  }

  // Reject noisy/non-periodic sounds (speech, room noise) with low periodicity
  if (bestLag <= 0 || bestCorr / energy < 0.72) return null
  return sampleRate / bestLag
}

export function isMicInputActive(): boolean {
  return micStream !== null
}

export async function startMicInput(): Promise<void> {
  if (micStream) return
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone requires HTTPS or localhost')
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  const source = ctx.createMediaStreamSource(stream)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  source.connect(analyser)

  micStream = stream
  micCtx = ctx

  const buf = new Float32Array(analyser.fftSize)
  const tick = () => {
    if (!micStream) return
    analyser.getFloatTimeDomainData(buf)
    const freq = autoCorrelate(buf, ctx.sampleRate)
    const midi = freq ? Math.round(69 + 12 * Math.log2(freq / 440)) : null
    const validMidi = midi !== null && midi >= 21 && midi <= 108 ? midi : null

    if (validMidi === null) {
      pendingNote = null
      pendingFrames = 0
      if (currentNote !== null) {
        midiState.release(currentNote)
        currentNote = null
      }
    } else if (validMidi === currentNote) {
      pendingNote = null
      pendingFrames = 0
    } else if (validMidi === pendingNote) {
      pendingFrames++
      if (pendingFrames >= 3) {
        if (currentNote !== null) {
          midiState.release(currentNote)
        }
        currentNote = validMidi
        midiState.press(validMidi, 80)
        pendingNote = null
        pendingFrames = 0
      }
    } else {
      pendingNote = validMidi
      pendingFrames = 1
    }

    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
}

export function stopMicInput(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  if (currentNote !== null) {
    midiState.release(currentNote)
    currentNote = null
  }
  pendingNote = null
  pendingFrames = 0
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop())
    micStream = null
  }
  if (micCtx) {
    void micCtx.close()
    micCtx = null
  }
}
