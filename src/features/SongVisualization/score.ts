import {
  getFixedDoNoteFromKey,
  getKeyDetails,
  glyphs,
  KEY_SIGNATURE,
  NOTE_LABELS,
} from '@/features/theory'
import { Clef, Hand, HandSettings, ScoreMeasureNumbersMode, ScoreOptions, Song } from '@/types'
import { GivenState } from './canvas-renderer'
import {
  computeScoreLayout,
  findSeekTimeAtPoint,
  getMeasureCursorX,
  LayoutBeam,
  LayoutEvent,
  LayoutMeasure,
  LayoutStaffMeasure,
  LayoutSystem,
  SCORE_HALF_SPACE,
  SCORE_NOTEHEAD_WIDTH,
  SCORE_STAFF_HEIGHT,
  SCORE_STAFF_SPACE,
  SCORE_TREBLE_BASS_GAP,
  ScoreLayout,
} from './score-layout'
import {
  AccidentalType,
  buildScoreModel,
  DurationType,
  DynamicMarking,
  getStaffRow,
  ScoreChordEvent,
  ScoreNoteHead,
  ScoreRestEvent,
} from './score-model'
import { DEFAULT_SCORE_OPTIONS } from './utils'

const DYNAMIC_GLYPHS: Record<DynamicMarking, string> = {
  ppp: glyphs.dynamicPPP,
  pp: glyphs.dynamicPP,
  p: glyphs.dynamicP,
  mp: glyphs.dynamicMP,
  mf: glyphs.dynamicMF,
  f: glyphs.dynamicF,
  ff: glyphs.dynamicFF,
  fff: glyphs.dynamicFFF,
}

const MUSIC_FONT = 'Leland'
const GLYPH_FONT_SIZE = SCORE_STAFF_HEIGHT

type ScorePalette = {
  pageBg: string
  ink: string
  staffLine: string
  measureNum: string
  selectedNote: string
  selectedHalo: string
  cursorFill: string
  loopTint: string
  loopBorder: string
}

const LIGHT_SCORE_PALETTE: ScorePalette = {
  pageBg: '#faf7f0',
  ink: '#111111',
  staffLine: '#27272a',
  measureNum: '#52525b',
  selectedNote: '#d97706',
  selectedHalo: 'rgba(217, 119, 6, 0.28)',
  cursorFill: 'rgba(121, 74, 227, 0.34)',
  loopTint: 'rgba(24, 24, 27, 0.08)',
  loopBorder: 'rgba(63, 63, 70, 0.45)',
}

const DARK_SCORE_PALETTE: ScorePalette = {
  pageBg: '#000000',
  ink: '#ffffff',
  staffLine: '#52525b',
  measureNum: '#a1a1aa',
  selectedNote: '#f59e0b',
  selectedHalo: 'rgba(245, 158, 11, 0.32)',
  cursorFill: 'rgba(139, 92, 246, 0.38)',
  loopTint: 'rgba(244, 244, 245, 0.1)',
  loopBorder: 'rgba(161, 161, 170, 0.45)',
}

let activePalette: ScorePalette = LIGHT_SCORE_PALETTE

type LayoutCache = {
  song: Song
  width: number
  keySignature: KEY_SIGNATURE
  transpose: number
  hand: Hand
  handsKey: string
  layout: ScoreLayout
}

let cachedLayout: LayoutCache | null = null

// Scroll state for Score Mode (supports smooth auto-follow + manual wheel scrolling).
let scoreScrollY = 0
let lastAutoFollowTime = -1
let manualScrollOverride = false
let lastRenderedSong: Song | null = null

export function scrollScoreBy(deltaY: number, viewportHeight: number) {
  if (!cachedLayout) return
  const maxScroll = Math.max(0, cachedLayout.layout.totalHeight - viewportHeight)
  scoreScrollY = Math.max(0, Math.min(maxScroll, scoreScrollY + deltaY))
  manualScrollOverride = true
}

export type ScoreNoteHit = {
  noteIndex: number
  midiNote: number
  originalMidiNote: number
  track: number
  measure: number
  finger?: 1 | 2 | 3 | 4 | 5
}

export function getScoreNoteAtClientPoint(x: number, y: number): ScoreNoteHit | null {
  if (!cachedLayout) return null
  const docY = y + scoreScrollY
  let bestHit: ScoreNoteHit | null = null
  let bestDistSq = 18 * 18 // 18px hit radius

  for (const sys of cachedLayout.layout.systems) {
    if (docY < sys.topY - 40 || docY > sys.bottomY + 40) continue
    for (const m of sys.measures) {
      if (x < m.x - 16 || x > m.x + m.width + 16) continue
      for (const staff of [m.treble, m.bass]) {
        for (const lev of staff.events) {
          if (lev.event.kind !== 'chord') continue
          for (let nIdx = 0; nIdx < lev.event.notes.length; nIdx++) {
            const note = lev.event.notes[nIdx]
            const nx = lev.x + (lev.noteOffsetsX[nIdx] ?? 0) + SCORE_NOTEHEAD_WIDTH * 0.5
            const ny = staff.staffTopY + note.staffRow * SCORE_HALF_SPACE
            const dx = x - nx
            const dy = docY - ny
            const distSq = dx * dx + dy * dy
            if (distSq < bestDistSq) {
              bestDistSq = distSq
              bestHit = {
                noteIndex: note.noteIndex,
                midiNote: note.midiNote,
                originalMidiNote: note.originalMidiNote,
                track: note.track,
                measure: m.data.number,
                finger: note.finger,
              }
            }
          }
        }
      }
    }
  }
  return bestHit
}

export function getScoreSeekTimeAtClientPoint(x: number, y: number): number | null {
  if (!cachedLayout) return null
  return findSeekTimeAtPoint(cachedLayout.layout, x, y + scoreScrollY)
}

function serializeHands(hands: HandSettings): string {
  return Object.entries(hands)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, h]) => `${id}:${h.hand}`)
    .join(',')
}

function getOrBuildLayout(state: GivenState): ScoreLayout | null {
  if (!state.song) return null
  const handsKey = serializeHands(state.hands)
  const width = Math.round(state.windowWidth)

  if (
    cachedLayout &&
    cachedLayout.song === state.song &&
    cachedLayout.width === width &&
    cachedLayout.keySignature === state.keySignature &&
    cachedLayout.transpose === state.transpose &&
    cachedLayout.hand === state.hand &&
    cachedLayout.handsKey === handsKey
  ) {
    return cachedLayout.layout
  }

  const model = buildScoreModel(state.song, {
    keySignature: state.keySignature,
    transpose: state.transpose,
    hand: state.hand,
    hands: state.hands,
  })
  const layout = computeScoreLayout(model, width)
  cachedLayout = {
    song: state.song,
    width,
    keySignature: state.keySignature,
    transpose: state.transpose,
    hand: state.hand,
    handsKey,
    layout,
  }

  if (lastRenderedSong !== state.song) {
    scoreScrollY = 0
    manualScrollOverride = false
    lastRenderedSong = state.song
  }

  return layout
}

function findActiveMeasure(layout: ScoreLayout, time: number): LayoutMeasure | null {
  const measures = layout.measures
  if (measures.length === 0) return null
  if (time <= measures[0].data.startTime) return measures[0]

  let lo = 0
  let hi = measures.length - 1
  let best = measures[0]
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (measures[mid].data.startTime <= time + 1e-4) {
      best = measures[mid]
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function shouldShowMeasureNumber(measure: LayoutMeasure, mode: ScoreMeasureNumbersMode): boolean {
  const num = measure.data.number
  switch (mode) {
    case 'none':
      return false
    case 'every':
      return true
    case 'every-4th':
      return num === 1 || num % 4 === 0
    case 'every-8th':
      return num === 1 || num % 8 === 0
    case 'system-starts':
      return measure.isSystemStart
  }
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width = 1,
  color = activePalette.ink,
) {
  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

function drawFiveStaffLines(ctx: CanvasRenderingContext2D, x1: number, x2: number, topY: number) {
  ctx.beginPath()
  ctx.strokeStyle = activePalette.staffLine
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = Math.round(topY + i * SCORE_STAFF_SPACE) + 0.5
    ctx.moveTo(x1, y)
    ctx.lineTo(x2, y)
  }
  ctx.stroke()
}

function drawKeySignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  staffTopY: number,
  keySignature: KEY_SIGNATURE,
  clef: Clef,
) {
  const details = getKeyDetails(keySignature)
  if (details.notes.length === 0) return

  const glyph = details.type === 'flat' ? glyphs.accidentalFlat : glyphs.accidentalSharp
  ctx.font = `${GLYPH_FONT_SIZE}px ${MUSIC_FONT}`
  ctx.fillStyle = activePalette.ink

  let curX = x
  for (const step of details.notes) {
    let octave = clef === 'treble' ? 5 : 3
    if (details.type === 'flat') {
      if (step === 'B' || step === 'A' || step === 'G' || step === 'F') {
        octave = clef === 'treble' ? 4 : 2
      }
      if (step === 'C') {
        octave = clef === 'treble' ? 5 : 3
      }
      if (step === 'B') {
        octave = clef === 'treble' ? 4 : 2
      }
    } else {
      if (step === 'A' || step === 'B') {
        octave--
      }
    }
    const row = getStaffRow(step, octave, clef)
    const y = staffTopY + row * SCORE_HALF_SPACE
    ctx.fillText(glyph, curX, y)
    curX += 9.5
  }
}

function drawTimeSignature(
  ctx: CanvasRenderingContext2D,
  x: number,
  staffTopY: number,
  ts: { numerator: number; denominator: number },
) {
  const numStr = String(ts.numerator)
  const denStr = String(ts.denominator)
  ctx.font = `${GLYPH_FONT_SIZE}px ${MUSIC_FONT}`
  ctx.fillStyle = activePalette.ink

  const drawDigits = (str: string, y: number) => {
    let curX = x
    for (const ch of str) {
      const g = (glyphs as Record<string, string>)[`timeSig${ch}`]
      if (g) {
        ctx.fillText(g, curX, y)
        curX += 11
      }
    }
  }

  drawDigits(numStr, staffTopY + SCORE_STAFF_SPACE)
  drawDigits(denStr, staffTopY + SCORE_STAFF_SPACE * 3)
}

function getNoteheadGlyph(durationType: DurationType): string {
  if (durationType === 'whole') return glyphs.noteheadWhole
  if (durationType === 'half') return glyphs.noteheadHalf
  return glyphs.noteheadBlack
}

function getFlagGlyph(durationType: DurationType, stemDir: -1 | 1): string | null {
  if (durationType === 'eighth') return stemDir === -1 ? glyphs.flag8thUp : glyphs.flag8thDown
  if (durationType === '16th') return stemDir === -1 ? glyphs.flag16thUp : glyphs.flag16thDown
  if (durationType === '32nd') return stemDir === -1 ? glyphs.flag32ndUp : glyphs.flag32ndDown
  return null
}

function getAccidentalGlyph(acc: AccidentalType): string {
  switch (acc) {
    case 'sharp':
      return glyphs.accidentalSharp
    case 'flat':
      return glyphs.accidentalFlat
    case 'natural':
      return glyphs.accidentalNatural
  }
}

function getRestGlyph(rest: ScoreRestEvent): { glyph: string; yOffset: number } {
  if (rest.isWholeMeasureRest || rest.durationType === 'whole') {
    return { glyph: glyphs.restWhole, yOffset: SCORE_STAFF_SPACE * 1 }
  }
  switch (rest.durationType) {
    case 'half':
      return { glyph: glyphs.restHalf, yOffset: SCORE_STAFF_SPACE * 2 }
    case 'quarter':
      return { glyph: glyphs.restQuarter, yOffset: SCORE_STAFF_SPACE * 2 }
    case 'eighth':
      return { glyph: glyphs.rest8th, yOffset: SCORE_STAFF_SPACE * 2 }
    case '16th':
      return { glyph: glyphs.rest16th, yOffset: SCORE_STAFF_SPACE * 2 }
    case '32nd':
      return { glyph: glyphs.rest32nd, yOffset: SCORE_STAFF_SPACE * 2 }
  }
}

function drawLedgerLinesForRow(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  staffTopY: number,
  staffRow: number,
  color: string,
) {
  if (staffRow >= 0 && staffRow <= 8) return
  const halfLen = SCORE_NOTEHEAD_WIDTH * 0.78
  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.1
  if (staffRow < 0) {
    const startRow = staffRow % 2 === 0 ? staffRow : staffRow + 1
    for (let r = startRow; r <= -2; r += 2) {
      const y = staffTopY + r * SCORE_HALF_SPACE
      ctx.moveTo(centerX - halfLen, y)
      ctx.lineTo(centerX + halfLen, y)
    }
  } else {
    const endRow = staffRow % 2 === 0 ? staffRow : staffRow - 1
    for (let r = 10; r <= endRow; r += 2) {
      const y = staffTopY + r * SCORE_HALF_SPACE
      ctx.moveTo(centerX - halfLen, y)
      ctx.lineTo(centerX + halfLen, y)
    }
  }
  ctx.stroke()
}

function drawTieCurve(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  curveDir: -1 | 1, // -1 curves up, +1 curves down
  color: string,
) {
  const span = Math.max(8, x2 - x1)
  const arch = Math.min(11, Math.max(5, span * 0.22)) * curveDir
  const midX = (x1 + x2) / 2

  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6
  ctx.moveTo(x1, y)
  ctx.quadraticCurveTo(midX, y + arch, x2, y)
  ctx.stroke()
}

function isNoteSounding(note: ScoreNoteHead, time: number): boolean {
  return time >= note.noteStartTime - 0.02 && time <= note.noteEndTime + 0.03
}

/** Draw a clean neutral playhead band across the grand staff. */
function drawPlayheadCursor(
  ctx: CanvasRenderingContext2D,
  cursorX: number,
  trebleTopY: number,
  bottomY: number,
) {
  const barWidth = 20
  const centerX = cursorX + SCORE_NOTEHEAD_WIDTH * 0.5
  const top = trebleTopY - 12
  const height = bottomY - trebleTopY + 24

  ctx.save()
  ctx.fillStyle = activePalette.cursorFill
  ctx.beginPath()
  ctx.roundRect(centerX - barWidth * 0.5, top, barWidth, height, 2)
  ctx.fill()
  ctx.restore()
}

function drawStaffMeasure(
  ctx: CanvasRenderingContext2D,
  staff: LayoutStaffMeasure,
  measure: LayoutMeasure,
  noteLabels: NOTE_LABELS,
  selectedNoteIndex?: number | null,
) {
  const { staffTopY, events, beams } = staff
  const hasVoice2 = events.some((item) => item.event.voice === 2)

  // 1. Draw rests and chords (noteheads, ledger lines, accidentals, dots, stems, flags, ties)
  for (let i = 0; i < events.length; i++) {
    const lev = events[i]
    const ev = lev.event

    if (ev.kind === 'rest') {
      const { glyph, yOffset } = getRestGlyph(ev)
      const voiceShiftY =
        hasVoice2 && !ev.isWholeMeasureRest
          ? ev.voice === 1
            ? -SCORE_STAFF_SPACE * 0.9
            : ev.voice === 2
              ? SCORE_STAFF_SPACE * 0.9
              : 0
          : 0
      ctx.font = `${GLYPH_FONT_SIZE}px ${MUSIC_FONT}`
      ctx.fillStyle = activePalette.ink
      ctx.fillText(glyph, lev.x - 4, staffTopY + yOffset + voiceShiftY)
      if (ev.dotted && !ev.isWholeMeasureRest) {
        ctx.fillText(glyphs.augmentationDot, lev.x + 9, staffTopY + yOffset + voiceShiftY - 4)
      }
      continue
    }

    const chord = ev as ScoreChordEvent
    const noteheadGlyph = getNoteheadGlyph(chord.durationType)

    if (chord.arpeggiated && chord.notes.length >= 2) {
      let minRow = Infinity
      let maxRow = -Infinity
      let hasAccidental = false
      for (const n of chord.notes) {
        if (n.staffRow < minRow) minRow = n.staffRow
        if (n.staffRow > maxRow) maxRow = n.staffRow
        if (n.accidental) hasAccidental = true
      }
      const minNoteX = lev.x + Math.min(0, ...lev.noteOffsetsX)
      const arpX = minNoteX - (hasAccidental ? 16 : 6)
      const yTop = staffTopY + minRow * SCORE_HALF_SPACE - 3
      const yBot = staffTopY + maxRow * SCORE_HALF_SPACE + 3
      const waveStep = 3.4
      ctx.save()
      ctx.strokeStyle = activePalette.ink
      ctx.lineWidth = 0.95
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(arpX, yBot)
      let y = yBot
      let dir = 1
      while (y > yTop) {
        const nextY = Math.max(yTop, y - waveStep)
        const midY = (y + nextY) / 2
        ctx.quadraticCurveTo(arpX + dir * 1.65, midY, arpX, nextY)
        y = nextY
        dir *= -1
      }
      ctx.stroke()
      ctx.restore()
    }

    // Stem (for non-whole notes)
    if (chord.durationType !== 'whole') {
      drawLine(ctx, lev.stemX, lev.stemBaseY, lev.stemX, lev.stemTipY, 1.65, activePalette.ink)

      // Flag if beamable and not part of a beam group
      if (chord.beamCount > 0 && chord.beamGroupId === undefined) {
        const flagGlyph = getFlagGlyph(chord.durationType, lev.stemDir)
        if (flagGlyph) {
          ctx.font = `${GLYPH_FONT_SIZE}px ${MUSIC_FONT}`
          ctx.fillStyle = activePalette.ink
          ctx.fillText(flagGlyph, lev.stemX - 0.5, lev.stemTipY)
        }
      }
    }

    // Individual noteheads in the chord
    for (let nIdx = 0; nIdx < chord.notes.length; nIdx++) {
      const note = chord.notes[nIdx]
      const isSelected = selectedNoteIndex != null && note.noteIndex === selectedNoteIndex
      const noteColor = isSelected ? activePalette.selectedNote : activePalette.ink
      const nx = lev.x + (lev.noteOffsetsX[nIdx] ?? 0)
      const ny = staffTopY + note.staffRow * SCORE_HALF_SPACE

      drawLedgerLinesForRow(
        ctx,
        nx + SCORE_NOTEHEAD_WIDTH * 0.5,
        staffTopY,
        note.staffRow,
        noteColor,
      )

      if (isSelected) {
        ctx.save()
        ctx.fillStyle = activePalette.selectedHalo
        ctx.beginPath()
        ctx.ellipse(
          nx + SCORE_NOTEHEAD_WIDTH * 0.5,
          ny,
          SCORE_NOTEHEAD_WIDTH * 1.05,
          SCORE_HALF_SPACE * 1.55,
          0,
          0,
          Math.PI * 2,
        )
        ctx.fill()
        ctx.restore()
      }

      ctx.font = `${GLYPH_FONT_SIZE}px ${MUSIC_FONT}`
      ctx.fillStyle = noteColor
      ctx.fillText(noteheadGlyph, nx, ny)

      if (note.accidental) {
        ctx.fillText(getAccidentalGlyph(note.accidental), nx - 11, ny)
      }

      if (chord.dotted) {
        // Place dot in a space (if note sits on an even line row, nudge up half a space)
        const dotY = note.staffRow % 2 === 0 ? ny - SCORE_HALF_SPACE * 0.8 : ny
        ctx.fillText(glyphs.augmentationDot, nx + SCORE_NOTEHEAD_WIDTH + 3, dotY)
      }

      // Ties to next event in this measure or to the barline
      if (note.tieToNext) {
        const nextEv = events[i + 1]
        const targetX = nextEv ? nextEv.x - 2 : measure.x + measure.width - 2
        const curveDir: -1 | 1 = lev.stemDir === -1 ? 1 : -1
        const tieY = ny + curveDir * 4
        drawTieCurve(ctx, nx + SCORE_NOTEHEAD_WIDTH + 1, targetX, tieY, curveDir, noteColor)
      }
    }

    const minNoteY =
      chord.notes.length > 0
        ? Math.min(...chord.notes.map((n) => staffTopY + n.staffRow * SCORE_HALF_SPACE))
        : staffTopY
    const stemTopY = lev.stemDir === -1 && chord.durationType !== 'whole' ? lev.stemTipY : staffTopY
    const topObstructionY = Math.min(staffTopY, minNoteY, stemTopY)

    if (noteLabels !== 'none' && chord.notes.length > 0) {
      const baseLabelY = Math.min(staffTopY - 12, topObstructionY - 8)
      ctx.save()
      ctx.font = `700 ${noteLabels === 'alphabetical' ? 11 : 9.5}px ui-sans-serif, system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      for (let nIdx = 0; nIdx < chord.notes.length; nIdx++) {
        const note = chord.notes[nIdx]
        const isSelected = selectedNoteIndex != null && note.noteIndex === selectedNoteIndex
        const noteText =
          noteLabels === 'alphabetical' ? note.step : getFixedDoNoteFromKey(note.step)
        ctx.fillStyle = isSelected ? activePalette.selectedNote : activePalette.ink
        ctx.fillText(noteText, lev.x + SCORE_NOTEHEAD_WIDTH * 0.5, baseLabelY - nIdx * 11)
      }
      ctx.restore()
    }

    const fingeredNotes = chord.notes.filter((n) => Boolean(n.finger))
    if (fingeredNotes.length > 0) {
      const baseAboveY = topObstructionY - 8
      const baseFingerY =
        noteLabels !== 'none'
          ? Math.min(
              baseAboveY,
              Math.min(staffTopY - 12, topObstructionY - 8) - chord.notes.length * 11,
            )
          : baseAboveY
      ctx.save()
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      for (let fIdx = 0; fIdx < fingeredNotes.length; fIdx++) {
        const note = fingeredNotes[fIdx]
        const isSelected = selectedNoteIndex != null && note.noteIndex === selectedNoteIndex
        ctx.fillStyle = isSelected ? activePalette.selectedNote : activePalette.ink
        ctx.fillText(
          String(note.finger),
          lev.x + SCORE_NOTEHEAD_WIDTH * 0.5,
          baseFingerY - fIdx * 11,
        )
      }
      ctx.restore()
    }
  }

  // 2. Draw beam groups
  for (const beam of beams) {
    drawBeamGroup(ctx, beam, staff)
  }
}

function drawBeamGroup(ctx: CanvasRenderingContext2D, beam: LayoutBeam, staff: LayoutStaffMeasure) {
  const { startX, endX, startY, endY, stemDir, group } = beam
  const color = activePalette.ink

  const beamThickness = Math.max(4, SCORE_STAFF_SPACE * 0.44)
  const beamGap = SCORE_STAFF_SPACE * 0.62
  const dx = Math.max(1, endX - startX)
  const yAtX = (x: number) => startY + ((endY - startY) * (x - startX)) / dx

  const drawBeamSegment = (x1: number, x2: number, level: number) => {
    const offset = -stemDir * level * beamGap
    const y1 = yAtX(x1) + offset
    const y2 = yAtX(x2) + offset
    const thickDir = -stemDir * beamThickness

    ctx.beginPath()
    ctx.fillStyle = color
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.lineTo(x2, y2 + thickDir)
    ctx.lineTo(x1, y1 + thickDir)
    ctx.closePath()
    ctx.fill()
  }

  // Primary 8th-note beam spans the entire group
  drawBeamSegment(startX, endX, 0)

  // Secondary (16th) and tertiary (32nd) beams
  for (let level = 1; level < group.maxBeams; level++) {
    const requiredBeams = level + 1
    const indices = group.eventIndices
    let segStart: number | null = null

    for (let k = 0; k < indices.length; k++) {
      const ev = staff.events[indices[k]].event as ScoreChordEvent
      const hasLevel = ev.beamCount >= requiredBeams

      if (hasLevel && segStart === null) {
        segStart = k
      }
      const isEnd = !hasLevel || k === indices.length - 1
      if (segStart !== null && isEnd) {
        const segEnd = hasLevel ? k : k - 1
        if (segEnd > segStart) {
          drawBeamSegment(beam.stemXs[segStart], beam.stemXs[segEnd], level)
        } else {
          // Single-note beamlet (stub)
          const stemX = beam.stemXs[segStart]
          const stubLen = 8
          const x1 = segStart === indices.length - 1 ? stemX - stubLen : stemX
          const x2 = segStart === indices.length - 1 ? stemX : stemX + stubLen
          drawBeamSegment(x1, x2, level)
        }
        segStart = null
      }
    }
  }

  // Tuplet numeral ("3") centered outside the primary beam
  if (group.tuplet === 3) {
    const midX = (startX + endX) / 2
    const midY = (startY + endY) / 2
    const offsetY = stemDir * 11
    ctx.save()
    ctx.font = `italic 700 ${Math.round(SCORE_STAFF_SPACE * 1.15)}px Georgia, "Times New Roman", serif`
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('3', midX, midY + offsetY)
    ctx.restore()
  }
}

function drawSystem(
  ctx: CanvasRenderingContext2D,
  sys: LayoutSystem,
  layout: ScoreLayout,
  state: GivenState,
  scoreOptions: ScoreOptions,
  activeMeasure: LayoutMeasure | null,
) {
  const totalMeasures = layout.measures.length
  const xStart = sys.x
  const xEnd = sys.x + sys.width

  // Loop range highlight behind staves
  if (state.selectedRange) {
    const { start, end } = state.selectedRange
    for (const m of sys.measures) {
      if (m.data.endTime > start && m.data.startTime < end) {
        const top = sys.trebleTopY - 8
        const bottom = sys.bottomY + 8
        ctx.fillStyle = activePalette.loopTint
        ctx.fillRect(m.x, top, m.width, bottom - top)
        drawLine(ctx, m.x, top, m.x + m.width, top, 2, activePalette.loopBorder)
        drawLine(ctx, m.x, bottom, m.x + m.width, bottom, 2, activePalette.loopBorder)
      }
    }
  }

  // Grand staff lines
  drawFiveStaffLines(ctx, xStart, xEnd, sys.trebleTopY)
  drawFiveStaffLines(ctx, xStart, xEnd, sys.bassTopY)

  // Left connecting barline & curly brace
  drawLine(ctx, xStart, sys.trebleTopY, xStart, sys.bottomY, 1.25, activePalette.ink)
  ctx.font = `${sys.bottomY - sys.trebleTopY}px ${MUSIC_FONT}`
  ctx.fillStyle = activePalette.ink
  ctx.fillText(glyphs.brace, xStart - 13, sys.bottomY)

  // Treble & Bass clefs (system start follows the first measure's active clef on each staff)
  const drawStaffClef = (x: number, staffTopY: number, clef: 'treble' | 'bass', scale = 1) => {
    ctx.font = `${GLYPH_FONT_SIZE * scale}px ${MUSIC_FONT}`
    ctx.fillStyle = activePalette.ink
    if (clef === 'treble') {
      ctx.fillText(glyphs.gClef, x, staffTopY + SCORE_STAFF_SPACE * 3)
    } else {
      ctx.fillText(glyphs.fClef, x, staffTopY + SCORE_STAFF_SPACE * 1)
    }
  }

  const startUpperClef = sys.measures[0]?.data.treble.clef ?? 'treble'
  const startLowerClef = sys.measures[0]?.data.bass.clef ?? 'bass'
  drawStaffClef(sys.clefX, sys.trebleTopY, startUpperClef)
  drawStaffClef(sys.clefX, sys.bassTopY, startLowerClef)

  // Key signatures on both staves matching each staff's active start clef
  drawKeySignature(ctx, sys.keySigX, sys.trebleTopY, layout.model.keySignature, startUpperClef)
  drawKeySignature(ctx, sys.keySigX, sys.bassTopY, layout.model.keySignature, startLowerClef)

  // Measures inside this system
  for (let mIdx = 0; mIdx < sys.measures.length; mIdx++) {
    const m = sys.measures[mIdx]

    if (m.showTimeSig) {
      drawTimeSignature(ctx, m.timeSigX, sys.trebleTopY, m.data.timeSignature)
      drawTimeSignature(ctx, m.timeSigX, sys.bassTopY, m.data.timeSignature)
    }

    if (shouldShowMeasureNumber(m, scoreOptions.measureNumbers)) {
      ctx.font = '500 10.5px ui-sans-serif, system-ui, sans-serif'
      ctx.fillStyle = activePalette.measureNum
      const measureNumX = m.isSystemStart ? sys.clefX - 4 : m.x + 2
      let trebleTopAtLeft = sys.trebleTopY
      for (const lev of m.treble.events) {
        if (lev.event.kind !== 'chord' || lev.x > measureNumX + 30) continue
        for (const n of lev.event.notes) {
          trebleTopAtLeft = Math.min(
            trebleTopAtLeft,
            sys.trebleTopY + n.staffRow * SCORE_HALF_SPACE,
          )
        }
        if (lev.stemDir === -1 && lev.event.durationType !== 'whole') {
          trebleTopAtLeft = Math.min(trebleTopAtLeft, lev.stemTipY)
        }
      }
      const baseMeasureNumY =
        !m.isSystemStart && m.data.treble.ottavaAlta ? sys.trebleTopY - 28 : sys.trebleTopY - 12
      const measureNumY = Math.min(baseMeasureNumY, trebleTopAtLeft - 10)
      ctx.fillText(String(m.data.number), measureNumX, measureNumY)
    }

    if (m.data.treble.ottavaAlta) {
      let runStart = mIdx
      while (runStart > 0 && sys.measures[runStart - 1].data.treble.ottavaAlta) {
        runStart--
      }
      let runEnd = mIdx
      while (runEnd + 1 < sys.measures.length && sys.measures[runEnd + 1].data.treble.ottavaAlta) {
        runEnd++
      }
      let minTopY = sys.trebleTopY
      for (let r = runStart; r <= runEnd; r++) {
        for (const lev of sys.measures[r].treble.events) {
          if (lev.event.kind !== 'chord') continue
          for (const n of lev.event.notes) {
            minTopY = Math.min(minTopY, sys.trebleTopY + n.staffRow * SCORE_HALF_SPACE)
          }
          if (lev.stemDir === -1 && lev.event.durationType !== 'whole') {
            minTopY = Math.min(minTopY, lev.stemTipY)
          }
        }
      }
      const ottavaY = Math.min(sys.trebleTopY - 14, minTopY - 12)
      const isRunStart = mIdx === runStart
      const isRunEnd = mIdx === runEnd
      const labelX = m.isSystemStart ? m.contentStartX - 3 : Math.max(m.contentStartX - 3, m.x + 16)
      const dashStartX = isRunStart ? labelX + 9 : m.x
      const dashEndX = isRunEnd ? m.x + m.width - 5 : m.x + m.width

      ctx.save()
      ctx.fillStyle = activePalette.ink
      ctx.font = 'italic 700 10.5px Georgia, serif'
      ctx.textBaseline = 'middle'
      if (isRunStart) {
        ctx.fillText('8', labelX, ottavaY)
      }
      if (dashEndX > dashStartX + 4) {
        ctx.strokeStyle = activePalette.ink
        ctx.lineWidth = 1.0
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(dashStartX, ottavaY - 2)
        ctx.lineTo(dashEndX, ottavaY - 2)
        ctx.stroke()
        if (isRunEnd) {
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.moveTo(dashEndX, ottavaY - 2)
          ctx.lineTo(dashEndX, ottavaY + 4)
          ctx.stroke()
        }
      }
      ctx.restore()
    }

    // Playhead cursor inside the active measure
    if (activeMeasure && activeMeasure.data.index === m.data.index) {
      const cursorX = getMeasureCursorX(m, state.time, scoreOptions.cursor)
      drawPlayheadCursor(ctx, cursorX, sys.trebleTopY, sys.bottomY)
    }

    // Draw notes, rests, stems, beams, ties for treble & bass
    drawStaffMeasure(ctx, m.treble, m, state.noteLabels, state.selectedNoteIndex)
    drawStaffMeasure(ctx, m.bass, m, state.noteLabels, state.selectedNoteIndex)

    // Dynamic marking (pp, p, mp, mf, f, ff) placed cleanly between staves without hitting notes/stems
    if (m.data.dynamic) {
      const dynGlyph = DYNAMIC_GLYPHS[m.data.dynamic]
      const dynFontSize = SCORE_STAFF_SPACE * 2.4
      ctx.font = `${dynFontSize}px ${MUSIC_FONT}`
      const dynWidth = Math.max(18, ctx.measureText(dynGlyph).width)
      const dynHeight = dynFontSize * 0.65

      const firstChordEvent =
        m.treble.events.find((e) => e.event.kind === 'chord') ??
        m.bass.events.find((e) => e.event.kind === 'chord') ??
        m.treble.events[0] ??
        m.bass.events[0]
      const baseEventX = firstChordEvent?.x ?? m.contentStartX
      const minX = Math.max(m.contentStartX - 2, m.x + 4)
      const maxX = Math.max(minX, m.x + m.width - dynWidth - 4)
      const candidateXs = Array.from(
        new Set([
          Math.min(maxX, Math.max(minX, baseEventX - 4)),
          Math.min(maxX, Math.max(minX, m.contentStartX + 2)),
          Math.min(maxX, Math.max(minX, baseEventX - dynWidth - 8)),
          Math.min(maxX, Math.max(minX, baseEventX + SCORE_NOTEHEAD_WIDTH + 8)),
        ]),
      )

      const idealY = sys.trebleTopY + SCORE_STAFF_HEIGHT + SCORE_TREBLE_BASS_GAP * 0.56
      const minStaffBound = sys.trebleTopY + SCORE_STAFF_HEIGHT + dynHeight + 4
      const maxStaffBound = sys.bassTopY - 6

      const getVerticalBounds = (x: number) => {
        const left = x - 6
        const right = x + dynWidth + 6
        let maxTrebleBottomY = sys.trebleTopY + SCORE_STAFF_HEIGHT
        for (const lev of m.treble.events) {
          if (lev.event.kind !== 'chord') continue
          const evLeft = lev.x - (lev.event.notes.some((n) => n.accidental) ? 12 : 2)
          const evRight = lev.x + SCORE_NOTEHEAD_WIDTH + 4
          if (evRight < left || evLeft > right) continue
          for (const n of lev.event.notes) {
            maxTrebleBottomY = Math.max(
              maxTrebleBottomY,
              sys.trebleTopY + n.staffRow * SCORE_HALF_SPACE + SCORE_HALF_SPACE,
            )
          }
          if (lev.stemDir === 1 && lev.event.durationType !== 'whole') {
            maxTrebleBottomY = Math.max(maxTrebleBottomY, lev.stemTipY)
          }
        }

        let minBassTopY = sys.bassTopY
        for (const lev of m.bass.events) {
          if (lev.event.kind !== 'chord') continue
          const evLeft = lev.x - (lev.event.notes.some((n) => n.accidental) ? 12 : 2)
          const evRight = lev.x + SCORE_NOTEHEAD_WIDTH + 4
          if (evRight < left || evLeft > right) continue
          for (const n of lev.event.notes) {
            minBassTopY = Math.min(
              minBassTopY,
              sys.bassTopY + n.staffRow * SCORE_HALF_SPACE - SCORE_HALF_SPACE,
            )
          }
          if (lev.stemDir === -1 && lev.event.durationType !== 'whole') {
            minBassTopY = Math.min(minBassTopY, lev.stemTipY)
          }
        }

        return {
          minBaselineY: Math.max(minStaffBound, maxTrebleBottomY + dynHeight + 2),
          maxBaselineY: Math.min(maxStaffBound, minBassTopY - 6),
        }
      }

      let bestX = candidateXs[0]
      let bestBounds = getVerticalBounds(bestX)
      let bestClearance = bestBounds.maxBaselineY - bestBounds.minBaselineY
      for (let i = 1; i < candidateXs.length; i++) {
        const cx = candidateXs[i]
        const bounds = getVerticalBounds(cx)
        const clearance = bounds.maxBaselineY - bounds.minBaselineY
        if (clearance > bestClearance + 2) {
          bestX = cx
          bestBounds = bounds
          bestClearance = clearance
        }
      }

      const dynY =
        bestBounds.minBaselineY <= bestBounds.maxBaselineY
          ? Math.min(bestBounds.maxBaselineY, Math.max(bestBounds.minBaselineY, idealY))
          : Math.min(
              maxStaffBound,
              Math.max(minStaffBound, (bestBounds.minBaselineY + bestBounds.maxBaselineY) / 2),
            )

      ctx.save()
      ctx.font = `${dynFontSize}px ${MUSIC_FONT}`
      ctx.lineJoin = 'round'
      ctx.lineWidth = 4
      ctx.strokeStyle = activePalette.pageBg
      ctx.strokeText(dynGlyph, bestX, dynY)
      ctx.fillStyle = activePalette.ink
      ctx.fillText(dynGlyph, bestX, dynY)
      ctx.restore()
    }

    // Courtesy clef warning before the barline when the next measure changes clef
    const barX = m.x + m.width
    const nextMeasureData = layout.model.measures[m.data.index + 1]
    if (nextMeasureData) {
      if (nextMeasureData.treble.clefChanged) {
        drawStaffClef(barX - 21, sys.trebleTopY, nextMeasureData.treble.clef, 0.78)
      }
      if (nextMeasureData.bass.clefChanged) {
        drawStaffClef(barX - 21, sys.bassTopY, nextMeasureData.bass.clef, 0.78)
      }
    }

    // Measure right barline (final double barline on last measure of the song)
    const isFinalMeasure = m.data.index === totalMeasures - 1
    if (isFinalMeasure) {
      drawLine(ctx, barX - 5, sys.trebleTopY, barX - 5, sys.bottomY, 1.1, activePalette.ink)
      drawLine(ctx, barX - 1.5, sys.trebleTopY, barX - 1.5, sys.bottomY, 3.2, activePalette.ink)
    } else {
      drawLine(ctx, barX, sys.trebleTopY, barX, sys.bottomY, 0.95, activePalette.staffLine)
    }
  }
}

export function renderScoreVis(state: GivenState) {
  const { ctx, windowWidth, height } = state
  const scoreOptions: ScoreOptions = state.scoreOptions ?? DEFAULT_SCORE_OPTIONS
  activePalette = scoreOptions.darkScore ? DARK_SCORE_PALETTE : LIGHT_SCORE_PALETTE

  // Fill score page background
  ctx.save()
  ctx.fillStyle = activePalette.pageBg
  ctx.fillRect(0, 0, windowWidth, height)

  const layout = getOrBuildLayout(state)
  if (!layout || layout.systems.length === 0) {
    ctx.restore()
    return
  }

  const activeMeasure = findActiveMeasure(layout, state.time)
  const maxScroll = Math.max(0, layout.totalHeight - height)

  // Re-engage auto-follow when playback time advances noticeably
  if (Math.abs(state.time - lastAutoFollowTime) > 0.02) {
    manualScrollOverride = false
    lastAutoFollowTime = state.time
  }

  if (activeMeasure && !manualScrollOverride) {
    const activeSys = layout.systems[activeMeasure.systemIndex]
    const desiredScrollY = Math.max(
      0,
      Math.min(maxScroll, activeSys.topY - Math.max(48, height * 0.22)),
    )
    const diff = desiredScrollY - scoreScrollY
    if (Math.abs(diff) > 0.5) {
      // Smooth exponential ease toward active system
      scoreScrollY += diff * (Math.abs(diff) > height ? 0.35 : 0.14)
    } else {
      scoreScrollY = desiredScrollY
    }
  }
  scoreScrollY = Math.max(0, Math.min(maxScroll, scoreScrollY))

  // Translate viewport by -scoreScrollY and render only visible systems
  ctx.translate(0, -scoreScrollY)

  const viewTop = scoreScrollY - 120
  const viewBottom = scoreScrollY + height + 120

  for (const sys of layout.systems) {
    if (sys.bottomY < viewTop) continue
    if (sys.topY > viewBottom) break
    drawSystem(ctx, sys, layout, state, scoreOptions, activeMeasure)
  }

  ctx.restore()
}
