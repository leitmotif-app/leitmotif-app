import { Song } from '@/types'
import { describe, expect, test } from 'bun:test'
import {
  buildScoreModel,
  decomposeSlots,
  getStaffRow,
  rebalanceSongAccompanimentHands,
  ScoreChordEvent,
  ScoreRestEvent,
  spellMidiNote,
} from './score-model'

function makeTestSong(overrides: Partial<Song> = {}): Song {
  return {
    tracks: { 0: { name: 'RH' }, 1: { name: 'LH' } },
    duration: 4,
    measures: [
      { type: 'measure', number: 1, time: 0, duration: 2 },
      { type: 'measure', number: 2, time: 2, duration: 2 },
    ],
    notes: [],
    bpms: [{ time: 0, bpm: 120 }],
    timeSignature: { numerator: 4, denominator: 4 },
    keySignature: 'C',
    items: [],
    ppq: 480,
    secondsToTicks: (s) => s * 960,
    ticksToSeconds: (t) => t / 960,
    ...overrides,
  }
}

describe('score-model', () => {
  test('decomposeSlots breaks standard and compound durations accurately', () => {
    expect(decomposeSlots(8)).toEqual([{ slots: 8, durationType: 'quarter', dotted: false }])
    expect(decomposeSlots(12)).toEqual([{ slots: 12, durationType: 'quarter', dotted: true }])
    expect(decomposeSlots(20)).toEqual([
      { slots: 16, durationType: 'half', dotted: false },
      { slots: 4, durationType: 'eighth', dotted: false },
    ])
  })

  test('spellMidiNote respects key signatures and staff rows', () => {
    // F#4 in G major is diatonic (step F, alter +1)
    expect(spellMidiNote(66, 'G')).toEqual({ step: 'F', octave: 4, alter: 1 })
    // Bb3 in F major is diatonic (step B, alter -1)
    expect(spellMidiNote(58, 'F')).toEqual({ step: 'B', octave: 3, alter: -1 })
    // F5 is top line (row 0) of treble clef; E4 is bottom line (row 8)
    expect(getStaffRow('F', 5, 'treble')).toBe(0)
    expect(getStaffRow('E', 4, 'treble')).toBe(8)
    // A3 is top line (row 0) of bass clef; G2 is bottom line (row 8)
    expect(getStaffRow('A', 3, 'bass')).toBe(0)
    expect(getStaffRow('G', 2, 'bass')).toBe(8)
  })

  test('groups simultaneous notes into chords and inserts whole-measure rests on empty staves', () => {
    const song = makeTestSong({
      notes: [
        { type: 'note', midiNote: 60, track: 0, time: 0, duration: 0.5, measure: 1 },
        { type: 'note', midiNote: 64, track: 0, time: 0, duration: 0.5, measure: 1 },
        { type: 'note', midiNote: 67, track: 0, time: 0, duration: 0.5, measure: 1 },
      ],
    })
    const model = buildScoreModel(song, {
      keySignature: 'C',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    expect(model.measures.length).toBe(2)
    // Measure 1 treble starts with a C major quarter-note chord followed by rests
    const firstEvent = model.measures[0].treble.events[0] as ScoreChordEvent
    expect(firstEvent.kind).toBe('chord')
    expect(firstEvent.durationType).toBe('quarter')
    expect(firstEvent.notes.map((n) => n.midiNote)).toEqual([60, 64, 67])

    // Measure 1 bass is empty -> single whole-measure rest
    const bassEvents = model.measures[0].bass.events
    expect(bassEvents.length).toBe(1)
    expect((bassEvents[0] as ScoreRestEvent).isWholeMeasureRest).toBe(true)
  })

  test('beams four eighth notes per half-bar in 4/4 and splits at the middle of the measure', () => {
    // At 120 BPM, 1 quarter = 0.5s, 1 eighth = 0.25s. Beats 1-2 = [0..1.0), beats 3-4 = [1.0..2.0)
    const song = makeTestSong({
      notes: [
        { type: 'note', midiNote: 60, track: 0, time: 0.0, duration: 0.25, measure: 1 },
        { type: 'note', midiNote: 62, track: 0, time: 0.25, duration: 0.25, measure: 1 },
        { type: 'note', midiNote: 64, track: 0, time: 0.5, duration: 0.25, measure: 1 },
        { type: 'note', midiNote: 65, track: 0, time: 0.75, duration: 0.25, measure: 1 },
        { type: 'note', midiNote: 67, track: 0, time: 1.0, duration: 0.25, measure: 1 },
        { type: 'note', midiNote: 69, track: 0, time: 1.25, duration: 0.25, measure: 1 },
      ],
    })
    const model = buildScoreModel(song, {
      keySignature: 'C',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    const beamGroups = model.measures[0].treble.beamGroups
    expect(beamGroups.length).toBe(2)
    expect(beamGroups[0].eventIndices).toEqual([0, 1, 2, 3])
    expect(beamGroups[1].eventIndices).toEqual([4, 5])
  })

  test('splits notes crossing barlines with ties', () => {
    // Note starts on beat 4 of measure 1 (1.5s) and lasts 1.0s (into beat 1 of measure 2)
    const song = makeTestSong({
      notes: [{ type: 'note', midiNote: 60, track: 0, time: 1.5, duration: 1.0, measure: 1 }],
    })
    const model = buildScoreModel(song, {
      keySignature: 'C',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    const m1Chords = model.measures[0].treble.events.filter(
      (e): e is ScoreChordEvent => e.kind === 'chord',
    )
    const m2Chords = model.measures[1].treble.events.filter(
      (e): e is ScoreChordEvent => e.kind === 'chord',
    )
    expect(m1Chords[0].notes[0].tieToNext).toBe(true)
    expect(m2Chords[0].notes[0].tieFromPrev).toBe(true)
  })

  test('tracks per-measure accidental state and omits redundant accidentals', () => {
    const song = makeTestSong({
      notes: [
        // Two F#4s in measure 1, then F4 natural in measure 1
        { type: 'note', midiNote: 66, track: 0, time: 0.0, duration: 0.5, measure: 1 },
        { type: 'note', midiNote: 66, track: 0, time: 0.5, duration: 0.5, measure: 1 },
        { type: 'note', midiNote: 65, track: 0, time: 1.0, duration: 0.5, measure: 1 },
      ],
    })
    const model = buildScoreModel(song, {
      keySignature: 'C',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    const chords = model.measures[0].treble.events.filter(
      (e): e is ScoreChordEvent => e.kind === 'chord',
    )
    expect(chords[0].notes[0].accidental).toBe('sharp')
    expect(chords[1].notes[0].accidental).toBeUndefined()
    expect(chords[2].notes[0].accidental).toBe('natural')
  })

  test('detects MIDI triplet beam groups from raw onset timestamps', () => {
    const beatDur = 0.5
    const song = makeTestSong({
      notes: [
        // Beat 1: eighth-note triplet (0, 1/3, 2/3 of 0.5s beat)
        { type: 'note', midiNote: 64, track: 0, time: 0, duration: beatDur / 3, measure: 1 },
        {
          type: 'note',
          midiNote: 66,
          track: 0,
          time: beatDur / 3,
          duration: beatDur / 3,
          measure: 1,
        },
        {
          type: 'note',
          midiNote: 67,
          track: 0,
          time: (2 * beatDur) / 3,
          duration: beatDur / 3,
          measure: 1,
        },
        // Beat 2: straight eighth notes (should NOT be marked as tuplet)
        { type: 'note', midiNote: 69, track: 0, time: beatDur, duration: beatDur / 2, measure: 1 },
        {
          type: 'note',
          midiNote: 67,
          track: 0,
          time: beatDur * 1.5,
          duration: beatDur / 2,
          measure: 1,
        },
      ],
    })
    const model = buildScoreModel(song, {
      keySignature: 'C',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    const beams = model.measures[0].treble.beamGroups
    const tripletBeam = beams.find((b) => b.tuplet === 3)
    expect(tripletBeam).toBeDefined()
    expect(tripletBeam?.eventIndices.length).toBe(3)
    expect(tripletBeam?.maxBeams).toBe(1)
    expect(beams.some((b) => b.tuplet === undefined)).toBe(true)
  })

  test('rebalances low/middle accompaniment chords from treble to bass when LH holds only a downbeat bass note', () => {
    const song = makeTestSong({
      timeSignature: { numerator: 3, denominator: 4 },
      measures: [
        { type: 'measure', number: 1, time: 0, duration: 1.5 },
        { type: 'measure', number: 2, time: 1.5, duration: 1.5 },
      ],
      notes: [
        // Measure 1 (like Gymnopédie bar 1): LH bass G2 on beat 1, RH chord B3-D4-F#4 on beat 2
        { type: 'note', midiNote: 43, track: 1, time: 0.0, duration: 1.5, measure: 1 },
        { type: 'note', midiNote: 59, track: 0, time: 0.5, duration: 1.0, measure: 1 },
        { type: 'note', midiNote: 62, track: 0, time: 0.5, duration: 1.0, measure: 1 },
        { type: 'note', midiNote: 66, track: 0, time: 0.5, duration: 1.0, measure: 1 },
        // Measure 2 (like Gymnopédie bar 5): LH bass G2, RH chord B3-D4-F#4 + melody F#5 on beat 2
        { type: 'note', midiNote: 43, track: 1, time: 1.5, duration: 1.5, measure: 2 },
        { type: 'note', midiNote: 59, track: 0, time: 2.0, duration: 1.0, measure: 2 },
        { type: 'note', midiNote: 62, track: 0, time: 2.0, duration: 1.0, measure: 2 },
        { type: 'note', midiNote: 66, track: 0, time: 2.0, duration: 1.0, measure: 2 },
        { type: 'note', midiNote: 78, track: 0, time: 2.0, duration: 0.5, measure: 2 },
        { type: 'note', midiNote: 81, track: 0, time: 2.5, duration: 0.5, measure: 2 },
      ],
    })
    const model = buildScoreModel(song, {
      keySignature: 'D',
      transpose: 0,
      hand: 'both',
      hands: { 0: { hand: 'right' }, 1: { hand: 'left' } },
    })

    // Measure 1: treble should rest (only whole-measure rest), bass holds bass note + chord
    expect(model.measures[0].treble.events.every((e) => e.kind === 'rest')).toBe(true)
    const m1BassChords = model.measures[0].bass.events.filter(
      (e): e is ScoreChordEvent => e.kind === 'chord',
    )
    expect(m1BassChords.length).toBeGreaterThanOrEqual(2)

    // Measure 2: treble keeps ONLY the melody (F#5, A5), bass receives B3-D4-F#4
    const m2TrebleMidis = model.measures[1].treble.events
      .filter((e): e is ScoreChordEvent => e.kind === 'chord')
      .flatMap((c) => c.notes.map((n) => n.midiNote))
    expect(m2TrebleMidis).toEqual([78, 81])
  })

  test('rebalanceSongAccompanimentHands updates both song.notes and song.items', () => {
    const bassNote = {
      type: 'note' as const,
      track: 1,
      midiNote: 43,
      time: 0,
      duration: 2.3,
      measure: 1,
      velocity: 60,
    }
    const chordB = {
      type: 'note' as const,
      track: 0,
      midiNote: 59,
      time: 0.8,
      duration: 1.5,
      measure: 1,
      velocity: 60,
    }
    const chordD = {
      type: 'note' as const,
      track: 0,
      midiNote: 62,
      time: 0.8,
      duration: 1.5,
      measure: 1,
      velocity: 60,
    }
    const chordF = {
      type: 'note' as const,
      track: 0,
      midiNote: 66,
      time: 0.8,
      duration: 1.5,
      measure: 1,
      velocity: 60,
    }
    const melody = {
      type: 'note' as const,
      track: 0,
      midiNote: 78,
      time: 0.8,
      duration: 0.8,
      measure: 1,
      velocity: 70,
    }
    const measures = [{ type: 'measure' as const, number: 1, time: 0, duration: 2.4 }]
    const notes = [bassNote, chordB, chordD, chordF, melody]
    const song: Song = {
      timeSignature: { numerator: 3, denominator: 4 },
      keySignature: 'D',
      tracks: {
        0: { instrument: 'acoustic grand piano', program: 0 },
        1: { instrument: 'acoustic grand piano', program: 0 },
      },
      bpms: [{ time: 0, bpm: 75 }],
      measures,
      notes,
      items: [...measures, ...notes],
      duration: 2.4,
      ppq: 480,
      secondsToTicks: (s: number) => Math.round(s * 600),
      ticksToSeconds: (t: number) => t / 600,
    }

    const fixed = rebalanceSongAccompanimentHands(song)
    const itemNotes = fixed.items.filter((item) => item.type === 'note')

    expect(fixed.notes.filter((n) => n.track === 1).map((n) => n.midiNote)).toEqual([
      43, 59, 62, 66,
    ])
    expect(fixed.notes.filter((n) => n.track === 0).map((n) => n.midiNote)).toEqual([78])
    expect(itemNotes.filter((n) => n.track === 1).map((n) => n.midiNote)).toEqual([43, 59, 62, 66])
    expect(itemNotes.filter((n) => n.track === 0).map((n) => n.midiNote)).toEqual([78])
  })
})
