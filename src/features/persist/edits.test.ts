import type { Song } from '@/types'
import { describe, expect, test } from 'bun:test'
import { applySongEdits } from './edits'

function makeSong(): Song {
  return {
    tracks: { 0: { name: 'RH' }, 1: { name: 'LH' } },
    duration: 2,
    measures: [{ type: 'measure', number: 1, time: 0, duration: 2 }],
    notes: [
      { type: 'note', midiNote: 60, track: 0, time: 0, duration: 0.5, measure: 1 },
      { type: 'note', midiNote: 64, track: 0, time: 0.5, duration: 0.5, measure: 1 },
    ],
    bpms: [{ time: 0, bpm: 120 }],
    timeSignature: { numerator: 4, denominator: 4 },
    items: [],
    ppq: 480,
    secondsToTicks: (s) => s * 960,
    ticksToSeconds: (t) => t / 960,
  }
}

describe('song note edits', () => {
  test('applies pitch, track/hand, and delete edits without mutating original song', () => {
    const song = makeSong()
    const edited = applySongEdits(song, {
      0: { midiNote: 62, track: 1 },
      1: { deleted: true },
    })

    // Original untouched
    expect(song.notes.length).toBe(2)
    expect(song.notes[0].midiNote).toBe(60)
    expect(song.notes[0].track).toBe(0)

    // Edited reflects pitch shift, track change, and deletion
    expect(edited.notes.length).toBe(1)
    expect(edited.notes[0].midiNote).toBe(62)
    expect(edited.notes[0].track).toBe(1)
  })
})
