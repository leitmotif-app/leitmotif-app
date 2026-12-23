import { KEY_SIGNATURE, NOTE_LABELS } from '@/features/theory'
import {
  Hand,
  HandSettings,
  PianoRollOptions,
  ScoreOptions,
  Song,
  VisualizationMode,
} from '@/types'
import { Player } from '../player'
import { renderFallingVis } from './falling-notes'
import { renderScoreVis } from './score'
import { renderSheetVis } from './sheet'
import { CanvasItem } from './utils'

export type GivenState = {
  time: number
  noteLabels: NOTE_LABELS
  coloredNotes: boolean
  visualization: VisualizationMode
  scoreOptions?: ScoreOptions
  pianoRollOptions?: PianoRollOptions
  selectedNoteIndex?: number | null
  song?: Song
  transpose: number
  windowWidth: number
  height: number
  pps: number // pixels per second
  hand: Hand
  hands: HandSettings
  ctx: CanvasRenderingContext2D
  items: CanvasItem[]
  constrictView?: boolean
  keySignature: KEY_SIGNATURE
  displayKeySignature?: KEY_SIGNATURE
  timeSignature?: { numerator: number; denominator: number }
  canvasRect: DOMRect
  // TODO: snap to measures
  selectedRange?: { start: number; end: number }
  game: boolean
  interactive?: boolean
  player: Player
}

export function render(state: Readonly<GivenState>) {
  if (state.visualization === 'falling-notes') {
    renderFallingVis(state)
  } else if (state.visualization === 'score') {
    renderScoreVis(state)
  } else {
    renderSheetVis(state)
  }
}
