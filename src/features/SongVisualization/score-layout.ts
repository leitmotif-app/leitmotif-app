import { getKeyDetails } from '@/features/theory'
import { Clef } from '@/types'
import {
  ScoreBeamGroup,
  ScoreChordEvent,
  ScoreEvent,
  ScoreMeasureData,
  ScoreModel,
  ScoreStaffMeasure,
} from './score-model'

export const SCORE_STAFF_SPACE = 10
export const SCORE_HALF_SPACE = SCORE_STAFF_SPACE / 2
export const SCORE_STAFF_HEIGHT = SCORE_STAFF_SPACE * 4 // 40px
export const SCORE_TREBLE_BASS_GAP = 72
export const SCORE_GRAND_STAFF_HEIGHT = SCORE_STAFF_HEIGHT * 2 + SCORE_TREBLE_BASS_GAP // 152px
export const SCORE_SYSTEM_GAP = 108
export const SCORE_PAGE_TOP = 54
export const SCORE_PAGE_BOTTOM = 120
export const SCORE_MAX_PAGE_WIDTH = 1380
export const SCORE_NOTEHEAD_WIDTH = SCORE_STAFF_SPACE * 1.18
export const SCORE_STEM_LENGTH = SCORE_STAFF_SPACE * 3.15

export type StemDirection = -1 | 1 // -1 = up, +1 = down

export type LayoutBeam = {
  group: ScoreBeamGroup
  clef: Clef
  stemDir: StemDirection
  startX: number
  endX: number
  startY: number
  endY: number
  stemXs: number[]
  stemTipYs: number[]
  stemBaseYs: number[]
}

export type LayoutEvent = {
  event: ScoreEvent
  x: number
  /** Stem direction for chords (-1 = up, 1 = down). */
  stemDir: StemDirection
  /** Stem X coordinate (right side of notehead for up, left side for down). */
  stemX: number
  /** Y of the notehead furthest from the stem tip. */
  stemBaseY: number
  /** Y of the stem tip. */
  stemTipY: number
  /** Horizontal notehead offsets (in px) for seconds (adjacent staff rows). */
  noteOffsetsX: number[]
}

export type LayoutStaffMeasure = {
  clef: Clef
  staffTopY: number
  events: LayoutEvent[]
  beams: LayoutBeam[]
}

export type LayoutMeasure = {
  data: ScoreMeasureData
  systemIndex: number
  isSystemStart: boolean
  x: number
  width: number
  contentStartX: number
  contentEndX: number
  showTimeSig: boolean
  timeSigX: number
  treble: LayoutStaffMeasure
  bass: LayoutStaffMeasure
  /** Sorted distinct note onset X positions & times for snap-to-note cursor. */
  onsets: Array<{ time: number; slot: number; x: number }>
  /** Slot-to-X mapping points for smooth continuous cursor interpolation. */
  slotAnchors: Array<{ slot: number; x: number }>
}

export type LayoutSystem = {
  index: number
  x: number
  width: number
  topY: number
  trebleTopY: number
  bassTopY: number
  bottomY: number
  clefX: number
  keySigX: number
  measuresStartX: number
  measures: LayoutMeasure[]
}

export type ScoreLayout = {
  model: ScoreModel
  pageX: number
  pageWidth: number
  totalHeight: number
  systems: LayoutSystem[]
  measures: LayoutMeasure[]
}

function getKeySigWidth(keySigCount: number): number {
  return keySigCount > 0 ? keySigCount * 9.5 + 8 : 0
}

function estimateMeasureMinWidth(
  measure: ScoreMeasureData,
  includeTimeSig: boolean,
  includeClefChange = false,
): number {
  const slots = new Set<number>()
  let accidentalBonus = 0

  for (const staff of [measure.treble, measure.bass]) {
    for (const ev of staff.events) {
      slots.add(ev.startSlot)
      if (ev.kind === 'chord') {
        if (ev.notes.some((n) => n.accidental)) {
          accidentalBonus += 8
        }
        if (ev.dotted || (ev.beamCount > 0 && ev.beamGroupId === undefined)) {
          accidentalBonus += 6
        }
        if (ev.arpeggiated) {
          accidentalBonus += 8
        }
      }
    }
  }

  const slotCount = Math.max(1, slots.size)
  const timeSigBonus = includeTimeSig ? 26 : 0
  const clefChangeBonus = includeClefChange ? 26 : 0
  const baseWidth = slotCount <= 2 ? 44 + slotCount * 22 : 24 + slotCount * 25
  return Math.max(78, baseWidth + accidentalBonus + timeSigBonus + clefChangeBonus)
}

function computeSlotXMap(
  measure: ScoreMeasureData,
  contentStartX: number,
  contentEndX: number,
): Map<number, number> {
  const slotSet = new Set<number>([0])
  for (const staff of [measure.treble, measure.bass]) {
    for (const ev of staff.events) {
      slotSet.add(ev.startSlot)
    }
  }
  const sortedSlots = Array.from(slotSet).sort((a, b) => a - b)
  const availWidth = Math.max(20, contentEndX - contentStartX)
  const totalSlots = Math.max(1, measure.totalSlots)

  // Blend proportional rhythmic spacing (65%) with uniform visual spacing (35%)
  // so dense 16th-note runs stay legible while half/whole notes still breathe.
  const map = new Map<number, number>()
  const count = sortedSlots.length

  const rawPositions = sortedSlots.map((slot, idx) => {
    const prop = slot / totalSlots
    const unif = count > 1 ? idx / count : 0
    return 0.55 * prop + 0.45 * unif
  })

  // Enforce a minimum horizontal gap between consecutive distinct slots.
  const minStepFrac = Math.min(1 / (count + 0.5), 18 / availWidth)
  const adjusted = [...rawPositions]
  for (let i = 1; i < adjusted.length; i++) {
    if (adjusted[i] - adjusted[i - 1] < minStepFrac) {
      adjusted[i] = adjusted[i - 1] + minStepFrac
    }
  }
  const maxVal = adjusted[adjusted.length - 1] ?? 0
  const maxAllowed = 1 - Math.min(0.18, 16 / availWidth)
  if (maxVal > maxAllowed && maxVal > 0) {
    const scale = maxAllowed / maxVal
    for (let i = 0; i < adjusted.length; i++) {
      adjusted[i] *= scale
    }
  }

  for (let i = 0; i < sortedSlots.length; i++) {
    map.set(sortedSlots[i], contentStartX + adjusted[i] * availWidth)
  }

  return map
}

function computeNoteOffsetsX(
  chord: ScoreChordEvent,
  stemDir: StemDirection,
): number[] {
  const offsets = chord.notes.map(() => 0)
  if (chord.notes.length < 2) return offsets

  // Notes are sorted low-to-high midiNote (which means staffRow descends).
  // When two notes are a 2nd apart (|row diff| === 1), offset the second notehead.
  for (let i = 1; i < chord.notes.length; i++) {
    const prevRow = chord.notes[i - 1].staffRow
    const currRow = chord.notes[i].staffRow
    if (Math.abs(prevRow - currRow) <= 1 && offsets[i - 1] === 0) {
      offsets[i] = stemDir === -1 ? SCORE_NOTEHEAD_WIDTH * 0.92 : -SCORE_NOTEHEAD_WIDTH * 0.92
    }
  }
  return offsets
}

function layoutStaffMeasure(
  staff: ScoreStaffMeasure,
  staffTopY: number,
  slotXMap: Map<number, number>,
  measureCenterX: number,
): LayoutStaffMeasure {
  // Determine beam-group stem directions first, keeping single-voice groups within the same
  // half-measure aligned so adjacent beat pairs do not flip stems up and down erratically.
  const halfBarStats = new Map<number, { rowSum: number; count: number }>()
  for (const bg of staff.beamGroups) {
    if (bg.voice !== undefined || bg.eventIndices.length === 0) continue
    const firstEv = staff.events[bg.eventIndices[0]]
    const halfBucket = Math.floor(firstEv.startSlot / 16)
    let entry = halfBarStats.get(halfBucket)
    if (!entry) {
      entry = { rowSum: 0, count: 0 }
      halfBarStats.set(halfBucket, entry)
    }
    for (const idx of bg.eventIndices) {
      const ev = staff.events[idx] as ScoreChordEvent
      for (const n of ev.notes) {
        entry.rowSum += n.staffRow
        entry.count++
      }
    }
  }

  const beamGroupStemDir = new Map<number, StemDirection>()
  for (const bg of staff.beamGroups) {
    if (bg.voice === 1) {
      beamGroupStemDir.set(bg.id, -1)
      continue
    }
    if (bg.voice === 2) {
      beamGroupStemDir.set(bg.id, 1)
      continue
    }
    const firstEv = staff.events[bg.eventIndices[0]]
    const halfBucket = Math.floor(firstEv.startSlot / 16)
    const stats = halfBarStats.get(halfBucket)
    const avgRow = stats && stats.count > 0 ? stats.rowSum / stats.count : 4
    // Row 4 is middle line: <= 4 (middle line or higher) -> stem down (+1); > 4 -> stem up (-1)
    beamGroupStemDir.set(bg.id, avgRow <= 4 ? 1 : -1)
  }

  // Detect same-slot collisions between voice 1 and voice 2 noteheads within <= 1 staff row.
  const v1ChordsBySlot = new Map<number, ScoreChordEvent>()
  for (const ev of staff.events) {
    if (ev.kind === 'chord' && ev.voice === 1) {
      v1ChordsBySlot.set(ev.startSlot, ev)
    }
  }

  const layoutEvents: LayoutEvent[] = staff.events.map((ev) => {
    if (ev.kind === 'rest') {
      const x = ev.isWholeMeasureRest
        ? measureCenterX
        : (slotXMap.get(ev.startSlot) ?? measureCenterX)
      return {
        event: ev,
        x,
        stemDir: -1,
        stemX: x,
        stemBaseY: staffTopY + SCORE_STAFF_HEIGHT / 2,
        stemTipY: staffTopY + SCORE_STAFF_HEIGHT / 2,
        noteOffsetsX: [],
      }
    }

    let x = slotXMap.get(ev.startSlot) ?? measureCenterX
    if (ev.voice === 2) {
      const v1 = v1ChordsBySlot.get(ev.startSlot)
      if (v1) {
        const collides = v1.notes.some((n1) =>
          ev.notes.some((n2) => Math.abs(n1.staffRow - n2.staffRow) <= 1),
        )
        if (collides) {
          x += SCORE_NOTEHEAD_WIDTH * 0.92
        }
      }
    }
    const rows = ev.notes.map((n) => n.staffRow)
    const minRow = Math.min(...rows) // highest pitch visually
    const maxRow = Math.max(...rows) // lowest pitch visually
    const avgRow = (minRow + maxRow) / 2

    const stemDir: StemDirection =
      ev.voice === 1
        ? -1
        : ev.voice === 2
          ? 1
          : ev.beamGroupId !== undefined
            ? (beamGroupStemDir.get(ev.beamGroupId) ?? (avgRow <= 4 ? 1 : -1))
            : avgRow <= 4
              ? 1
              : -1

    const noteOffsetsX = computeNoteOffsetsX(ev, stemDir)
    const stemX =
      stemDir === -1 ? x + SCORE_NOTEHEAD_WIDTH * 0.95 : x + SCORE_NOTEHEAD_WIDTH * 0.05

    const topNoteY = staffTopY + minRow * SCORE_HALF_SPACE
    const bottomNoteY = staffTopY + maxRow * SCORE_HALF_SPACE
    const stemBaseY = stemDir === -1 ? bottomNoteY : topNoteY
    const rawTipY =
      stemDir === -1 ? topNoteY - SCORE_STEM_LENGTH : bottomNoteY + SCORE_STEM_LENGTH

    // Standard engraving rule: extend stem to at least the middle line if far outside staff
    const middleLineY = staffTopY + SCORE_STAFF_SPACE * 2
    const stemTipY =
      stemDir === -1 ? Math.min(rawTipY, middleLineY) : Math.max(rawTipY, middleLineY)

    return {
      event: ev,
      x,
      stemDir,
      stemX,
      stemBaseY,
      stemTipY,
      noteOffsetsX,
    }
  })

  // Compute beam geometry and align beamed stems cleanly to the beam line.
  const beams: LayoutBeam[] = []
  for (const bg of staff.beamGroups) {
    const firstIdx = bg.eventIndices[0]
    const lastIdx = bg.eventIndices[bg.eventIndices.length - 1]
    const firstEv = layoutEvents[firstIdx]
    const lastEv = layoutEvents[lastIdx]
    const stemDir = beamGroupStemDir.get(bg.id) ?? -1

    const startX = firstEv.stemX
    const endX = lastEv.stemX
    const dx = Math.max(1, endX - startX)

    // Clamp beam slope so steep jumps don't look jagged.
    const maxSlope = 0.14
    const rawDy = lastEv.stemTipY - firstEv.stemTipY
    const clampedDy = Math.max(-dx * maxSlope, Math.min(dx * maxSlope, rawDy))

    let startY = firstEv.stemTipY
    let endY = startY + clampedDy

    // Ensure every chord in the beam group has at least minimum clearance from the beam.
    const minStemClearance = SCORE_STAFF_SPACE * 2.2
    let shiftY = 0
    for (const idx of bg.eventIndices) {
      const lev = layoutEvents[idx]
      const chord = lev.event as ScoreChordEvent
      const t = dx > 0 ? (lev.stemX - startX) / dx : 0
      const beamYAtX = startY + (endY - startY) * t
      const rows = chord.notes.map((n) => n.staffRow)
      const extremeY =
        stemDir === -1
          ? staffTopY + Math.min(...rows) * SCORE_HALF_SPACE
          : staffTopY + Math.max(...rows) * SCORE_HALF_SPACE

      if (stemDir === -1) {
        const needed = extremeY - minStemClearance
        if (beamYAtX > needed) {
          shiftY = Math.min(shiftY, needed - beamYAtX)
        }
      } else {
        const needed = extremeY + minStemClearance
        if (beamYAtX < needed) {
          shiftY = Math.max(shiftY, needed - beamYAtX)
        }
      }
    }

    startY += shiftY
    endY += shiftY

    const stemXs: number[] = []
    const stemTipYs: number[] = []
    const stemBaseYs: number[] = []

    for (const idx of bg.eventIndices) {
      const lev = layoutEvents[idx]
      const t = dx > 0 ? (lev.stemX - startX) / dx : 0
      const tipY = startY + (endY - startY) * t
      lev.stemTipY = tipY
      stemXs.push(lev.stemX)
      stemTipYs.push(tipY)
      stemBaseYs.push(lev.stemBaseY)
    }

    beams.push({
      group: bg,
      clef: staff.clef,
      stemDir,
      startX,
      endX,
      startY,
      endY,
      stemXs,
      stemTipYs,
      stemBaseYs,
    })
  }

  return {
    clef: staff.clef,
    staffTopY,
    events: layoutEvents,
    beams,
  }
}

/**
 * Compute the full vertical multi-system grand-staff page layout for a given canvas width.
 */
export function computeScoreLayout(model: ScoreModel, viewportWidth: number): ScoreLayout {
  const marginX = viewportWidth < 600 ? 18 : 64
  const pageWidth = Math.max(
    280,
    Math.min(SCORE_MAX_PAGE_WIDTH, viewportWidth - marginX * 2),
  )
  const pageX = Math.max(marginX, Math.floor((viewportWidth - pageWidth) / 2))

  if (model.measures.length === 0) {
    return {
      model,
      pageX,
      pageWidth,
      totalHeight: SCORE_PAGE_TOP + SCORE_GRAND_STAFF_HEIGHT + SCORE_PAGE_BOTTOM,
      systems: [],
      measures: [],
    }
  }

  const keySigCount = getKeyDetails(model.keySignature).notes.length
  const keySigWidth = getKeySigWidth(keySigCount)
  const prefixWidth = 14 + 28 + keySigWidth + 6 // brace margin + clef + key sig + padding

  // Pack measures into systems greedily.
  const systemMeasureGroups: ScoreMeasureData[][] = []
  let currentGroup: ScoreMeasureData[] = []
  let currentUsedWidth = prefixWidth

  for (let i = 0; i < model.measures.length; i++) {
    const m = model.measures[i]
    const includeTs = m.timeSignatureChanged
    const nextM = model.measures[i + 1]
    const hasEndCourtesyClef = Boolean(nextM && (nextM.treble.clefChanged || nextM.bass.clefChanged))
    const estWidth = estimateMeasureMinWidth(m, includeTs, hasEndCourtesyClef)

    if (currentGroup.length > 0 && currentUsedWidth + estWidth > pageWidth) {
      systemMeasureGroups.push(currentGroup)
      currentGroup = [m]
      currentUsedWidth = prefixWidth + estWidth
    } else {
      currentGroup.push(m)
      currentUsedWidth += estWidth
    }
  }
  if (currentGroup.length > 0) {
    systemMeasureGroups.push(currentGroup)
  }

  const systems: LayoutSystem[] = []
  const allLayoutMeasures: LayoutMeasure[] = []
  let cursorY = SCORE_PAGE_TOP

  for (let sysIdx = 0; sysIdx < systemMeasureGroups.length; sysIdx++) {
    const group = systemMeasureGroups[sysIdx]
    const isLastSystem = sysIdx === systemMeasureGroups.length - 1
    const trebleTopY = cursorY
    const bassTopY = trebleTopY + SCORE_STAFF_HEIGHT + SCORE_TREBLE_BASS_GAP
    const bottomY = bassTopY + SCORE_STAFF_HEIGHT

    const clefX = pageX + 12
    const keySigX = clefX + 26
    const measuresStartX = pageX + prefixWidth
    const availMeasuresWidth = Math.max(120, pageWidth - prefixWidth)

    const minWidths = group.map((m) => {
      const nextM = model.measures[m.index + 1]
      const hasEndCourtesyClef = Boolean(
        nextM && (nextM.treble.clefChanged || nextM.bass.clefChanged),
      )
      return estimateMeasureMinWidth(m, m.timeSignatureChanged, hasEndCourtesyClef)
    })
    const totalMinWidth = minWidths.reduce((a, b) => a + b, 0)

    // Justify systems across full width; keep short final systems proportional.
    const shouldJustify = !isLastSystem || totalMinWidth >= availMeasuresWidth * 0.58
    const scale = shouldJustify
      ? availMeasuresWidth / Math.max(1, totalMinWidth)
      : Math.min(1.25, availMeasuresWidth / Math.max(1, totalMinWidth))

    const layoutMeasures: LayoutMeasure[] = []
    let mX = measuresStartX

    for (let j = 0; j < group.length; j++) {
      const mData = group[j]
      const mWidth = minWidths[j] * scale
      const showTimeSig = mData.timeSignatureChanged
      const nextM = model.measures[mData.index + 1]
      const hasEndCourtesyClef = Boolean(
        nextM && (nextM.treble.clefChanged || nextM.bass.clefChanged),
      )
      const timeSigX = mX + 8
      const contentStartX = mX + (showTimeSig ? 34 : 14)
      const contentEndX = mX + mWidth - 10 - (hasEndCourtesyClef ? 24 : 0)
      const measureCenterX = (contentStartX + contentEndX) / 2

      const slotXMap = computeSlotXMap(mData, contentStartX, contentEndX)
      const treble = layoutStaffMeasure(mData.treble, trebleTopY, slotXMap, measureCenterX)
      const bass = layoutStaffMeasure(mData.bass, bassTopY, slotXMap, measureCenterX)

      // Collect distinct chord onsets (for snap-to-note cursor).
      const onsetMap = new Map<number, { time: number; slot: number; x: number }>()
      for (const staff of [treble, bass]) {
        for (const lev of staff.events) {
          if (lev.event.kind === 'chord' && !onsetMap.has(lev.event.startSlot)) {
            onsetMap.set(lev.event.startSlot, {
              time: lev.event.startTime,
              slot: lev.event.startSlot,
              x: lev.x,
            })
          }
        }
      }
      const onsets = Array.from(onsetMap.values()).sort((a, b) => a.slot - b.slot)

      // Slot anchors for smooth continuous cursor interpolation across the measure.
      const slotAnchors: Array<{ slot: number; x: number }> = Array.from(slotXMap.entries())
        .map(([slot, x]) => ({ slot, x }))
        .sort((a, b) => a.slot - b.slot)
      slotAnchors.push({ slot: mData.totalSlots, x: mX + mWidth })

      const lm: LayoutMeasure = {
        data: mData,
        systemIndex: sysIdx,
        isSystemStart: j === 0,
        x: mX,
        width: mWidth,
        contentStartX,
        contentEndX,
        showTimeSig,
        timeSigX,
        treble,
        bass,
        onsets,
        slotAnchors,
      }
      layoutMeasures.push(lm)
      allLayoutMeasures.push(lm)
      mX += mWidth
    }

    // Bridge each measure's final cursor anchor to the next measure's first beat
    // on the same system so the playhead glides smoothly across barlines.
    for (let j = 0; j < layoutMeasures.length - 1; j++) {
      const curr = layoutMeasures[j]
      const next = layoutMeasures[j + 1]
      const lastAnchor = curr.slotAnchors[curr.slotAnchors.length - 1]
      if (lastAnchor && next.slotAnchors.length > 0) {
        lastAnchor.x = next.slotAnchors[0].x
      }
    }

    const systemWidth = mX - pageX
    systems.push({
      index: sysIdx,
      x: pageX,
      width: systemWidth,
      topY: trebleTopY,
      trebleTopY,
      bassTopY,
      bottomY,
      clefX,
      keySigX,
      measuresStartX,
      measures: layoutMeasures,
    })

    cursorY = bottomY + SCORE_SYSTEM_GAP
  }

  return {
    model,
    pageX,
    pageWidth,
    totalHeight: cursorY - SCORE_SYSTEM_GAP + SCORE_PAGE_BOTTOM,
    systems,
    measures: allLayoutMeasures,
  }
}

/**
 * Interpolate the X coordinate for a given playback time inside a LayoutMeasure.
 */
export function getMeasureCursorX(
  measure: LayoutMeasure,
  time: number,
  mode: 'continuous' | 'snap',
): number {
  const { startTime, duration, totalSlots } = measure.data
  if (duration <= 0) return measure.contentStartX

  if (mode === 'snap' && measure.onsets.length > 0) {
    let active = measure.onsets[0]
    for (const onset of measure.onsets) {
      if (onset.time <= time + 0.015) {
        active = onset
      } else {
        break
      }
    }
    return active.x
  }

  // Continuous mode: piecewise linear interpolation across slotAnchors
  const frac = Math.max(0, Math.min(1, (time - startTime) / duration))
  const slot = frac * totalSlots
  const anchors = measure.slotAnchors
  if (anchors.length === 0) {
    return measure.contentStartX + frac * (measure.x + measure.width - measure.contentStartX)
  }
  if (slot <= anchors[0].slot) return anchors[0].x

  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1]
    const curr = anchors[i]
    if (slot <= curr.slot) {
      const span = Math.max(0.0001, curr.slot - prev.slot)
      const localT = (slot - prev.slot) / span
      return prev.x + (curr.x - prev.x) * localT
    }
  }
  return anchors[anchors.length - 1].x
}

/**
 * Hit-test a point in document coordinates (x, docY) to find the target seek time in seconds.
 */
export function findSeekTimeAtPoint(
  layout: ScoreLayout,
  x: number,
  docY: number,
): number | null {
  for (const sys of layout.systems) {
    if (docY >= sys.topY - 24 && docY <= sys.bottomY + 24) {
      for (const m of sys.measures) {
        if (x >= m.x && x <= m.x + m.width) {
          const frac = Math.max(
            0,
            Math.min(0.99, (x - m.contentStartX) / Math.max(1, m.x + m.width - m.contentStartX)),
          )
          return m.data.startTime + frac * m.data.duration
        }
      }
    }
  }
  return null
}
