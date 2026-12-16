import { roundCorner, roundRect } from '@/features/drawing'
import { getKey, getOctave, isBlack, isWhite } from '@/features/theory'
import type { PianoStyle } from '@/types'
import { isNumber } from '@/utils'
import midiState from '../midi'
import { isPointerDown } from '../pointer'
import { getImages } from '../SongVisualization/images'
import { isDragging } from '../SongVisualization/touchscroll'

const TEXT_FONT = 'Arial'
type Color = string
const whiteKeyBackground: Color = 'rgb(255,253,240)'

export interface PianoRollMeasurements {
  lanes: {
    [midiNote: number]: { left: number; width: number; whiteMiddle?: number }
  }
  whiteHeight: number
  blackHeight: number
  whiteNoteSeparation: number
  pianoWidth: number
}

function getBlackKeyXOffset(midiNote: number) {
  const offset = 2 / 3 - 0.5
  const blackOffsets: { [note: number]: number } = {
    1: -offset,
    3: +offset,
    6: -offset,
    8: 0, // center of a 3 grouping is still in middle
    10: +offset,
  }
  return blackOffsets[midiNote % 12]
}

export function getPianoRollMeasurements(
  width: number,
  opts?: { startNote?: number; endNote?: number },
): PianoRollMeasurements {
  const startNote = opts?.startNote ?? 21
  const endNote = opts?.endNote ?? 108
  let whiteKeysCount = 0
  for (let i = startNote; i <= endNote; i++) {
    if (isWhite(i)) {
      whiteKeysCount++
    }
  }

  const whiteWidth = width / whiteKeysCount
  const whiteHeight = Math.floor(Math.min(5 * whiteWidth, 250)) // max-height: 250
  const blackWidth = whiteWidth / 2
  const blackHeight = Math.floor(whiteHeight * (2 / 3))
  const whiteNoteSeparation = whiteWidth / 20
  const measurements: PianoRollMeasurements = {
    pianoWidth: width,
    whiteHeight,
    blackHeight,
    whiteNoteSeparation,
    lanes: {},
  }
  let whiteNotes = 0
  for (let note = startNote; note <= endNote; note++) {
    if (isBlack(note)) {
      const whiteMiddle = whiteWidth * whiteNotes
      const left = whiteMiddle - blackWidth / 2 - 2 + getBlackKeyXOffset(note) * blackWidth
      measurements.lanes[note] = { width: blackWidth, left, whiteMiddle }
    } else {
      measurements.lanes[note] = { width: whiteWidth, left: whiteWidth * whiteNotes }
      whiteNotes++
    }
  }

  return measurements
}

// x,y are top-left of the piano about to be drawn.
// height is determined by the width, since aspect ratio is guaranteed.
export async function drawPianoRoll(
  ctx: CanvasRenderingContext2D,
  measurements: PianoRollMeasurements,
  pianoTopY: number,
  activeNotes: Map<number, Color>,
  rawPianoStyle: PianoStyle | string = 'studio',
) {
  const pianoStyle: PianoStyle = rawPianoStyle === 'sightread' ? 'studio' : (rawPianoStyle as PianoStyle)
  const { whiteHeight, whiteNoteSeparation, blackHeight, lanes } = measurements
  ctx.save()

  // Render all the white, then render all the black.
  const whiteNotes = Object.entries(lanes).filter(([midiNote]) => !isBlack(+midiNote))
  const blackNotes = Object.entries(lanes).filter(([midiNote]) => isBlack(+midiNote))

  ctx.strokeStyle = 'transparent'
  ctx.fillStyle = pianoStyle === 'minimal' ? '#14161c' : 'black'
  ctx.fillRect(0, pianoTopY, measurements.pianoWidth, whiteHeight + 5)

  for (let [midiNote, lane] of whiteNotes) {
    const { left, width } = lane
    const keyW = Math.min(width - 0.9, width - whiteNoteSeparation)
    const isPressed = activeNotes.has(+midiNote)
    const heightPressedOffset = isPressed ? 2 : 0
    const height = whiteHeight + heightPressedOffset

    if (pianoStyle === 'midnight') {
      const darkGrad = ctx.createLinearGradient(0, pianoTopY, 0, pianoTopY + height)
      darkGrad.addColorStop(0, '#272a34')
      darkGrad.addColorStop(0.88, '#1e212a')
      darkGrad.addColorStop(1, '#14161c')
      ctx.fillStyle = darkGrad
    } else if (pianoStyle === 'minimal') {
      ctx.fillStyle = '#f3f4f6'
    } else if (pianoStyle === 'studio') {
      const ivoryGrad = ctx.createLinearGradient(0, pianoTopY, 0, pianoTopY + height)
      ivoryGrad.addColorStop(0, '#ddd9ce')
      ivoryGrad.addColorStop(0.08, '#f6f4ec')
      ivoryGrad.addColorStop(0.92, '#eeebe1')
      ivoryGrad.addColorStop(1, '#c9c4b8')
      ctx.fillStyle = ivoryGrad
    } else {
      ctx.fillStyle = whiteKeyBackground
    }

    roundRect(ctx, left, pianoTopY, keyW, height, {
      topRadius: 0,
      bottomRadius: pianoStyle === 'minimal' ? 2 : width / 10,
    })

    // Subtle bottom key-lip bevel on Studio style
    if (pianoStyle === 'studio') {
      ctx.save()
      ctx.fillStyle = isPressed ? 'rgba(0, 0, 0, 0.22)' : 'rgba(0, 0, 0, 0.14)'
      ctx.fillRect(left, pianoTopY + height - 5, keyW, 5)
      ctx.restore()
    }

    const isC = getKey(+midiNote) == 'C'
    if (isC) {
      const octave = getOctave(+midiNote)
      ctx.fillStyle = pianoStyle === 'midnight' ? '#6b7280' : pianoStyle === 'studio' ? 'rgba(75, 72, 66, 0.72)' : 'rgb(190,190,190)'
      ctx.font = `${width * 0.65}px ${TEXT_FONT}`
      const txt = `C${octave}`
      const { width: textWidth } = ctx.measureText(txt)

      ctx.textBaseline = 'bottom'
      ctx.fillText(
        txt,
        left + width / 2 - textWidth / 2 - measurements.whiteNoteSeparation / 2,
        pianoTopY + whiteHeight - (pianoStyle === 'studio' ? 10 : 8),
      )
    }

    const activeColor = activeNotes.get(+midiNote)
    if (activeColor) {
      if (pianoStyle === 'minimal') {
        ctx.save()
        ctx.globalAlpha = 0.85
        ctx.fillStyle = activeColor
        roundRect(ctx, left, pianoTopY, keyW, height, { topRadius: 0, bottomRadius: 2 })
        ctx.restore()
      } else {
        const keyGrad = ctx.createLinearGradient(0, pianoTopY, 0, pianoTopY + height)
        keyGrad.addColorStop(0, activeColor)
        keyGrad.addColorStop(0.6, activeColor)
        keyGrad.addColorStop(1, pianoStyle === 'midnight' ? 'rgba(20, 22, 30, 0.5)' : 'rgba(255,253,240,0.22)')
        ctx.save()
        ctx.globalAlpha = pianoStyle === 'studio' ? 0.92 : 0.88
        ctx.fillStyle = keyGrad
        roundRect(ctx, left, pianoTopY, keyW, height, {
          topRadius: 0,
          bottomRadius: width / 10,
        })
        ctx.restore()
      }
    }
  }

  for (let [midiNote, lane] of blackNotes) {
    let { left, width, whiteMiddle } = lane
    const cornerWidth = measurements.whiteNoteSeparation
    const isPressed = activeNotes.has(+midiNote)
    const activeColor = activeNotes.get(+midiNote)

    if (pianoStyle === 'classic') {
      ctx.strokeStyle = 'transparent'
      ctx.fillStyle = 'black'
      ctx.fillRect(left - 2, pianoTopY, width + 3, blackHeight + 2)

      roundCorner(
        ctx,
        whiteMiddle! - measurements.whiteNoteSeparation - cornerWidth,
        pianoTopY + blackHeight + 1.5,
        cornerWidth + 0.2,
        cornerWidth,
        width / 4,
      )
      roundCorner(
        ctx,
        whiteMiddle! + cornerWidth,
        pianoTopY + blackHeight + 1.5,
        -cornerWidth - 0.2,
        cornerWidth,
        width / 4,
      )

      const images = getImages()
      let img = isPressed ? images.blackKeyPressed : images.blackKeyRaised
      let posY = isPressed ? pianoTopY : pianoTopY - 2
      ctx.drawImage(img, left, posY, width, blackHeight)
      if (activeColor) {
        const blackGrad = ctx.createLinearGradient(0, posY, 0, posY + blackHeight)
        blackGrad.addColorStop(0, activeColor)
        blackGrad.addColorStop(0.8, activeColor)
        blackGrad.addColorStop(1, 'rgba(15, 18, 28, 0.35)')
        ctx.save()
        ctx.globalAlpha = 0.92
        ctx.fillStyle = blackGrad
        roundRect(ctx, left + 1, posY, Math.max(2, width - 2), blackHeight - 2, {
          topRadius: 0,
          bottomRadius: Math.max(2, width / 5),
        })
        ctx.restore()
      }
    } else if (pianoStyle === 'studio') {
      const posY = pianoTopY
      const bHeight = isPressed ? blackHeight - 2 : blackHeight
      const radius = Math.max(2, width / 5)

      // Soft cast shadow onto white keys behind the black key
      if (!isPressed) {
        ctx.save()
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)'
        roundRect(ctx, left + 1.5, posY + 2, width + 1, bHeight + 1.5, {
          topRadius: 0,
          bottomRadius: radius,
        })
        ctx.restore()
      }

      // Sculpted dark charcoal key body
      const bodyGrad = ctx.createLinearGradient(left, posY, left + width, posY)
      bodyGrad.addColorStop(0, '#16181d')
      bodyGrad.addColorStop(0.22, '#2a2d35')
      bodyGrad.addColorStop(0.82, '#20232a')
      bodyGrad.addColorStop(1, '#121317')
      ctx.fillStyle = bodyGrad
      roundRect(ctx, left, posY, width, bHeight, {
        topRadius: 0,
        bottomRadius: radius,
      })

      // Crisp 6px front lip bevel at bottom of black key
      const lipHeight = Math.min(7, Math.max(4, bHeight * 0.08))
      const lipGrad = ctx.createLinearGradient(0, posY + bHeight - lipHeight, 0, posY + bHeight)
      lipGrad.addColorStop(0, isPressed ? '#2a2d36' : '#3d414b')
      lipGrad.addColorStop(1, '#191b20')
      ctx.fillStyle = lipGrad
      roundRect(ctx, left + 0.5, posY + bHeight - lipHeight, Math.max(2, width - 1), lipHeight, {
        topRadius: 0,
        bottomRadius: radius,
      })

      if (activeColor) {
        const activeGrad = ctx.createLinearGradient(0, posY, 0, posY + bHeight)
        activeGrad.addColorStop(0, activeColor)
        activeGrad.addColorStop(0.85, activeColor)
        activeGrad.addColorStop(1, 'rgba(15, 18, 28, 0.45)')
        ctx.save()
        ctx.globalAlpha = 0.94
        ctx.fillStyle = activeGrad
        roundRect(ctx, left, posY, width, bHeight, {
          topRadius: 0,
          bottomRadius: radius,
        })
        ctx.restore()
      }
    } else if (pianoStyle === 'minimal') {
      const posY = pianoTopY
      const bHeight = isPressed ? blackHeight - 2 : blackHeight
      ctx.fillStyle = activeColor ?? '#1c1e24'
      roundRect(ctx, left, posY, width, bHeight, {
        topRadius: 0,
        bottomRadius: 2,
      })
    } else {
      // Midnight dark piano style
      const posY = pianoTopY
      const bHeight = isPressed ? blackHeight - 2 : blackHeight
      const radius = Math.max(2, width / 5)
      ctx.fillStyle = '#090a0e'
      roundRect(ctx, left, posY, width, bHeight, {
        topRadius: 0,
        bottomRadius: radius,
      })
      ctx.save()
      ctx.strokeStyle = '#252834'
      ctx.lineWidth = 0.8
      ctx.strokeRect(left + 0.5, posY, Math.max(1, width - 1), bHeight - 1)
      ctx.restore()
      if (activeColor) {
        ctx.save()
        ctx.globalAlpha = 0.92
        ctx.fillStyle = activeColor
        roundRect(ctx, left, posY, width, bHeight, {
          topRadius: 0,
          bottomRadius: radius,
        })
        ctx.restore()
      }
    }
  }

  // Soft fallboard felt shadow cast downward across the top of the keybed
  if (pianoStyle !== 'minimal') {
    const topShadow = ctx.createLinearGradient(0, pianoTopY, 0, pianoTopY + 13)
    topShadow.addColorStop(0, pianoStyle === 'midnight' ? 'rgba(0, 0, 0, 0.6)' : 'rgba(0, 0, 0, 0.46)')
    topShadow.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = topShadow
    ctx.fillRect(0, pianoTopY, measurements.pianoWidth, 13)
  }

  ctx.restore()
}

let lastPressedNote: null | number = null
export function handlePianoRollMousePress(
  measurements: PianoRollMeasurements,
  pianoTopY: number,
  point: { x: number; y: number },
) {
  if (!isPointerDown() || isDragging()) {
    if (isNumber(lastPressedNote)) {
      midiState.release(lastPressedNote)
      lastPressedNote = null
    }
    return
  }

  // Can easily optimize this later.
  const { blackHeight, whiteHeight } = measurements
  let newPressedNote: null | number = null
  for (let [midiNote, lane] of Object.entries(measurements.lanes)) {
    const { left, width } = lane
    const height = isBlack(+midiNote) ? blackHeight : whiteHeight
    const rect = { x: left, y: pianoTopY, height, width }
    if (pointIntersectsWithRect(point, rect)) {
      newPressedNote = +midiNote
      break
    }
  }
  if (
    newPressedNote &&
    !isBlack(newPressedNote) &&
    isBlack(newPressedNote + 1) &&
    newPressedNote < 108
  ) {
    const { left, width } = measurements.lanes[newPressedNote + 1]
    const rect = { x: left, y: pianoTopY, height: blackHeight, width }
    if (pointIntersectsWithRect(point, rect)) {
      newPressedNote = newPressedNote + 1
    }
  }

  if (newPressedNote == lastPressedNote) {
    return
  }

  if (isNumber(lastPressedNote)) {
    midiState.release(lastPressedNote)
    lastPressedNote = null
  }
  if (isNumber(newPressedNote)) {
    midiState.press(newPressedNote, 127 / 2)
    lastPressedNote = newPressedNote
  }
}

type Point = { x: number; y: number }
type Rect = { x: number; y: number; width: number; height: number }
function pointIntersectsWithRect(point: Point, rect: Rect): boolean {
  const doesXIntersect = rect.x <= point.x && point.x <= rect.x + rect.width
  const doesYIntersect = rect.y <= point.y && point.y <= rect.y + rect.height
  return doesXIntersect && doesYIntersect
}
