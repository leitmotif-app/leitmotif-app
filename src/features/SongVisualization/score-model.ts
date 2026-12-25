import { getKeyDetails, KEY_SIGNATURE, transposeMidi } from '@/features/theory'
import { Clef, DynamicMarking, Hand, HandSettings, Song, SongMeasure, SongNote } from '@/types'

export type DurationType = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'
export type AccidentalType = 'sharp' | 'flat' | 'natural'
export type { DynamicMarking }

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
  arpeggiated?: boolean
  voice?: 1 | 2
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
  voice?: 1 | 2
}

export type ScoreEvent = ScoreChordEvent | ScoreRestEvent

export type ScoreBeamGroup = {
  id: number
  clef: Clef
  eventIndices: number[]
  maxBeams: number
  tuplet?: 3
  voice?: 1 | 2
}

export type ScoreStaffMeasure = {
  clef: Clef
  clefChanged?: boolean
  ottavaAlta?: boolean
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

export function getStaffRow(step: ScoreNoteHead['step'], octave: number, clef: Clef): number {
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

function getTimeSignatureAt(song: Song, time: number): { numerator: number; denominator: number } {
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
  if (assignedHand === 'right') {
    return showRight ? 'treble' : null
  }
  if (assignedHand === 'left') {
    return showLeft ? 'bass' : null
  }

  const trackMode = trackClefs.get(note.track)
  if (trackMode === 'treble' || trackMode === 'bass') {
    return trackMode
  }

  // Track spans both registers (or has no dominant clef): split at Middle C (MIDI 60)
  return transposedMidi >= 60 ? 'treble' : 'bass'
}

function countStaffLedgerPenalty(
  segments: NoteSegment[],
  clef: Clef,
  keySignature: KEY_SIGNATURE,
): number {
  let cost = 0
  for (const seg of segments) {
    const sp = spellMidiNote(seg.midiNote, keySignature)
    const row = getStaffRow(sp.step, sp.octave, clef)
    const ledgers = row < 0 ? Math.floor(-row / 2) : row > 8 ? Math.floor((row - 8) / 2) : 0
    if (ledgers > 0) {
      cost += ledgers * (ledgers >= 3 ? 2 : 1)
    }
  }
  return cost
}

/**
 * Choose whether a measure on a given staff is clearer in treble or bass clef,
 * minimizing ledger lines while applying hysteresis to avoid rapid clef flicker.
 */
function chooseMeasureClef(
  segments: NoteSegment[],
  currentClef: Clef,
  keySignature: KEY_SIGNATURE,
): Clef {
  if (segments.length === 0) {
    return currentClef
  }
  let minMidi = Infinity
  for (const seg of segments) {
    if (seg.midiNote < minMidi) minMidi = seg.midiNote
  }
  const trebleCost = countStaffLedgerPenalty(segments, 'treble', keySignature)
  const bassCost = countStaffLedgerPenalty(segments, 'bass', keySignature)

  if (currentClef === 'bass') {
    // Only leave bass clef if all notes sit comfortably in treble (>= A3) and clearly save ledgers.
    if (minMidi >= 57 && trebleCost + 6 < bassCost) {
      return 'treble'
    }
    return 'bass'
  }
  // Strong hysteresis prevents the RH treble staff from flipping to bass for brief middle-register chords.
  return bassCost + 10 < trebleCost ? 'bass' : 'treble'
}

/**
 * Collapse tightly rolled chord notes into single arpeggiated chord onsets
 * without disturbing sequential melodic eighth/sixteenth runs.
 */
function normalizeRolledSegments(segments: NoteSegment[]): {
  normalized: NoteSegment[]
  arpeggioSlots: Set<number>
} {
  if (segments.length < 2) {
    return { normalized: segments, arpeggioSlots: new Set() }
  }

  const sorted = [...segments].sort(
    (a, b) =>
      a.noteStartTime - b.noteStartTime || a.startSlot - b.startSlot || a.midiNote - b.midiNote,
  )
  const normalized: NoteSegment[] = []
  const arpeggioSlots = new Set<number>()

  let cluster: NoteSegment[] = []

  const flushCluster = () => {
    if (cluster.length === 0) return
    const anchor = cluster[0]
    const minStart = anchor.noteStartTime
    const maxStart = cluster[cluster.length - 1].noteStartTime
    const isStaggeredRoll = cluster.length >= 2 && maxStart - minStart >= 0.004

    if (isStaggeredRoll) {
      arpeggioSlots.add(anchor.startSlot)
      for (const seg of cluster) {
        normalized.push({
          ...seg,
          startSlot: anchor.startSlot,
          endSlot: Math.max(anchor.startSlot + 1, seg.endSlot),
        })
      }
    } else {
      normalized.push(...cluster)
    }
    cluster = []
  }

  for (const seg of sorted) {
    const dur = seg.noteEndTime - seg.noteStartTime
    const canRoll = !seg.tieFromPrev && dur >= 0.18

    if (!canRoll) {
      flushCluster()
      normalized.push(seg)
      continue
    }

    if (cluster.length === 0) {
      cluster = [seg]
      continue
    }

    const anchor = cluster[0]
    const prev = cluster[cluster.length - 1]
    const stepGap = seg.noteStartTime - prev.noteStartTime
    const totalSpan = seg.noteStartTime - anchor.noteStartTime
    const slotSpan = seg.startSlot - anchor.startSlot
    const anchorDur = anchor.noteEndTime - anchor.noteStartTime
    const overlap =
      Math.min(seg.noteEndTime, anchor.noteEndTime) -
      Math.max(seg.noteStartTime, anchor.noteStartTime)
    const overlapRatio = overlap / Math.max(0.01, Math.min(dur, anchorDur))
    const duplicatePitch = cluster.some((c) => c.midiNote === seg.midiNote)

    if (
      !duplicatePitch &&
      stepGap <= 0.095 &&
      totalSpan <= 0.38 &&
      slotSpan <= 4 &&
      overlapRatio >= 0.6
    ) {
      cluster.push(seg)
    } else {
      flushCluster()
      cluster = [seg]
    }
  }
  flushCluster()

  return { normalized, arpeggioSlots }
}

/**
 * Partition overlapping sustained polyphony within a measure into Voice 1 (upper) and
 * Voice 2 (lower sustained accompaniment) when notes hold past subsequent note onsets.
 */
function partitionMeasureVoices(
  normalized: NoteSegment[],
  totalSlots: number,
): { voice1: NoteSegment[]; voice2: NoteSegment[] } | null {
  const byStart = new Map<number, NoteSegment[]>()
  for (const seg of normalized) {
    const list = byStart.get(seg.startSlot)
    if (list) list.push(seg)
    else byStart.set(seg.startSlot, [seg])
  }
  const starts = Array.from(byStart.keys()).sort((a, b) => a - b)
  if (starts.length < 2) return null

  let hasTruePolyphony = false
  for (let i = 0; i < starts.length - 1; i++) {
    const startSlot = starts[i]
    const nextStart = starts[i + 1]
    const group = byStart.get(startSlot)!
    for (const seg of group) {
      if (seg.endSlot - startSlot >= 7 && seg.endSlot >= nextStart + 3) {
        hasTruePolyphony = true
        break
      }
    }
    if (hasTruePolyphony) break
  }
  if (!hasTruePolyphony) return null

  const voice1: NoteSegment[] = []
  const voice2: NoteSegment[] = []
  let v1End = 0
  let v2End = 0
  let lastV2Midi: number | undefined

  const pushVoice1 = (segs: NoteSegment[]) => {
    voice1.push(...segs)
    v1End = Math.max(v1End, ...segs.map((s) => s.endSlot))
  }
  const pushVoice2 = (segs: NoteSegment[]) => {
    voice2.push(...segs)
    v2End = Math.max(v2End, ...segs.map((s) => s.endSlot))
    if (segs.length > 0) {
      lastV2Midi = segs[0].midiNote
    }
  }

  for (let i = 0; i < starts.length; i++) {
    const startSlot = starts[i]
    const nextStart = i + 1 < starts.length ? starts[i + 1] : totalSlots
    const group = [...byStart.get(startSlot)!].sort((a, b) => a.midiNote - b.midiNote)

    if (startSlot >= v1End && startSlot >= v2End) {
      const maxEnd = Math.max(...group.map((g) => g.endSlot))
      const minEnd = Math.min(...group.map((g) => g.endSlot))

      if (group.length >= 2 && maxEnd - minEnd >= 4) {
        const longSegs = group.filter(
          (g) =>
            g.endSlot >= maxEnd - 2 && g.endSlot >= nextStart + 3 && g.endSlot - startSlot >= 7,
        )
        const shortSegs = group.filter((g) => !longSegs.includes(g))
        if (longSegs.length > 0 && shortSegs.length > 0) {
          const avgLongMidi = longSegs.reduce((a, s) => a + s.midiNote, 0) / longSegs.length
          const avgShortMidi = shortSegs.reduce((a, s) => a + s.midiNote, 0) / shortSegs.length
          if (avgLongMidi <= avgShortMidi) {
            pushVoice2(longSegs)
            pushVoice1(shortSegs)
          } else {
            pushVoice1(longSegs)
            pushVoice2(shortSegs)
          }
          continue
        }
      }

      // If voice 2 is already established and this beat is a sustained wide dyad, keep lower note in voice 2.
      if (
        voice2.length > 0 &&
        group.length >= 2 &&
        maxEnd - startSlot >= 7 &&
        group[group.length - 1].midiNote - group[0].midiNote >= 5 &&
        (lastV2Midi === undefined || Math.abs(group[0].midiNote - lastV2Midi) <= 7)
      ) {
        pushVoice2([group[0]])
        pushVoice1(group.slice(1))
        continue
      }

      // Single-pitch/chord onset holding past next onset: inspect next onset pitch
      if (maxEnd >= nextStart + 3 && maxEnd - startSlot >= 7 && i + 1 < starts.length) {
        const nextGroup = byStart.get(nextStart)!
        const currAvg = group.reduce((a, s) => a + s.midiNote, 0) / group.length
        const nextAvg = nextGroup.reduce((a, s) => a + s.midiNote, 0) / nextGroup.length
        if (currAvg < nextAvg) {
          pushVoice2(group)
          continue
        }
      }

      pushVoice1(group)
    } else if (startSlot < v2End && startSlot >= v1End) {
      pushVoice1(group)
    } else if (startSlot < v1End && startSlot >= v2End) {
      pushVoice2(group)
    } else if (v2End <= v1End) {
      pushVoice2(group)
    } else {
      pushVoice1(group)
    }
  }

  if (voice1.length === 0 || voice2.length === 0) return null
  return { voice1, voice2 }
}

function detectTripletBeamGroup(
  refs: ScoreChordEvent[],
  beatGroupSlots: number,
  slotToTime: (slot: number) => number,
): 8 | 4 | null {
  if (refs.length !== 3) return null
  const t0 = refs[0].notes[0]?.noteStartTime
  const t1 = refs[1].notes[0]?.noteStartTime
  const t2 = refs[2].notes[0]?.noteStartTime
  if (t0 === undefined || t1 === undefined || t2 === undefined) return null

  const firstSlot = refs[0].startSlot
  const lastSlot = refs[2].startSlot
  const spans: Array<8 | 4> = [beatGroupSlots === 8 ? 8 : 4, 4]

  for (const spanSlots of spans) {
    const bucketStart = Math.floor(firstSlot / spanSlots) * spanSlots
    if (lastSlot >= bucketStart + spanSlots) continue
    const winStart = slotToTime(bucketStart)
    const winEnd = slotToTime(bucketStart + spanSlots)
    const winDur = winEnd - winStart
    if (winDur <= 0.05) continue

    const pos = [(t0 - winStart) / winDur, (t1 - winStart) / winDur, (t2 - winStart) / winDur]
    const tripletTargets = [0, 1 / 3, 2 / 3]
    const tripletErr = Math.max(
      Math.abs(pos[0] - tripletTargets[0]),
      Math.abs(pos[1] - tripletTargets[1]),
      Math.abs(pos[2] - tripletTargets[2]),
    )
    const binaryGrid = [0, 0.25, 0.5, 0.75]
    const nearestBinaryErr = (p: number) => Math.min(...binaryGrid.map((g) => Math.abs(p - g)))
    const binaryErr = Math.max(
      nearestBinaryErr(pos[0]),
      nearestBinaryErr(pos[1]),
      nearestBinaryErr(pos[2]),
    )

    if (tripletErr < 0.065 && binaryErr > 0.045 && binaryErr > tripletErr * 1.8) {
      return spanSlots
    }
  }
  return null
}

/**
 * When a grand-staff MIDI file puts low/middle-register beat-2+ accompaniment chords
 * in the RH track while the LH track holds only a downbeat bass note (as in
 * Satie's Gymnopédie No. 1), move those accompaniment chords to the bass staff so
 * both hands read consistently like the printed score.
 */
function rebalanceAccompanimentChords(treble: NoteSegment[], bass: NoteSegment[]) {
  if (treble.length < 2 || bass.length === 0) return
  // Only apply when the bass staff holds strictly a downbeat bass note/octave.
  if (!bass.every((s) => s.startSlot === 0 && s.midiNote <= 55)) return

  const bySlot = new Map<number, NoteSegment[]>()
  for (const seg of treble) {
    if (seg.startSlot <= 0) continue
    const list = bySlot.get(seg.startSlot)
    if (list) list.push(seg)
    else bySlot.set(seg.startSlot, [seg])
  }

  const toMove = new Set<NoteSegment>()
  for (const group of bySlot.values()) {
    if (group.length < 2) continue
    const sorted = [...group].sort((a, b) => a.midiNote - b.midiNote)
    const minM = sorted[0].midiNote
    const maxM = sorted[sorted.length - 1].midiNote

    if (minM <= 60 && maxM <= 67) {
      // Pure low/middle-register accompaniment chord (never steal a cross-barline tied melody note)
      for (const s of sorted) {
        if (!s.tieFromPrev && !s.tieToNext) toMove.add(s)
      }
      continue
    }

    // Chord + separated upper melody note(s) on the same beat
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].midiNote - sorted[i - 1].midiNote
      const lower = sorted.slice(0, i)
      if (
        lower.length >= 2 &&
        lower[0].midiNote <= 60 &&
        lower[lower.length - 1].midiNote <= 67 &&
        sorted[i].midiNote >= 69 &&
        gap >= 3
      ) {
        for (const s of lower) {
          if (!s.tieFromPrev && !s.tieToNext) toMove.add(s)
        }
        break
      }
    }
  }

  if (toMove.size === 0) return
  const remainingTreble: NoteSegment[] = []
  for (const seg of treble) {
    if (toMove.has(seg)) {
      bass.push(seg)
    } else {
      remainingTreble.push(seg)
    }
  }
  treble.length = 0
  treble.push(...remainingTreble)
}

/**
 * Rebalance low/middle-register beat-2+ accompaniment chords from the RH track to the
 * LH track at the Song level so Score, Piano Roll, active keys, and Practice/Wait mode
 * all agree on Left vs Right hand (e.g., Satie's Gymnopédie No. 1).
 */
export function rebalanceSongAccompanimentHands(song: Song): Song {
  const trackIds = Array.from(new Set(song.notes.map((n) => n.track)))
  if (trackIds.length !== 2) return song

  const avgPitch = (trackId: number) => {
    const ns = song.notes.filter((n) => n.track === trackId)
    if (ns.length === 0) return 0
    return ns.reduce((sum, n) => sum + n.midiNote, 0) / ns.length
  }

  const [tA, tB] = trackIds
  const avgA = avgPitch(tA)
  const avgB = avgPitch(tB)
  if (Math.abs(avgA - avgB) < 6) return song

  const rhTrack = avgA >= avgB ? tA : tB
  const lhTrack = avgA >= avgB ? tB : tA

  const byMeasure = new Map<number, SongNote[]>()
  for (const n of song.notes) {
    const m = n.measure ?? 0
    const list = byMeasure.get(m)
    if (list) list.push(n)
    else byMeasure.set(m, [n])
  }

  const movedNotes = new Set<SongNote>()
  const splitMap = new Map<SongNote, [SongNote, SongNote]>()
  const measureByNumber = new Map(song.measures.map((m) => [m.number, m]))

  const markMoved = (n: SongNote, cluster: SongNote[]) => {
    const measureObj = n.measure != null ? measureByNumber.get(n.measure) : undefined
    if (measureObj) {
      const mEnd = measureObj.time + measureObj.duration
      const shortestDur = Math.min(...cluster.map((c) => c.duration))
      const noteEnd = n.time + n.duration
      // If a chord note extends well past the measure end (e.g., MIDI merged a beat-2
      // accompaniment note with the next bar's sustained RH melody note of the same pitch),
      // keep the chord portion in LH and leave the overhanging continuation in RH.
      if (noteEnd - mEnd > 0.25 && n.duration > shortestDur + 0.25 && mEnd > n.time + 0.05) {
        const lhPart: SongNote = {
          ...n,
          track: lhTrack,
          duration: mEnd - n.time,
        }
        const rhPart: SongNote = {
          ...n,
          track: rhTrack,
          time: mEnd,
          duration: noteEnd - mEnd,
          measure: measureObj.number + 1,
        }
        splitMap.set(n, [lhPart, rhPart])
        movedNotes.add(n)
        return
      }
    }
    movedNotes.add(n)
  }

  for (const mNotes of byMeasure.values()) {
    const rhNotes = mNotes.filter((n) => n.track === rhTrack)
    const lhNotes = mNotes.filter((n) => n.track === lhTrack)
    if (rhNotes.length < 2 || lhNotes.length === 0) continue

    const minTime = Math.min(...mNotes.map((n) => n.time))
    // Only apply when LH holds strictly a downbeat bass note/octave (<= G3).
    if (!lhNotes.every((n) => Math.abs(n.time - minTime) <= 0.08 && n.midiNote <= 55)) continue

    // Group RH notes by onset cluster (within 50ms)
    const rhSorted = [...rhNotes].sort((a, b) => a.time - b.time || a.midiNote - b.midiNote)
    const clusters: SongNote[][] = []
    for (const n of rhSorted) {
      const last = clusters[clusters.length - 1]
      if (last && Math.abs(n.time - last[0].time) <= 0.05) {
        last.push(n)
      } else {
        clusters.push([n])
      }
    }

    for (const group of clusters) {
      if (group.length < 2) continue
      if (Math.abs(group[0].time - minTime) <= 0.08) continue
      const sorted = [...group].sort((a, b) => a.midiNote - b.midiNote)
      const minM = sorted[0].midiNote
      const maxM = sorted[sorted.length - 1].midiNote

      if (minM <= 60 && maxM <= 67) {
        for (const n of sorted) markMoved(n, sorted)
        continue
      }

      for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i].midiNote - sorted[i - 1].midiNote
        const lower = sorted.slice(0, i)
        if (
          lower.length >= 2 &&
          lower[0].midiNote <= 60 &&
          lower[lower.length - 1].midiNote <= 67 &&
          sorted[i].midiNote >= 69 &&
          gap >= 3
        ) {
          for (const n of lower) markMoved(n, lower)
          break
        }
      }
    }
  }

  if (movedNotes.size === 0) return song
  const nextNotes: SongNote[] = []
  for (const n of song.notes) {
    const split = splitMap.get(n)
    if (split) {
      nextNotes.push(split[0], split[1])
    } else if (movedNotes.has(n)) {
      nextNotes.push({ ...n, track: lhTrack })
    } else {
      nextNotes.push(n)
    }
  }
  nextNotes.sort((a, b) => a.time - b.time || a.midiNote - b.midiNote)
  return {
    ...song,
    notes: nextNotes,
    items: [...song.measures, ...nextNotes].sort((a, b) => a.time - b.time),
  }
}

function buildStaffMeasure(
  clef: Clef,
  segments: NoteSegment[],
  measure: SongMeasure,
  totalSlots: number,
  timeSignature: { numerator: number; denominator: number },
  keySignature: KEY_SIGNATURE,
  clefChanged = false,
  prevOttavaAlta = false,
): ScoreStaffMeasure {
  const measureEnd = measure.time + measure.duration
  const slotToTime = (slot: number) =>
    measure.time + (measure.duration * slot) / Math.max(1, totalSlots)

  if (segments.length === 0) {
    return {
      clef,
      clefChanged: clefChanged || undefined,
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

  let ottavaAlta = false
  if (clef === 'treble') {
    let minMidi = Infinity
    let maxMidi = -Infinity
    for (const seg of segments) {
      if (seg.midiNote < minMidi) minMidi = seg.midiNote
      if (seg.midiNote > maxMidi) maxMidi = seg.midiNote
    }
    ottavaAlta = prevOttavaAlta ? maxMidi >= 86 && minMidi >= 74 : maxMidi >= 89 && minMidi >= 76
  }

  const { normalized, arpeggioSlots } = normalizeRolledSegments(segments)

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

  const beatGroupSlots = getBeatGroupSlots(timeSignature)

  const buildVoice = (
    voiceSegs: NoteSegment[],
    voice: 1 | 2 | undefined,
    emitOuterRests: boolean,
  ): {
    events: ScoreEvent[]
    rawGroups: Array<{
      voice?: 1 | 2
      eventRefs: ScoreChordEvent[]
      maxBeams: number
      tuplet?: 3
    }>
  } => {
    const byStartSlot = new Map<number, NoteSegment[]>()
    for (const seg of voiceSegs) {
      const existing = byStartSlot.get(seg.startSlot)
      if (existing) {
        if (!existing.some((s) => s.midiNote === seg.midiNote)) {
          existing.push(seg)
        }
      } else {
        byStartSlot.set(seg.startSlot, [seg])
      }
    }

    const sortedStarts = Array.from(byStartSlot.keys()).sort((a, b) => a - b)
    const vEvents: ScoreEvent[] = []
    let cursorSlot = 0

    const emitRests = (fromSlot: number, toSlot: number) => {
      const gap = toSlot - fromSlot
      if (gap <= 0) return
      let s = fromSlot
      for (const part of decomposeSlots(gap, true)) {
        vEvents.push({
          kind: 'rest',
          startSlot: s,
          slots: part.slots,
          startTime: slotToTime(s),
          endTime: slotToTime(s + part.slots),
          durationType: part.durationType,
          dotted: part.dotted,
          isWholeMeasureRest: false,
          voice,
        })
        s += part.slots
      }
    }

    for (let i = 0; i < sortedStarts.length; i++) {
      const startSlot = sortedStarts[i]
      const nextStart = i + 1 < sortedStarts.length ? sortedStarts[i + 1] : totalSlots
      const group = byStartSlot.get(startSlot)!

      if (startSlot > cursorSlot && emitOuterRests) {
        emitRests(cursorSlot, startSlot)
      }
      cursorSlot = startSlot

      const maxEnd = Math.max(...group.map((g) => g.endSlot))
      let clampedEnd = Math.min(nextStart, Math.max(startSlot + 1, Math.min(totalSlots, maxEnd)))
      // Absorb tiny trailing gaps caused by MIDI staccato or release jitter so bars stay readable.
      if (i + 1 < sortedStarts.length) {
        const trailingGap = nextStart - clampedEnd
        const sameBeatGroup =
          Math.floor(startSlot / beatGroupSlots) === Math.floor((nextStart - 1) / beatGroupSlots)
        if (trailingGap === 1 || (trailingGap === 2 && sameBeatGroup)) {
          clampedEnd = nextStart
        }
      }
      const chordSlots = Math.max(1, clampedEnd - startSlot)

      const parts = decomposeSlots(chordSlots, true)
      let partStart = startSlot

      for (let p = 0; p < parts.length; p++) {
        const part = parts[p]
        const isFirstPart = p === 0
        const isLastPart = p === parts.length - 1

        const noteHeads: ScoreNoteHead[] = group
          .map((seg) => {
            const visualMidi = ottavaAlta ? seg.midiNote - 12 : seg.midiNote
            const spelling = spellMidiNote(visualMidi, keySignature)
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

        vEvents.push({
          kind: 'chord',
          startSlot: partStart,
          slots: part.slots,
          startTime: slotToTime(partStart),
          endTime: slotToTime(partStart + part.slots),
          durationType: part.durationType,
          dotted: part.dotted,
          notes: noteHeads,
          beamCount: getBeamCount(part.durationType),
          arpeggiated:
            isFirstPart && arpeggioSlots.has(startSlot) && noteHeads.length >= 2 ? true : undefined,
          voice,
        })

        partStart += part.slots
      }

      cursorSlot = partStart
    }

    if (emitOuterRests && cursorSlot < totalSlots) {
      emitRests(cursorSlot, totalSlots)
    }

    const rawGroups: Array<{
      voice?: 1 | 2
      eventRefs: ScoreChordEvent[]
      maxBeams: number
      tuplet?: 3
    }> = []
    let currentRefs: ScoreChordEvent[] = []
    let currentBeatBucket = -1
    let currentHalfBucket = -1
    let currentHasSubEighth = false
    const isFourFour = timeSignature.numerator === 4 && timeSignature.denominator === 4

    const flush = () => {
      if (currentRefs.length >= 2) {
        const tripletSpan = detectTripletBeamGroup(currentRefs, beatGroupSlots, slotToTime)
        if (tripletSpan !== null) {
          const beamCount = tripletSpan === 8 ? 1 : 2
          const durationType: DurationType = tripletSpan === 8 ? 'eighth' : '16th'
          for (const ev of currentRefs) {
            ev.durationType = durationType
            ev.dotted = false
            ev.beamCount = beamCount
          }
          rawGroups.push({
            voice,
            eventRefs: [...currentRefs],
            maxBeams: beamCount,
            tuplet: 3,
          })
        } else {
          let maxBeams = 1
          for (const ev of currentRefs) {
            maxBeams = Math.max(maxBeams, ev.beamCount)
          }
          rawGroups.push({ voice, eventRefs: [...currentRefs], maxBeams })
        }
      }
      currentRefs = []
      currentBeatBucket = -1
      currentHalfBucket = -1
      currentHasSubEighth = false
    }

    for (const ev of vEvents) {
      if (ev.kind === 'chord' && ev.beamCount > 0) {
        const beatBucket = Math.floor(ev.startSlot / beatGroupSlots)
        const halfBucket = Math.floor(ev.startSlot / (beatGroupSlots * 2))
        const isSubEighth = ev.beamCount >= 2

        if (currentRefs.length > 0) {
          const canJoinHalfBar =
            isFourFour && !isSubEighth && !currentHasSubEighth && halfBucket === currentHalfBucket
          const canJoinBeat = beatBucket === currentBeatBucket
          if (!canJoinBeat && !canJoinHalfBar) {
            flush()
          }
        }
        currentBeatBucket = beatBucket
        currentHalfBucket = halfBucket
        currentHasSubEighth = currentHasSubEighth || isSubEighth
        currentRefs.push(ev)
      } else {
        flush()
      }
    }
    flush()

    return { events: vEvents, rawGroups }
  }

  const voiceSplit = partitionMeasureVoices(normalized, totalSlots)
  let events: ScoreEvent[]
  let rawBeamGroups: Array<{
    voice?: 1 | 2
    eventRefs: ScoreChordEvent[]
    maxBeams: number
    tuplet?: 3
  }>

  if (voiceSplit) {
    const v1 = buildVoice(voiceSplit.voice1, 1, true)
    const v2 = buildVoice(voiceSplit.voice2, 2, false)
    events = [...v1.events, ...v2.events].sort(
      (a, b) => a.startSlot - b.startSlot || (a.voice ?? 1) - (b.voice ?? 1),
    )
    rawBeamGroups = [...v1.rawGroups, ...v2.rawGroups]
  } else {
    const single = buildVoice(normalized, undefined, true)
    events = single.events
    rawBeamGroups = single.rawGroups
  }

  const eventIndexMap = new Map<ScoreEvent, number>()
  events.forEach((ev, idx) => eventIndexMap.set(ev, idx))

  const beamGroups: ScoreBeamGroup[] = []
  let nextBeamGroupId = 1
  for (const rg of rawBeamGroups) {
    const id = nextBeamGroupId++
    const eventIndices: number[] = []
    for (const ev of rg.eventRefs) {
      const idx = eventIndexMap.get(ev)
      if (idx !== undefined) {
        ev.beamGroupId = id
        eventIndices.push(idx)
      }
    }
    if (eventIndices.length >= 2) {
      beamGroups.push({
        id,
        clef,
        eventIndices,
        maxBeams: rg.maxBeams,
        tuplet: rg.tuplet,
        voice: rg.voice,
      })
    }
  }

  return {
    clef,
    clefChanged: clefChanged || undefined,
    ottavaAlta: ottavaAlta || undefined,
    events,
    beamGroups,
  }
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
        Math.max(
          0,
          Math.round(((segStartSec - mStart) / Math.max(0.001, m.duration)) * totalSlots),
        ),
      )
      const rawEndSlot = Math.round(
        ((segEndSec - mStart) / Math.max(0.001, m.duration)) * totalSlots,
      )
      const endSlot = Math.min(totalSlots, Math.max(startSlot + 1, rawEndSlot))

      const continuesNext =
        mIdx + 1 < measures.length && noteEnd - mEnd > (m.duration / totalSlots) * 0.45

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

  const firstNonEmptyUpper = trebleBuckets.find((b) => b.length > 0)
  const firstNonEmptyLower = bassBuckets.find((b) => b.length > 0)
  let currentUpperClef: Clef = firstNonEmptyUpper
    ? chooseMeasureClef(firstNonEmptyUpper, 'treble', keySignature)
    : 'treble'
  let currentLowerClef: Clef = firstNonEmptyLower
    ? chooseMeasureClef(firstNonEmptyLower, 'bass', keySignature)
    : 'bass'

  const explicitDynamicsByMeasure =
    song.dynamicMarkings !== undefined
      ? new Map(song.dynamicMarkings.map((d) => [d.measure, d.dynamic]))
      : null

  let lastEmittedDynamic: DynamicMarking | null = null
  let prevUpperOttava = false
  const scoreMeasures: ScoreMeasureData[] = measures.map((m, idx) => {
    const ts = measureTimeSigs[idx]
    const prevTs = idx > 0 ? measureTimeSigs[idx - 1] : null
    const timeSignatureChanged =
      idx === 0 || prevTs!.numerator !== ts.numerator || prevTs!.denominator !== ts.denominator
    const totalSlots = measureTotalSlots[idx]

    if (hand === 'both') {
      rebalanceAccompanimentChords(trebleBuckets[idx], bassBuckets[idx])
    }

    let dynamic: DynamicMarking | undefined
    if (explicitDynamicsByMeasure) {
      dynamic = explicitDynamicsByMeasure.get(m.number)
    } else {
      const velCount = measureVelCounts[idx]
      if (velCount > 0) {
        const avgVel = measureVelSums[idx] / velCount
        const candidate = velocityToDynamic(avgVel)
        if (idx === 0 && Math.abs(avgVel - 80) <= 2) {
          // Do not invent a dynamic on bar 1 when velocity sits at the generic MIDI default (~80)
          lastEmittedDynamic = candidate
        } else if (candidate !== lastEmittedDynamic) {
          dynamic = candidate
          lastEmittedDynamic = candidate
        }
      }
    }

    const upperClef =
      idx === 0
        ? currentUpperClef
        : chooseMeasureClef(trebleBuckets[idx], currentUpperClef, keySignature)
    const upperClefChanged = idx > 0 && upperClef !== currentUpperClef
    currentUpperClef = upperClef

    const lowerClef =
      idx === 0
        ? currentLowerClef
        : chooseMeasureClef(bassBuckets[idx], currentLowerClef, keySignature)
    const lowerClefChanged = idx > 0 && lowerClef !== currentLowerClef
    currentLowerClef = lowerClef

    const upperStaff = buildStaffMeasure(
      upperClef,
      trebleBuckets[idx],
      m,
      totalSlots,
      ts,
      keySignature,
      upperClefChanged,
      prevUpperOttava,
    )
    prevUpperOttava = Boolean(upperStaff.ottavaAlta)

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
      treble: upperStaff,
      bass: buildStaffMeasure(
        lowerClef,
        bassBuckets[idx],
        m,
        totalSlots,
        ts,
        keySignature,
        lowerClefChanged,
      ),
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
