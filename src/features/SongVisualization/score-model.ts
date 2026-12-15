import { getKeyDetails, KEY_SIGNATURE, transposeMidi } from '@/features/theory'
import { Clef, Hand, HandSettings, Song, SongMeasure, SongNote } from '@/types'

export type DurationType = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'
export type AccidentalType = 'sharp' | 'flat' | 'natural'
export type DynamicMarking = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff'

function velocityToDynamic(velocity: number): DynamicMarking {
  if (velocity < 28) return 'ppp'
  if (velocity < 44) return 'pp'
  if (velocity < 60) return 'p'
  if (velocity < 76) return 'mp'
  if (velocity < 92) return 'mf'
  if (velocity < 108) return 'f'
  if (velocity < 120) return 'ff'
  return 'fff'
}

export type ScoreNoteHead = {
  noteIndex: number
  midiNote: number
  originalMidiNote: number
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'
  octave: number
  /** Diatonic staff row offset from the top line of the clef (0 = top line, 8 = bottom line). */
  staffRow: number
  accidental?: AccidentalType
  tieFromPrev: boolean
  tieToNext: boolean
  track: number
  /** Original SongNote start & end time in seconds for sounding-note emphasis. */
  noteStartTime: number
  noteEndTime: number
  finger?: 1 | 2 | 3 | 4 | 5
}

export type ScoreChordEvent = {
  kind: 'chord'
  startSlot: number
  slots: number
  startTime: number
  endTime: number
  durationType: DurationType
  dotted: boolean
  notes: ScoreNoteHead[]
  beamGroupId?: number
  beamCount: number
}

export type ScoreRestEvent = {
  kind: 'rest'
  startSlot: number
  slots: number
  startTime: number
  endTime: number
  durationType: DurationType
  dotted: boolean
  isWholeMeasureRest: boolean
}

export type ScoreEvent = ScoreChordEvent | ScoreRestEvent

export type ScoreBeamGroup = {
  id: number
  clef: Clef
  eventIndices: number[]
  maxBeams: number
}

export type ScoreStaffMeasure = {
  clef: Clef
  events: ScoreEvent[]
  beamGroups: ScoreBeamGroup[]
}

export type ScoreMeasureData = {
  number: number
  index: number
  startTime: number
  duration: number
  endTime: number
  totalSlots: number
  timeSignature: { numerator: number; denominator: number }
  timeSignatureChanged: boolean
  dynamic?: DynamicMarking
  treble: ScoreStaffMeasure
  bass: ScoreStaffMeasure
}

export type ScoreModel = {
  measures: ScoreMeasureData[]
  keySignature: KEY_SIGNATURE
  totalDuration: number
}

export const SUBDIVISIONS_PER_QUARTER = 8 // 32nd-note grid

const STEP_INDEX: Record<ScoreNoteHead['step'], number> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
}

const NATURAL_PITCH_CLASS: Record<ScoreNoteHead['step'], number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

const TREBLE_TOP_ROW = 5 * 7 + STEP_INDEX.F // F5
const BASS_TOP_ROW = 3 * 7 + STEP_INDEX.A // A3

const DURATION_TABLE: Array<{ slots: number; durationType: DurationType; dotted: boolean }> = [
  { slots: 32, durationType: 'whole', dotted: false },
  { slots: 24, durationType: 'half', dotted: true },
  { slots: 16, durationType: 'half', dotted: false },
  { slots: 12, durationType: 'quarter', dotted: true },
  { slots: 8, durationType: 'quarter', dotted: false },
  { slots: 6, durationType: 'eighth', dotted: true },
  { slots: 4, durationType: 'eighth', dotted: false },
  { slots: 3, durationType: '16th', dotted: true },
  { slots: 2, durationType: '16th', dotted: false },
  { slots: 1, durationType: '32nd', dotted: false },
]

export function decomposeSlots(
  totalSlots: number,
  allowDotted = true,
): Array<{ slots: number; durationType: DurationType; dotted: boolean }> {
  const result: Array<{ slots: number; durationType: DurationType; dotted: boolean }> = []
  let remaining = Math.max(0, Math.round(totalSlots))
  while (remaining > 0) {
    const match = DURATION_TABLE.find(
      (entry) => entry.slots <= remaining && (allowDotted || !entry.dotted),
    )
    if (!match) {
      break
    }
    result.push(match)
    remaining -= match.slots
  }
  return result
}

export function getBeamCount(durationType: DurationType): number {
  switch (durationType) {
    case 'eighth':
      return 1
    case '16th':
      return 2
    case '32nd':
      return 3
    default:
      return 0
  }
}

type PitchSpelling = {
  step: ScoreNoteHead['step']
  octave: number
  alter: -1 | 0 | 1
}

/**
 * Compute musically accurate diatonic spelling (step, octave, alter) for a MIDI note
 * in a given key signature.
 */
export function spellMidiNote(midiNote: number, keySignature: KEY_SIGNATURE): PitchSpelling {
  const details = getKeyDetails(keySignature)
  const keyAlter: Partial<Record<ScoreNoteHead['step'], -1 | 1>> = {}
  for (const note of details.notes) {
    keyAlter[note] = details.type === 'flat' ? -1 : 1
  }

  const pitchClass = ((midiNote % 12) + 12) % 12
  const baseOctave = Math.floor(midiNote / 12) - 1

  // First check if pitchClass matches a diatonic scale degree of the key signature.
  const steps: ScoreNoteHead['step'][] = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
  for (const step of steps) {
    const alter = keyAlter[step] ?? 0
    const pc = (NATURAL_PITCH_CLASS[step] + alter + 12) % 12
    if (pc === pitchClass) {
      let octave = baseOctave
      // Handle enharmonic octave boundary cases (Cb -> octave+1, B# -> octave-1)
      if (step === 'C' && alter === -1 && pitchClass === 11) {
        octave = baseOctave + 1
      } else if (step === 'B' && alter === 1 && pitchClass === 0) {
        octave = baseOctave - 1
      }
      return { step, octave, alter }
    }
  }

  // Chromatic alteration outside key signature: check natural white keys first.
  for (const step of steps) {
    if (NATURAL_PITCH_CLASS[step] === pitchClass) {
      return { step, octave: baseOctave, alter: 0 }
    }
  }

  // Otherwise spell with sharp or flat matching key signature preference.
  if (details.type === 'flat') {
    const flatMap: Record<number, ScoreNoteHead['step']> = {
      1: 'D',
      3: 'E',
      6: 'G',
      8: 'A',
      10: 'B',
    }
    return { step: flatMap[pitchClass] ?? 'C', octave: baseOctave, alter: -1 }
  } else {
    const sharpMap: Record<number, ScoreNoteHead['step']> = {
      1: 'C',
      3: 'D',
      6: 'F',
      8: 'G',
      10: 'A',
    }
    return { step: sharpMap[pitchClass] ?? 'C', octave: baseOctave, alter: 1 }
  }
}

export function getStaffRow(
  step: ScoreNoteHead['step'],
  octave: number,
  clef: Clef,
): number {
  const diatonicRow = octave * 7 + STEP_INDEX[step]
  const topRow = clef === 'treble' ? TREBLE_TOP_ROW : BASS_TOP_ROW
  return topRow - diatonicRow
}

type NoteSegment = {
  noteIndex: number
  midiNote: number
  originalMidiNote: number
  track: number
  startSlot: number
  endSlot: number
  tieFromPrev: boolean
  tieToNext: boolean
  noteStartTime: number
  noteEndTime: number
  finger?: 1 | 2 | 3 | 4 | 5
}

function getTimeSignatureAt(
  song: Song,
  time: number,
): { numerator: number; denominator: number } {
  const list = song.timeSignatures
  if (list && list.length > 0) {
    let active = list[0]
    for (const ts of list) {
      if (ts.time <= time + 1e-4) {
        active = ts
      } else {
        break
      }
    }
    return { numerator: active.numerator, denominator: active.denominator }
  }
  return song.timeSignature ?? { numerator: 4, denominator: 4 }
}

function getMeasureTotalSlots(timeSignature: { numerator: number; denominator: number }): number {
  const raw = (timeSignature.numerator * 32) / timeSignature.denominator
  return Math.max(4, Math.round(raw))
}

function getBeatGroupSlots(timeSignature: { numerator: number; denominator: number }): number {
  // Compound meters (6/8, 9/8, 12/8): beam in dotted-quarter groups (12 thirty-second slots)
  if (timeSignature.denominator === 8 && timeSignature.numerator % 3 === 0) {
    return 12
  }
  // Simple meters: beam in quarter-note groups (8 thirty-second slots)
  return SUBDIVISIONS_PER_QUARTER
}

/**
 * Determine whether each track is strongly treble-dominant, strongly bass-dominant,
 * or spans both registers ('split' at Middle C = MIDI 60).
 */
export function computeTrackDominantClefs(
  notes: SongNote[],
  transpose: number,
): Map<number, Clef | 'split'> {
  const counts = new Map<number, { treble: number; bass: number }>()
  for (const n of notes) {
    const midi = transposeMidi(n.midiNote, transpose)
    let entry = counts.get(n.track)
    if (!entry) {
      entry = { treble: 0, bass: 0 }
      counts.set(n.track, entry)
    }
    if (midi >= 60) {
      entry.treble++
    } else {
      entry.bass++
    }
  }
  const result = new Map<number, Clef | 'split'>()
  for (const [track, { treble, bass }] of counts) {
    const total = treble + bass
    if (total === 0) continue
    if (treble / total >= 0.85) {
      result.set(track, 'treble')
    } else if (bass / total >= 0.85) {
      result.set(track, 'bass')
    } else {
      result.set(track, 'split')
    }
  }
  return result
}

function resolveNoteClef(
  note: SongNote,
  transposedMidi: number,
  hand: Hand,
  hands: HandSettings,
  trackClefs: Map<number, Clef | 'split'>,
): Clef | null {
  const assignedHand = hands[note.track]?.hand
  const showLeft = hand === 'both' || hand === 'left'
  const showRight = hand === 'both' || hand === 'right'

  if (assignedHand === 'none') {
    return null
  }
  if (assignedHand === 'right' && !showRight) {
    return null
  }
  if (assignedHand === 'left' && !showLeft) {
    return null
  }

  const trackMode = trackClefs.get(note.track)
  if (trackMode === 'treble' || trackMode === 'bass') {
    return trackMode
  }

  // Track spans both registers (or has no dominant clef): split at Middle C (MIDI 60)
  return transposedMidi >= 60 ? 'treble' : 'bass'
}

function buildStaffMeasure(
  clef: Clef,
  segments: NoteSegment[],
  measure: SongMeasure,
  totalSlots: number,
  timeSignature: { numerator: number; denominator: number },
  keySignature: KEY_SIGNATURE,
): ScoreStaffMeasure {
  const measureEnd = measure.time + measure.duration
  const slotToTime = (slot: number) =>
    measure.time + (measure.duration * slot) / Math.max(1, totalSlots)

  if (segments.length === 0) {
    return {
      clef,
      events: [
        {
          kind: 'rest',
          startSlot: 0,
          slots: totalSlots,
          startTime: measure.time,
          endTime: measureEnd,
          durationType: 'whole',
          dotted: false,
          isWholeMeasureRest: true,
        },
      ],
      beamGroups: [],
    }
  }

  // Group segments by quantized startSlot.
  const byStartSlot = new Map<number, NoteSegment[]>()
  for (const seg of segments) {
    const existing = byStartSlot.get(seg.startSlot)
    if (existing) {
      // Deduplicate identical pitches at the same slot
      if (!existing.some((s) => s.midiNote === seg.midiNote)) {
        existing.push(seg)
      }
    } else {
      byStartSlot.set(seg.startSlot, [seg])
    }
  }

  const sortedStarts = Array.from(byStartSlot.keys()).sort((a, b) => a - b)

  // Track active accidentals per (step, octave) within this measure.
  const keyDetails = getKeyDetails(keySignature)
  const keyDefaultAlter: Partial<Record<ScoreNoteHead['step'], -1 | 1>> = {}
  for (const n of keyDetails.notes) {
    keyDefaultAlter[n] = keyDetails.type === 'flat' ? -1 : 1
  }
  const activeAccidental = new Map<string, -1 | 0 | 1>()

  const resolveAccidental = (
    step: ScoreNoteHead['step'],
    octave: number,
    alter: -1 | 0 | 1,
    tieFromPrev: boolean,
  ): AccidentalType | undefined => {
    const key = `${step}${octave}`
    const current = activeAccidental.has(key)
      ? activeAccidental.get(key)!
      : (keyDefaultAlter[step] ?? 0)
    if (alter !== current) {
      activeAccidental.set(key, alter)
      if (tieFromPrev) {
        return undefined
      }
      if (alter === 1) return 'sharp'
      if (alter === -1) return 'flat'
      return 'natural'
    }
    return undefined
  }

  const events: ScoreEvent[] = []
  let cursorSlot = 0

  const emitRests = (fromSlot: number, toSlot: number) => {
    const gap = toSlot - fromSlot
    if (gap <= 0) return
    let s = fromSlot
    for (const part of decomposeSlots(gap, true)) {
      events.push({
        kind: 'rest',
        startSlot: s,
        slots: part.slots,
        startTime: slotToTime(s),
        endTime: slotToTime(s + part.slots),
        durationType: part.durationType,
        dotted: part.dotted,
        isWholeMeasureRest: false,
      })
      s += part.slots
    }
  }

  for (let i = 0; i < sortedStarts.length; i++) {
    const startSlot = sortedStarts[i]
    const nextStart = i + 1 < sortedStarts.length ? sortedStarts[i + 1] : totalSlots
    const group = byStartSlot.get(startSlot)!

    if (startSlot > cursorSlot) {
      emitRests(cursorSlot, startSlot)
      cursorSlot = startSlot
    }

    const maxEnd = Math.max(...group.map((g) => g.endSlot))
    const clampedEnd = Math.min(nextStart, Math.max(startSlot + 1, Math.min(totalSlots, maxEnd)))
    const chordSlots = Math.max(1, clampedEnd - startSlot)

    const parts = decomposeSlots(chordSlots, true)
    let partStart = startSlot

    for (let p = 0; p < parts.length; p++) {
      const part = parts[p]
      const isFirstPart = p === 0
      const isLastPart = p === parts.length - 1

      const noteHeads: ScoreNoteHead[] = group
        .map((seg) => {
          const spelling = spellMidiNote(seg.midiNote, keySignature)
          const tieFromPrev = isFirstPart ? seg.tieFromPrev : true
          const tieToNext = isLastPart ? seg.tieToNext : true
          const accidental = isFirstPart
            ? resolveAccidental(spelling.step, spelling.octave, spelling.alter, tieFromPrev)
            : undefined

          return {
            noteIndex: seg.noteIndex,
            midiNote: seg.midiNote,
            originalMidiNote: seg.originalMidiNote,
            step: spelling.step,
            octave: spelling.octave,
            staffRow: getStaffRow(spelling.step, spelling.octave, clef),
            accidental,
            tieFromPrev,
            tieToNext,
            track: seg.track,
            noteStartTime: seg.noteStartTime,
            noteEndTime: seg.noteEndTime,
            finger: seg.finger,
          }
        })
        .sort((a, b) => a.midiNote - b.midiNote)

      events.push({
        kind: 'chord',
        startSlot: partStart,
        slots: part.slots,
        startTime: slotToTime(partStart),
        endTime: slotToTime(partStart + part.slots),
        durationType: part.durationType,
        dotted: part.dotted,
        notes: noteHeads,
        beamCount: getBeamCount(part.durationType),
      })

      partStart += part.slots
    }

    cursorSlot = partStart
  }

  if (cursorSlot < totalSlots) {
    emitRests(cursorSlot, totalSlots)
  }

  // Group consecutive beamable chords within the same beat group.
  const beatGroupSlots = getBeatGroupSlots(timeSignature)
  const beamGroups: ScoreBeamGroup[] = []
  let nextBeamGroupId = 1
  let currentGroupIndices: number[] = []
  let currentBeatBucket = -1

  const flushBeamGroup = () => {
    if (currentGroupIndices.length >= 2) {
      const id = nextBeamGroupId++
      let maxBeams = 1
      for (const idx of currentGroupIndices) {
        const ev = events[idx] as ScoreChordEvent
        ev.beamGroupId = id
        maxBeams = Math.max(maxBeams, ev.beamCount)
      }
      beamGroups.push({
        id,
        clef,
        eventIndices: [...currentGroupIndices],
        maxBeams,
      })
    }
    currentGroupIndices = []
    currentBeatBucket = -1
  }

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]
    if (ev.kind === 'chord' && ev.beamCount > 0) {
      const bucket = Math.floor(ev.startSlot / beatGroupSlots)
      if (currentGroupIndices.length > 0 && bucket !== currentBeatBucket) {
        flushBeamGroup()
      }
      currentBeatBucket = bucket
      currentGroupIndices.push(i)
    } else {
      flushBeamGroup()
    }
  }
  flushBeamGroup()

  return { clef, events, beamGroups }
}

/**
 * Build a unified quantized ScoreModel from any Song.
 */
export function buildScoreModel(
  song: Song,
  options: {
    keySignature: KEY_SIGNATURE
    transpose: number
    hand: Hand
    hands: HandSettings
  },
): ScoreModel {
  const { keySignature, transpose, hand, hands } = options
  const measures = song.measures ?? []

  if (measures.length === 0) {
    return { measures: [], keySignature, totalDuration: song.duration }
  }

  // Prepare per-measure buckets for treble and bass segments.
  const trebleBuckets: NoteSegment[][] = measures.map(() => [])
  const bassBuckets: NoteSegment[][] = measures.map(() => [])
  const measureVelSums = new Array<number>(measures.length).fill(0)
  const measureVelCounts = new Array<number>(measures.length).fill(0)
  const measureTimeSigs = measures.map((m) => getTimeSignatureAt(song, m.time))
  const measureTotalSlots = measureTimeSigs.map(getMeasureTotalSlots)

  const trackClefs = computeTrackDominantClefs(song.notes, transpose)

  // Map every note into one or more measure segments (splitting across barlines with ties).
  for (let noteIdx = 0; noteIdx < song.notes.length; noteIdx++) {
    const note = song.notes[noteIdx]
    const stableNoteIndex = note.sourceIndex ?? noteIdx
    const transposedMidi = transposeMidi(note.midiNote, transpose)
    const clef = resolveNoteClef(note, transposedMidi, hand, hands, trackClefs)
    if (!clef) continue

    const noteStart = note.time
    const noteEnd = note.time + Math.max(0.02, note.duration)

    // Locate starting measure via binary search
    let mIdx = findMeasureIndex(measures, noteStart)
    if (mIdx < 0) mIdx = 0
    if (typeof note.velocity === 'number' && Number.isFinite(note.velocity)) {
      measureVelSums[mIdx] += note.velocity
      measureVelCounts[mIdx]++
    }

    let isFirstSegment = true
    while (mIdx < measures.length) {
      const m = measures[mIdx]
      const mStart = m.time
      const mEnd = m.time + Math.max(0.001, m.duration)
      if (mStart >= noteEnd - 1e-4 && !isFirstSegment) {
        break
      }

      const totalSlots = measureTotalSlots[mIdx]
      const segStartSec = Math.max(mStart, noteStart)
      const segEndSec = Math.min(mEnd, noteEnd)
      const startSlot = Math.min(
        totalSlots - 1,
        Math.max(0, Math.round(((segStartSec - mStart) / Math.max(0.001, m.duration)) * totalSlots)),
      )
      const rawEndSlot = Math.round(((segEndSec - mStart) / Math.max(0.001, m.duration)) * totalSlots)
      const endSlot = Math.min(totalSlots, Math.max(startSlot + 1, rawEndSlot))

      const continuesNext =
        mIdx + 1 < measures.length &&
        noteEnd - mEnd > (m.duration / totalSlots) * 0.45

      const segment: NoteSegment = {
        noteIndex: stableNoteIndex,
        midiNote: transposedMidi,
        originalMidiNote: note.midiNote,
        track: note.track,
        startSlot,
        endSlot,
        tieFromPrev: !isFirstSegment,
        tieToNext: continuesNext,
        noteStartTime: noteStart,
        noteEndTime: noteEnd,
        finger: note.finger,
      }

      if (clef === 'treble') {
        trebleBuckets[mIdx].push(segment)
      } else {
        bassBuckets[mIdx].push(segment)
      }

      if (!continuesNext) {
        break
      }
      isFirstSegment = false
      mIdx++
    }
  }

  let lastEmittedDynamic: DynamicMarking | null = null
  const scoreMeasures: ScoreMeasureData[] = measures.map((m, idx) => {
    const ts = measureTimeSigs[idx]
    const prevTs = idx > 0 ? measureTimeSigs[idx - 1] : null
    const timeSignatureChanged =
      idx === 0 ||
      prevTs!.numerator !== ts.numerator ||
      prevTs!.denominator !== ts.denominator
    const totalSlots = measureTotalSlots[idx]

    let dynamic: DynamicMarking | undefined
    const velCount = measureVelCounts[idx]
    if (velCount > 0) {
      const candidate = velocityToDynamic(measureVelSums[idx] / velCount)
      if (candidate !== lastEmittedDynamic) {
        dynamic = candidate
        lastEmittedDynamic = candidate
      }
    }

    return {
      number: m.number,
      index: idx,
      startTime: m.time,
      duration: m.duration,
      endTime: m.time + m.duration,
      totalSlots,
      timeSignature: ts,
      timeSignatureChanged,
      dynamic,
      treble: buildStaffMeasure('treble', trebleBuckets[idx], m, totalSlots, ts, keySignature),
      bass: buildStaffMeasure('bass', bassBuckets[idx], m, totalSlots, ts, keySignature),
    }
  })

  return {
    measures: scoreMeasures,
    keySignature,
    totalDuration: song.duration,
  }
}

function findMeasureIndex(measures: SongMeasure[], time: number): number {
  let lo = 0
  let hi = measures.length - 1
  let best = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (measures[mid].time <= time + 1e-4) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}
