import { describe, expect, test } from 'bun:test'
import { buildMultiPageSong, scanSheetImageData, type ScanImageData } from './scan-sheet'

function createBlankImage(width: number, height: number): ScanImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  data.fill(255)
  return { data, width, height }
}

function setPixel(img: ScanImageData, x: number, y: number, val = 0) {
  const xi = Math.round(x)
  const yi = Math.round(y)
  if (xi < 0 || xi >= img.width || yi < 0 || yi >= img.height) return
  const idx = (yi * img.width + xi) * 4
  img.data[idx] = val
  img.data[idx + 1] = val
  img.data[idx + 2] = val
  img.data[idx + 3] = 255
}

function drawStaff(
  img: ScanImageData,
  leftX: number,
  rightX: number,
  topY: number,
  spacing: number,
) {
  for (let i = 0; i < 5; i++) {
    const y = topY + i * spacing
    for (let x = leftX; x <= rightX; x++) {
      setPixel(img, x, y, 0)
    }
  }
}

function drawOvalNote(
  img: ScanImageData,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  filled: boolean,
  stem: 'none' | 'up' | 'down' = 'none',
) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const dx = (x - cx) / rx
      const dy = (y - cy) / ry
      const d = dx * dx + dy * dy
      if (filled ? d <= 1 : d <= 1 && d >= 0.35) {
        setPixel(img, x, y, 0)
      }
    }
  }

  if (stem === 'up') {
    const sx = Math.round(cx + rx)
    for (let y = Math.round(cy - 34); y <= Math.round(cy); y++) {
      setPixel(img, sx, y, 0)
      setPixel(img, sx - 1, y, 0)
    }
  } else if (stem === 'down') {
    const sx = Math.round(cx - rx)
    for (let y = Math.round(cy); y <= Math.round(cy + 34); y++) {
      setPixel(img, sx, y, 0)
      setPixel(img, sx + 1, y, 0)
    }
  }
}

describe('scanSheetImageData', () => {
  test('detects treble staff, quarter/half/whole durations, and keeps hollow line notes intact', () => {
    const img = createBlankImage(460, 180)
    const topY = 60
    const spacing = 12
    drawStaff(img, 20, 440, topY, spacing)

    // Bottom line = E4 (64), filled quarter with stem up
    drawOvalNote(img, 110, topY + 4 * spacing, 7, 5, true, 'up')
    // 2nd line = G4 (67), hollow half with stem up (sits directly on staff line)
    drawOvalNote(img, 200, topY + 3 * spacing, 8, 5.5, false, 'up')
    // 3rd line = B4 (71), hollow whole with no stem (sits directly on staff line)
    drawOvalNote(img, 300, topY + 2 * spacing, 8.5, 5.5, false, 'none')

    const result = scanSheetImageData(img, {
      staffMode: 'treble',
      keySignature: 'C',
      bpm: 120,
      timeSignature: { numerator: 4, denominator: 4 },
    })

    expect(result.staves.length).toBe(1)
    expect(result.staves[0].clef).toBe('treble')
    expect(result.notes.length).toBe(3)
    expect(result.notes.map((n) => n.midiNote)).toEqual([64, 67, 71])
    expect(result.notes.map((n) => n.filled)).toEqual([true, false, false])
    expect(result.notes.map((n) => n.hasStem)).toEqual([true, true, false])
    expect(result.song.notes.map((n) => n.midiNote)).toEqual([64, 67, 71])
    expect(result.song.notes[0].duration).toBeCloseTo(0.5, 2) // 1 beat @ 120 BPM
    expect(result.song.notes[1].duration).toBeCloseTo(1.0, 2) // 2 beats @ 120 BPM
    expect(result.song.notes[2].duration).toBeCloseTo(2.0, 2) // 4 beats @ 120 BPM
  })

  test('pairs a grand staff and aligns mixed-rhythm hands properly', () => {
    const img = createBlankImage(420, 320)
    const spacing = 12
    const trebleTop = 50
    const bassTop = 190
    drawStaff(img, 20, 400, trebleTop, spacing)
    drawStaff(img, 20, 400, bassTop, spacing)

    // Column 1: RH F5 (77) quarter + LH G2 (43) half
    drawOvalNote(img, 140, trebleTop, 7, 5, true, 'down')
    drawOvalNote(img, 140, bassTop + 4 * spacing, 8, 5.5, false, 'up')
    // Column 2: RH E5 (76) quarter (should start at beat 1, not beat 2)
    drawOvalNote(img, 220, trebleTop + spacing / 2, 7, 5, true, 'down')

    const result = scanSheetImageData(img, {
      staffMode: 'grand',
      keySignature: 'C',
      bpm: 120,
    })

    expect(result.staves.length).toBe(2)
    expect(result.staves[0].clef).toBe('treble')
    expect(result.staves[1].clef).toBe('bass')
    expect(result.song.notes.length).toBe(3)

    const col1 = result.song.notes.filter((n) => Math.abs(n.time - 0) < 0.01)
    expect(col1.map((n) => n.midiNote).sort((a, b) => a - b)).toEqual([43, 77])

    const col2 = result.song.notes.filter((n) => Math.abs(n.time - 0.5) < 0.01)
    expect(col2.map((n) => n.midiNote)).toEqual([76])
  })

  test('rejects floating text/accents outside staff without stem or ledger line, and stitches multiple pages', () => {
    const img = createBlankImage(420, 200)
    const topY = 70
    const spacing = 12
    drawStaff(img, 20, 400, topY, spacing)

    // Real note on staff: E4 (64)
    drawOvalNote(img, 120, topY + 4 * spacing, 7, 5, true, 'up')
    // Floating text/dot above staff (no stem, no ledger line) -> MUST be ignored
    drawOvalNote(img, 180, topY - 18, 6, 5, true, 'none')
    // Wedge/triangle '^' accent above staff -> MUST be ignored
    for (let dy = 0; dy < 10; dy++) {
      for (let dx = -dy; dx <= dy; dx++) {
        setPixel(img, 240 + dx, topY + 2 * spacing + dy - 5, 0)
      }
    }
    // Real ledger-line note below staff: C4 (60) with ledger line and stem
    const c4Y = topY + 5 * spacing
    for (let x = 288; x <= 312; x++) {
      setPixel(img, x, c4Y, 0)
    }
    drawOvalNote(img, 300, c4Y, 7, 5, true, 'up')

    const page1 = scanSheetImageData(img, { staffMode: 'treble', keySignature: 'C', bpm: 120 })
    expect(page1.notes.map((n) => n.midiNote)).toEqual([64, 60])

    const merged = buildMultiPageSong(
      [
        { staves: page1.staves, notes: page1.notes },
        { staves: page1.staves, notes: page1.notes },
      ],
      { staffMode: 'treble', keySignature: 'C', bpm: 120 },
    )
    expect(merged.notes.length).toBe(4)
    expect(merged.notes.map((n) => n.time)).toEqual([0, 0.5, 1, 1.5])
  })
})
