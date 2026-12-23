import { getKeyDetails, KEY_SIGNATURE } from '@/features/theory'
import type { Bpm, Song, SongMeasure, SongNote, Tracks } from '@/types'

export type StaffMode = 'grand' | 'treble' | 'bass'

export type ScanOptions = {
  title?: string
  bpm?: number
  keySignature?: KEY_SIGNATURE
  timeSignature?: { numerator: number; denominator: number }
  staffMode?: StaffMode
}

export type DetectedStaff = {
  topY: number
  bottomY: number
  lineYs: number[]
  lineSpacing: number
  leftX: number
  rightX: number
  clef: 'treble' | 'bass'
  systemIndex: number
  track: 0 | 1
}

export type DetectedNote = {
  x: number
  y: number
  width: number
  height: number
  staffIndex: number
  staffRow: number
  midiNote: number
  filled: boolean
  hasStem: boolean
  durationBeats: number
  track: 0 | 1
  systemIndex: number
}

export type ScanResult = {
  song: Song
  staves: DetectedStaff[]
  notes: DetectedNote[]
  imageWidth: number
  imageHeight: number
}

export type ScanImageData = {
  data: Uint8ClampedArray
  width: number
  height: number
}

// Diatonic index from C0: C=0, D=1, E=2, F=3, G=4, A=5, B=6
const DIATONIC_SEMITONES = [0, 2, 4, 5, 7, 9, 11]
const DIATONIC_STEPS: Array<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'> = [
  'C',
  'D',
  'E',
  'F',
  'G',
  'A',
  'B',
]
const TREBLE_TOP_ROW = 5 * 7 + 3 // F5
const BASS_TOP_ROW = 3 * 7 + 5 // A3

export function staffRowToMidi(
  staffRow: number,
  clef: 'treble' | 'bass',
  keySignature: KEY_SIGNATURE,
): number {
  const topDiatonic = clef === 'treble' ? TREBLE_TOP_ROW : BASS_TOP_ROW
  const diatonic = topDiatonic - staffRow
  const octave = Math.floor(diatonic / 7)
  const stepIdx = ((diatonic % 7) + 7) % 7
  const step = DIATONIC_STEPS[stepIdx]

  const details = getKeyDetails(keySignature)
  let alter = 0
  if (details.notes.includes(step)) {
    alter = details.type === 'flat' ? -1 : 1
  }

  return Math.max(21, Math.min(108, (octave + 1) * 12 + DIATONIC_SEMITONES[stepIdx] + alter))
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

/**
 * Convert RGBA ImageData to a binary ink mask (1 = ink, 0 = background)
 * using a fast integral-image adaptive threshold.
 */
function binarizeImage(image: ScanImageData): Uint8Array {
  const { data, width, height } = image
  const count = width * height
  const gray = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const p = i * 4
    gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2])
  }

  const stride = width + 1
  const integral = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    const rowOff = (y + 1) * stride
    const prevOff = y * stride
    const gOff = y * width
    for (let x = 0; x < width; x++) {
      rowSum += gray[gOff + x]
      integral[rowOff + x + 1] = integral[prevOff + x + 1] + rowSum
    }
  }

  const radius = Math.max(10, Math.min(28, Math.round(Math.min(width, height) / 40)))
  const mask = new Uint8Array(count)

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(height - 1, y + radius)
    const rowOff = y * width
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width - 1, x + radius)
      const area = (x1 - x0 + 1) * (y1 - y0 + 1)
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0]
      const localMean = sum / area
      const lum = gray[rowOff + x]
      if (lum < 105 || (lum < 215 && lum < localMean - 22)) {
        mask[rowOff + x] = 1
      }
    }
  }
  return mask
}

/**
 * Locate 5-line musical staves via horizontal ink projection.
 */
function detectStaves(
  mask: Uint8Array,
  width: number,
  height: number,
  staffMode: StaffMode,
): DetectedStaff[] {
  const rowCounts = new Int32Array(height)
  for (let y = 0; y < height; y++) {
    let sum = 0
    const off = y * width
    for (let x = 0; x < width; x++) {
      sum += mask[off + x]
    }
    rowCounts[y] = sum
  }

  const lineThreshold = Math.max(20, Math.floor(width * 0.25))
  const lineCenters: number[] = []
  let y = 0
  while (y < height) {
    if (rowCounts[y] >= lineThreshold) {
      const start = y
      while (y + 1 < height && rowCounts[y + 1] >= lineThreshold) {
        y++
      }
      if (y - start + 1 <= Math.max(5, Math.round(height * 0.015))) {
        lineCenters.push((start + y) / 2)
      }
    }
    y++
  }

  if (lineCenters.length < 5) return []

  const rawStaves: Array<{ lineYs: number[]; lineSpacing: number; topY: number; bottomY: number }> =
    []
  let idx = 0
  while (idx + 4 < lineCenters.length) {
    const slice = lineCenters.slice(idx, idx + 5)
    const gaps = [
      slice[1] - slice[0],
      slice[2] - slice[1],
      slice[3] - slice[2],
      slice[4] - slice[3],
    ]
    const medGap = median(gaps)
    const isEven =
      medGap >= 3 &&
      medGap <= Math.max(48, height * 0.08) &&
      gaps.every((g) => Math.abs(g - medGap) <= Math.max(2.2, medGap * 0.3))

    if (isEven) {
      rawStaves.push({
        lineYs: slice,
        lineSpacing: medGap,
        topY: slice[0],
        bottomY: slice[4],
      })
      idx += 5
    } else {
      idx++
    }
  }

  const withBounds = rawStaves.map((st) => {
    let leftX = width
    let rightX = 0
    for (let x = 0; x < width; x++) {
      let hits = 0
      for (const ly of st.lineYs) {
        const yInt = Math.round(ly)
        if (
          (yInt > 0 && mask[(yInt - 1) * width + x]) ||
          mask[yInt * width + x] ||
          (yInt + 1 < height && mask[(yInt + 1) * width + x])
        ) {
          hits++
        }
      }
      if (hits >= 3) {
        if (x < leftX) leftX = x
        if (x > rightX) rightX = x
      }
    }
    if (leftX >= rightX) {
      leftX = 0
      rightX = width - 1
    }
    return { ...st, leftX, rightX }
  })

  const staves: DetectedStaff[] = []
  let systemIndex = 0
  if (staffMode === 'grand') {
    for (let i = 0; i < withBounds.length; i++) {
      const curr = withBounds[i]
      const next = withBounds[i + 1]
      const gap = next ? next.topY - curr.bottomY : Infinity
      const canPair = next && gap <= curr.lineSpacing * 16 && gap >= curr.lineSpacing * 1.2
      if (canPair) {
        staves.push({ ...curr, clef: 'treble', systemIndex, track: 0 })
        staves.push({ ...next, clef: 'bass', systemIndex, track: 1 })
        i++
      } else {
        staves.push({ ...curr, clef: 'treble', systemIndex, track: 0 })
      }
      systemIndex++
    }
  } else {
    const clef = staffMode === 'bass' ? 'bass' : 'treble'
    const track: 0 | 1 = staffMode === 'bass' ? 1 : 0
    for (const st of withBounds) {
      staves.push({ ...st, clef, systemIndex, track })
      systemIndex++
    }
  }

  return staves
}

/**
 * Remove horizontal staff lines and tall thin vertical stems/barlines
 * while bridging tiny vertical gaps left in hollow noteheads.
 */
function isolateNoteheads(
  mask: Uint8Array,
  width: number,
  height: number,
  staves: DetectedStaff[],
): Uint8Array {
  const cleaned = new Uint8Array(mask)

  // 1. Remove thin horizontal staff line runs
  for (const st of staves) {
    const maxLineThickness = Math.max(2, Math.round(st.lineSpacing * 0.3))
    for (const ly of st.lineYs) {
      const yCenter = Math.round(ly)
      for (let x = st.leftX; x <= st.rightX; x++) {
        let top = yCenter
        let bot = yCenter
        if (cleaned[yCenter * width + x] === 0) {
          if (yCenter > 0 && cleaned[(yCenter - 1) * width + x]) top = bot = yCenter - 1
          else if (yCenter + 1 < height && cleaned[(yCenter + 1) * width + x])
            top = bot = yCenter + 1
          else continue
        }
        while (top > 0 && cleaned[(top - 1) * width + x] === 1) top--
        while (bot + 1 < height && cleaned[(bot + 1) * width + x] === 1) bot++
        if (bot - top + 1 <= maxLineThickness) {
          for (let yy = top; yy <= bot; yy++) {
            cleaned[yy * width + x] = 0
          }
        }
      }
    }
  }

  // 2. Vertically bridge tiny 1-2px gaps along removed staff lines so hollow half/whole
  //    notes sitting directly on a staff line stay connected without filling their center.
  const bridgeUpdates: Array<{ x: number; y: number }> = []
  for (const st of staves) {
    const maxLineGap = Math.max(2, Math.min(3, Math.round(st.lineSpacing * 0.22)))
    for (const ly of st.lineYs) {
      const yCenter = Math.round(ly)
      const yStart = Math.max(1, yCenter - maxLineGap)
      const yEnd = Math.min(height - 2, yCenter + maxLineGap)
      for (let x = st.leftX; x <= st.rightX; x++) {
        let topInk = -1
        for (let yy = yCenter; yy >= yStart; yy--) {
          if (cleaned[yy * width + x] === 1) {
            topInk = yy
            break
          }
        }
        let botInk = -1
        for (let yy = yCenter; yy <= yEnd; yy++) {
          if (cleaned[yy * width + x] === 1) {
            botInk = yy
            break
          }
        }
        if (
          topInk !== -1 &&
          botInk !== -1 &&
          botInk - topInk > 1 &&
          botInk - topInk <= maxLineGap + 1
        ) {
          for (let yy = topInk + 1; yy < botInk; yy++) {
            bridgeUpdates.push({ x, y: yy })
          }
        }
      }
    }
  }
  for (const pt of bridgeUpdates) {
    cleaned[pt.y * width + pt.x] = 1
  }

  // 3. Remove tall thin vertical runs (stems & barlines)
  const avgSpacing = median(staves.map((s) => s.lineSpacing)) || 10
  const maxStemThickness = Math.max(2, Math.round(avgSpacing * 0.3))
  const minStemHeight = Math.max(10, Math.round(avgSpacing * 1.85))
  const toErase = new Uint8Array(width * height)

  for (let x = 0; x < width; x++) {
    let yy = 0
    while (yy < height) {
      if (cleaned[yy * width + x] === 1) {
        const start = yy
        while (yy + 1 < height && cleaned[(yy + 1) * width + x] === 1) yy++
        const runH = yy - start + 1
        if (runH >= minStemHeight) {
          let thinRows = 0
          for (let ry = start; ry <= yy; ry++) {
            let l = x
            let r = x
            while (l > 0 && cleaned[ry * width + (l - 1)] === 1) l--
            while (r + 1 < width && cleaned[ry * width + (r + 1)] === 1) r++
            if (r - l + 1 <= maxStemThickness) thinRows++
          }
          if (thinRows >= runH * 0.65) {
            for (let ry = start; ry <= yy; ry++) {
              let l = x
              let r = x
              while (l > 0 && cleaned[ry * width + (l - 1)] === 1) l--
              while (r + 1 < width && cleaned[ry * width + (r + 1)] === 1) r++
              if (r - l + 1 <= maxStemThickness) {
                for (let xx = l; xx <= r; xx++) {
                  toErase[ry * width + xx] = 1
                }
              }
            }
          }
        }
      }
      yy++
    }
  }

  for (let i = 0; i < cleaned.length; i++) {
    if (toErase[i]) cleaned[i] = 0
  }

  return cleaned
}

/**
 * Check whether a notehead bounding box has a continuous vertical stem attached
 * directly to its left or right edge in the original (uncleaned) ink mask.
 * Starting at the notehead edge prevents floating accents (like '>') from
 * borrowing a real notehead's stem further below them.
 */
function detectStem(
  rawMask: Uint8Array,
  width: number,
  height: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  spacing: number,
): boolean {
  const probeLen = Math.max(10, Math.round(spacing * 2.0))
  const edgePad = Math.max(2, Math.round(spacing * 0.25))
  const bw = maxX - minX + 1
  const ledgerInward = bw > spacing * 1.45 ? Math.round((bw - spacing * 1.2) / 2) : 0
  const xRanges: Array<[number, number]> = [
    [Math.max(0, minX - edgePad), Math.min(width - 1, minX + edgePad + ledgerInward)],
    [Math.max(0, maxX - edgePad - ledgerInward), Math.min(width - 1, maxX + edgePad)],
  ]
  const yStartMid = Math.round((minY + maxY) / 2)

  // Stem going UP from the right/left side of the notehead
  for (const [x0, x1] of xRanges) {
    for (let x = x0; x <= x1; x++) {
      let run = 0
      let maxRun = 0
      let gaps = 0
      const limit = Math.max(0, minY - probeLen)
      for (let y = yStartMid; y >= limit; y--) {
        const hit =
          rawMask[y * width + x] === 1 ||
          (x > 0 && rawMask[y * width + x - 1] === 1) ||
          (x + 1 < width && rawMask[y * width + x + 1] === 1)
        if (hit) {
          run++
          gaps = 0
          if (run > maxRun) maxRun = run
        } else {
          gaps++
          if (y < minY && gaps >= 2) break
        }
      }
      if (maxRun >= Math.max(10, spacing * 1.45)) return true
    }
  }

  // Stem going DOWN from the left/right side of the notehead
  for (const [x0, x1] of xRanges) {
    for (let x = x0; x <= x1; x++) {
      let run = 0
      let maxRun = 0
      let gaps = 0
      const limit = Math.min(height - 1, maxY + probeLen)
      for (let y = yStartMid; y <= limit; y++) {
        const hit =
          rawMask[y * width + x] === 1 ||
          (x > 0 && rawMask[y * width + x - 1] === 1) ||
          (x + 1 < width && rawMask[y * width + x + 1] === 1)
        if (hit) {
          run++
          gaps = 0
          if (run > maxRun) maxRun = run
        } else {
          gaps++
          if (y > maxY && gaps >= 2) break
        }
      }
      if (maxRun >= Math.max(10, spacing * 1.45)) return true
    }
  }

  return false
}

/**
 * Check whether a notehead outside the 5 staff lines sits on a continuous
 * horizontal ledger line that touches both left and right edges.
 */
function hasLedgerLine(
  rawMask: Uint8Array,
  width: number,
  height: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  spacing: number,
): boolean {
  const extend = Math.max(3, Math.round(spacing * 0.28))
  const lx0 = Math.max(0, minX - extend)
  const rx1 = Math.min(width - 1, maxX + extend)
  if (minX - lx0 < 2 || rx1 - maxX < 2) return false

  for (let y = Math.max(0, minY); y <= Math.min(height - 1, maxY); y++) {
    let leftCont = true
    for (let x = lx0; x < minX; x++) {
      const hit =
        rawMask[y * width + x] === 1 ||
        (y > 0 && rawMask[(y - 1) * width + x] === 1) ||
        (y + 1 < height && rawMask[(y + 1) * width + x] === 1)
      if (!hit) {
        leftCont = false
        break
      }
    }
    if (!leftCont) continue

    let rightCont = true
    for (let x = maxX + 1; x <= rx1; x++) {
      const hit =
        rawMask[y * width + x] === 1 ||
        (y > 0 && rawMask[(y - 1) * width + x] === 1) ||
        (y + 1 < height && rawMask[(y + 1) * width + x] === 1)
      if (!hit) {
        rightCont = false
        break
      }
    }
    if (rightCont) return true
  }
  return false
}

/**
 * Reject sharp wedge/accent marks (^, >, v) whose ink is heavily skewed to one side.
 */
function isSymmetricOval(
  noteMask: Uint8Array,
  width: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  let top = 0
  let bot = 0
  let left = 0
  let right = 0
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!noteMask[y * width + x]) continue
      if (y <= midY) top++
      else bot++
      if (x <= midX) left++
      else right++
    }
  }
  if (top === 0 || bot === 0 || left === 0 || right === 0) return false
  const vRatio = Math.min(top, bot) / Math.max(top, bot)
  const hRatio = Math.min(left, right) / Math.max(left, right)
  return vRatio >= 0.42 && hRatio >= 0.42
}

/**
 * Verify a hollow notehead is actually a closed ring (two opposite walls with
 * background between them both horizontally AND vertically).
 * Rejects diagonal slur/legato arcs (only 1 crossing) and '>' accents (open left side).
 */
function isClosedHollowOval(
  noteMask: Uint8Array,
  width: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  const midX = Math.round((minX + maxX) / 2)
  const midY = Math.round((minY + maxY) / 2)

  const countTransitions = (horizontal: boolean, fixed: number, start: number, end: number) => {
    let hasFirst = false
    let hasGap = false
    let hasSecond = false
    for (let i = start; i <= end; i++) {
      const ink = horizontal ? noteMask[fixed * width + i] === 1 : noteMask[i * width + fixed] === 1
      if (!hasFirst) {
        if (ink) hasFirst = true
      } else if (!hasGap) {
        if (!ink) hasGap = true
      } else if (ink) {
        hasSecond = true
        break
      }
    }
    return hasFirst && hasGap && hasSecond
  }

  // Check across a small band around midY (horizontal) and midX (vertical)
  let hOk = false
  for (
    let y = Math.max(minY, midY - Math.floor(bh * 0.12));
    y <= Math.min(maxY, midY + Math.floor(bh * 0.12));
    y++
  ) {
    if (countTransitions(true, y, minX, maxX)) {
      hOk = true
      break
    }
  }
  if (!hOk) return false

  let vOk = false
  for (
    let x = Math.max(minX, midX - Math.floor(bw * 0.12));
    x <= Math.min(maxX, midX + Math.floor(bw * 0.12));
    x++
  ) {
    if (countTransitions(false, x, minY, maxY)) {
      vOk = true
      break
    }
  }
  return vOk
}

/**
 * Measure ink coverage in the 4 outer rim strips of a candidate hollow notehead.
 */
function hasOvalRim(
  noteMask: Uint8Array,
  width: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  const xBand = Math.max(1, Math.round(bw * 0.25))
  const yBand = Math.max(1, Math.round(bh * 0.25))

  let leftHits = 0
  let rightHits = 0
  let topHits = 0
  let botHits = 0
  let vTotal = 0
  let hTotal = 0

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x < minX + xBand; x++) {
      vTotal++
      if (noteMask[y * width + x]) leftHits++
    }
    for (let x = maxX - xBand + 1; x <= maxX; x++) {
      if (noteMask[y * width + x]) rightHits++
    }
  }
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y < minY + yBand; y++) {
      hTotal++
      if (noteMask[y * width + x]) topHits++
    }
    for (let y = maxY - yBand + 1; y <= maxY; y++) {
      if (noteMask[y * width + x]) botHits++
    }
  }

  if (vTotal === 0 || hTotal === 0) return false
  return (
    leftHits / vTotal >= 0.22 &&
    rightHits / vTotal >= 0.22 &&
    topHits / hTotal >= 0.18 &&
    botHits / hTotal >= 0.18
  )
}

/**
 * Build a playable Song from detected staves and noteheads.
 * Also exported so manual edits in the preview modal reuse the exact same timing.
 */
export function buildSongFromDetectedNotes(
  staves: DetectedStaff[],
  detectedNotes: DetectedNote[],
  options: ScanOptions = {},
): Song {
  const bpm = Math.max(30, Math.min(240, options.bpm ?? 100))
  const keySignature: KEY_SIGNATURE = options.keySignature ?? 'C'
  const timeSignature = options.timeSignature ?? { numerator: 4, denominator: 4 }
  const staffMode: StaffMode = options.staffMode ?? 'grand'

  const sortedNotes = [...detectedNotes].sort(
    (a, b) => a.systemIndex - b.systemIndex || a.x - b.x || a.track - b.track,
  )

  const secPerBeat = 60 / bpm
  const beatsPerMeasure = (timeSignature.numerator * 4) / timeSignature.denominator
  const ppq = 480
  const songNotes: SongNote[] = []
  let cursorBeats = 0

  const systemIds = Array.from(new Set(staves.map((s) => s.systemIndex))).sort((a, b) => a - b)
  for (const sysId of systemIds) {
    const sysStaves = staves.filter((s) => s.systemIndex === sysId)
    const sysSpacing = median(sysStaves.map((s) => s.lineSpacing)) || 10
    const sysNotes = sortedNotes.filter((n) => n.systemIndex === sysId)
    if (sysNotes.length === 0) continue

    const columns: DetectedNote[][] = []
    const xTol = Math.max(4, sysSpacing * 0.95)
    for (const n of sysNotes) {
      const lastCol = columns[columns.length - 1]
      if (lastCol && Math.abs(n.x - lastCol[0].x) <= xTol) {
        lastCol.push(n)
      } else {
        columns.push([n])
      }
    }

    for (const col of columns) {
      // Advance by the shortest note in this beat column so mixed rhythms
      // (e.g. RH quarters over a LH half note) stay aligned.
      const colBeats = Math.min(...col.map((n) => n.durationBeats))
      for (const n of col) {
        const startSec = cursorBeats * secPerBeat
        const durSec = n.durationBeats * secPerBeat
        songNotes.push({
          type: 'note',
          midiNote: n.midiNote,
          track: n.track,
          time: startSec,
          duration: durSec,
          velocity: 84,
          measure: Math.floor(cursorBeats / beatsPerMeasure) + 1,
        })
      }
      cursorBeats += colBeats
    }
  }

  songNotes.sort((a, b) => a.time - b.time || a.midiNote - b.midiNote)

  const totalBeats = Math.max(
    beatsPerMeasure,
    Math.ceil(cursorBeats / beatsPerMeasure) * beatsPerMeasure,
  )
  const measureCount = Math.max(1, Math.round(totalBeats / beatsPerMeasure))
  const measureDurSec = beatsPerMeasure * secPerBeat
  const measures: SongMeasure[] = Array.from({ length: measureCount }, (_, i) => ({
    type: 'measure',
    number: i + 1,
    time: i * measureDurSec,
    duration: measureDurSec,
  }))

  const tracks: Tracks = {}
  if (staffMode !== 'bass') {
    tracks[0] = { name: 'Right Hand', instrument: 'acoustic_grand_piano', program: 0 }
  }
  if (staffMode !== 'treble') {
    tracks[1] = { name: 'Left Hand', instrument: 'acoustic_grand_piano', program: 0 }
  }

  const bpms: Bpm[] = [{ time: 0, bpm }]
  const duration =
    songNotes.length > 0
      ? Math.max(...songNotes.map((n) => n.time + n.duration))
      : measureCount * measureDurSec

  return {
    tracks,
    duration,
    measures,
    notes: songNotes,
    sustainEvents: [],
    bpms,
    timeSignature,
    timeSignatures: [{ time: 0, ...timeSignature }],
    keySignature,
    items: [...measures, ...songNotes].sort((a, b) => a.time - b.time),
    ppq,
    secondsToTicks: (seconds) => (seconds / secPerBeat) * ppq,
    ticksToSeconds: (ticks) => (ticks / ppq) * secPerBeat,
  }
}

/**
 * Stitch multiple scanned pages into one continuous playable Song in order.
 */
export function buildMultiPageSong(
  pages: Array<{ staves: DetectedStaff[]; notes: DetectedNote[] }>,
  options: ScanOptions = {},
): Song {
  const combinedStaves: DetectedStaff[] = []
  const combinedNotes: DetectedNote[] = []
  let sysOffset = 0
  let staffOffset = 0

  for (const page of pages) {
    const maxSys =
      page.staves.length > 0 ? Math.max(...page.staves.map((s) => s.systemIndex)) + 1 : 0
    for (const st of page.staves) {
      combinedStaves.push({
        ...st,
        systemIndex: st.systemIndex + sysOffset,
      })
    }
    for (const n of page.notes) {
      combinedNotes.push({
        ...n,
        staffIndex: n.staffIndex + staffOffset,
        systemIndex: n.systemIndex + sysOffset,
      })
    }
    sysOffset += maxSys
    staffOffset += page.staves.length
  }

  return buildSongFromDetectedNotes(combinedStaves, combinedNotes, options)
}

/**
 * Scan ImageData for staves and noteheads and assemble a playable Song.
 */
export function scanSheetImageData(image: ScanImageData, options: ScanOptions = {}): ScanResult {
  const { width, height } = image
  const keySignature: KEY_SIGNATURE = options.keySignature ?? 'C'
  const staffMode: StaffMode = options.staffMode ?? 'grand'

  const rawMask = binarizeImage(image)
  const staves = detectStaves(rawMask, width, height, staffMode)
  const noteMask = staves.length > 0 ? isolateNoteheads(rawMask, width, height, staves) : rawMask

  const visited = new Uint8Array(width * height)
  const detectedNotes: DetectedNote[] = []
  const queueX: number[] = []
  const queueY: number[] = []

  for (let sIdx = 0; sIdx < staves.length; sIdx++) {
    const st = staves[sIdx]
    const s = st.lineSpacing
    const yMin = Math.max(0, Math.round(st.topY - s * 2.8))
    const yMax = Math.min(height - 1, Math.round(st.bottomY + s * 2.8))
    const span = st.rightX - st.leftX
    const marginSkip = span > s * 22 ? Math.min(span * 0.22, s * 4.8) : s * 1.5
    const xMin = Math.max(0, Math.round(st.leftX + marginSkip))
    const xMax = Math.min(width - 1, st.rightX)

    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const startIdx = y * width + x
        if (noteMask[startIdx] === 0 || visited[startIdx] === 1) continue

        queueX.length = 0
        queueY.length = 0
        queueX.push(x)
        queueY.push(y)
        visited[startIdx] = 1

        let head = 0
        let minX = x
        let maxX = x
        let minY = y
        let maxY = y
        let sumX = 0
        let sumY = 0
        let pixels = 0

        while (head < queueX.length) {
          const cx = queueX[head]
          const cy = queueY[head]
          head++
          pixels++
          sumX += cx
          sumY += cy
          if (cx < minX) minX = cx
          if (cx > maxX) maxX = cx
          if (cy < minY) minY = cy
          if (cy > maxY) maxY = cy

          if (cx > xMin && noteMask[cy * width + cx - 1] && !visited[cy * width + cx - 1]) {
            visited[cy * width + cx - 1] = 1
            queueX.push(cx - 1)
            queueY.push(cy)
          }
          if (cx < xMax && noteMask[cy * width + cx + 1] && !visited[cy * width + cx + 1]) {
            visited[cy * width + cx + 1] = 1
            queueX.push(cx + 1)
            queueY.push(cy)
          }
          if (cy > yMin && noteMask[(cy - 1) * width + cx] && !visited[(cy - 1) * width + cx]) {
            visited[(cy - 1) * width + cx] = 1
            queueX.push(cx)
            queueY.push(cy - 1)
          }
          if (cy < yMax && noteMask[(cy + 1) * width + cx] && !visited[(cy + 1) * width + cx]) {
            visited[(cy + 1) * width + cx] = 1
            queueX.push(cx)
            queueY.push(cy + 1)
          }
        }

        const bw = maxX - minX + 1
        const bh = maxY - minY + 1
        if (bh < s * 0.55 || bh > s * 1.55) continue
        if (bw < s * 0.65 || bw > s * 2.35) continue
        if (bw * bh < s * s * 0.45) continue

        const aspect = bw / bh
        if (aspect < 0.8 || aspect > 2.35) continue

        const fillRatio = pixels / (bw * bh)
        if (fillRatio < 0.26) continue

        const cx0 = Math.round(minX + bw * 0.3)
        const cx1 = Math.round(minX + bw * 0.7)
        const cy0 = Math.round(minY + bh * 0.3)
        const cy1 = Math.round(minY + bh * 0.7)
        let centerInk = 0
        let centerTotal = 0
        for (let yy = cy0; yy <= cy1; yy++) {
          for (let xx = cx0; xx <= cx1; xx++) {
            centerTotal++
            if (noteMask[yy * width + xx]) centerInk++
          }
        }
        const centerFill = centerTotal > 0 ? centerInk / centerTotal : fillRatio
        const filled = centerTotal > 0 ? centerFill >= 0.42 : fillRatio >= 0.62

        if (!isSymmetricOval(noteMask, width, minX, maxX, minY, maxY)) {
          continue
        }

        if (!filled) {
          if (!hasOvalRim(noteMask, width, minX, maxX, minY, maxY)) continue
          if (!isClosedHollowOval(noteMask, width, minX, maxX, minY, maxY)) continue
        }

        const hasStem = detectStem(rawMask, width, height, minX, maxX, minY, maxY, s)
        const centerX = sumX / pixels
        const centerY = sumY / pixels
        if (centerY < st.topY - s * 2.5 || centerY > st.bottomY + s * 2.5) continue

        // Filled noteheads MUST have a real attached stem (kills sliced slur arcs,
        // text letters, dynamics, and accents like '>' / '^').
        if (filled && !hasStem) continue

        // Outside the 5 staff lines, require either a vertical stem or a continuous ledger line.
        const outsideStaff = centerY < st.topY - s * 0.55 || centerY > st.bottomY + s * 0.55
        if (outsideStaff) {
          const onLedger = hasLedgerLine(rawMask, width, height, minX, maxX, minY, maxY, s)
          if (!hasStem && !onLedger) continue
        }

        // Hollow blobs without a stem (whole notes) must be well-proportioned ovals
        if (!filled && !hasStem && (bw < s * 0.9 || aspect < 0.95 || aspect > 1.9)) {
          continue
        }

        const staffRow = Math.round(((centerY - st.topY) / s) * 2)
        const midiNote = staffRowToMidi(staffRow, st.clef, keySignature)
        const durationBeats = filled ? 1 : hasStem ? 2 : 4

        detectedNotes.push({
          x: centerX,
          y: centerY,
          width: bw,
          height: bh,
          staffIndex: sIdx,
          staffRow,
          midiNote,
          filled,
          hasStem,
          durationBeats,
          track: st.track,
          systemIndex: st.systemIndex,
        })
      }
    }
  }

  detectedNotes.sort((a, b) => a.systemIndex - b.systemIndex || a.x - b.x || a.track - b.track)

  const song = buildSongFromDetectedNotes(staves, detectedNotes, options)

  return {
    song,
    staves,
    notes: detectedNotes,
    imageWidth: width,
    imageHeight: height,
  }
}
