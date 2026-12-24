import type { Song } from '@/types'

/**
 * Estimate a piece's playing difficulty on a 1..10 scale from real note data:
 * note density, simultaneous chord density, pitch span, melodic leaps, and rapid runs.
 */
export function estimateSongDifficulty(song: Song): number {
  const notes = song.notes
  if (!notes || notes.length === 0) return 1

  const sorted = [...notes].sort((a, b) => a.time - b.time)
  const firstTime = sorted[0].time
  const lastEnd = sorted.reduce((max, n) => Math.max(max, n.time + Math.max(0.05, n.duration)), 0)
  const spanSec = Math.max(4, song.duration || lastEnd - firstTime)

  // 1. Note density (notes per second)
  const nps = sorted.length / spanSec
  const densityScore = Math.min(3.5, Math.max(0, (nps - 0.8) / 2.2))

  // 2. Simultaneous polyphony (average chord size per 60ms onset cluster)
  let clusters = 0
  let maxCluster = 1
  let curSize = 1
  let curTime = sorted[0].time
  let fastSteps = 0
  let leapSum = 0
  let stepCount = 0

  let minMidi = sorted[0].midiNote
  let maxMidi = sorted[0].midiNote

  for (let i = 1; i < sorted.length; i++) {
    const n = sorted[i]
    if (n.midiNote < minMidi) minMidi = n.midiNote
    if (n.midiNote > maxMidi) maxMidi = n.midiNote

    const dt = n.time - curTime
    if (dt <= 0.06) {
      curSize++
      if (curSize > maxCluster) maxCluster = curSize
    } else {
      clusters++
      if (dt < 0.16) fastSteps++
      const leap = Math.abs(n.midiNote - sorted[i - 1].midiNote)
      leapSum += Math.min(24, leap)
      stepCount++
      curSize = 1
      curTime = n.time
    }
  }
  clusters++

  const avgPolyphony = sorted.length / Math.max(1, clusters)
  const polyScore = Math.min(2.2, Math.max(0, (avgPolyphony - 1) * 0.85))
  const peakChordScore = Math.min(0.8, Math.max(0, (maxCluster - 3) * 0.2))

  // 3. Register / hand stretch
  const pitchSpan = maxMidi - minMidi
  const spanScore = Math.min(1.5, Math.max(0, (pitchSpan - 18) / 28))

  // 4. Rapid note transitions & average leap size
  const fastRatio = fastSteps / Math.max(1, stepCount)
  const speedScore = Math.min(1.4, fastRatio * 3.2)
  const avgLeap = leapSum / Math.max(1, stepCount)
  const leapScore = Math.min(1.0, Math.max(0, (avgLeap - 4) / 10))

  const raw = 1 + densityScore + polyScore + peakChordScore + spanScore + speedScore + leapScore
  return Math.max(1, Math.min(10, Math.round(raw)))
}
