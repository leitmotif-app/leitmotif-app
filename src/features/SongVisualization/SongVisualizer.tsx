import { Canvas } from '@/components'
import * as touchscroll from '@/features/SongVisualization/touchscroll'
import { transposeKeySignature } from '@/features/theory'
import { useSize } from '@/hooks'
import { Hand, Song, SongConfig } from '@/types'
import { LegacyRef, useEffect, useMemo, useRef } from 'react'
import { usePlayer } from '../player'
import { GivenState, render } from './canvas-renderer'
import { waitForImages } from './images'
import {
  getScoreNoteAtClientPoint,
  getScoreSeekTimeAtClientPoint,
  ScoreNoteHit,
  scrollScoreBy,
} from './score'
import { DEFAULT_SCORE_OPTIONS, PIXELS_PER_SECOND as pps } from './utils'

type HandSettings = {
  [trackId: string]: {
    hand: Hand | 'none'
  }
}

type CanvasRendererProps = {
  song: Song | undefined
  config: SongConfig
  hand: Hand
  handSettings: HandSettings
  getTime: () => number
  constrictView?: boolean
  selectedRange?: { start: number; end: number }
  enableTouchscroll?: boolean
  game?: boolean
  editMode?: boolean
  selectedNoteIndex?: number | null
  onSelectNote?: (hit: ScoreNoteHit | null) => void
}

function CanvasRenderer({
  song,
  config,
  hand,
  handSettings,
  selectedRange,
  getTime,
  constrictView = true,
  enableTouchscroll = false,
  game = false,
  editMode = false,
  selectedNoteIndex = null,
  onSelectNote,
}: CanvasRendererProps) {
  const isReady = useRef(false)
  const { width, height, measureRef } = useSize()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const player = usePlayer()

  useEffect(() => {
    waitForImages().then(() => (isReady.current = true))
  })

  const canvasRect: DOMRect = useMemo(() => {
    return canvasRef.current?.getBoundingClientRect() ?? {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]) as DOMRect

  function renderCanvas(ctx: CanvasRenderingContext2D, { width, height }: any) {
    if (!song || !isReady.current) {
      return
    }

    const baseKeySignature = config.keySignature ?? song.keySignature
    const transpose = config.transpose ?? 0
    const effectiveKeySignature = baseKeySignature ?? 'C'
    const state: GivenState = {
      time: getTime(),
      visualization: config.visualization,
      scoreOptions: config.scoreOptions ?? DEFAULT_SCORE_OPTIONS,
      selectedNoteIndex,
      song,
      noteLabels: config.noteLabels,
      coloredNotes: config.coloredNotes,
      transpose,
      windowWidth: width,
      height,
      pps,
      hands: handSettings,
      hand,
      ctx,
      items: song.items,
      constrictView: !!constrictView,
      keySignature: transposeKeySignature(effectiveKeySignature, transpose),
      displayKeySignature: baseKeySignature
        ? transposeKeySignature(baseKeySignature, transpose)
        : undefined,
      timeSignature: song.timeSignature,
      canvasRect,
      selectedRange,
      game,
      player,
    }
    render(state)
  }

  const isScoreMode = config.visualization === 'score'

  return (
    <div
      className="absolute h-full w-full touch-none"
      ref={measureRef}
      onWheel={(e) => {
        if (isScoreMode) {
          scrollScoreBy(e.deltaY, height)
        }
      }}
      onPointerMove={(e) =>
        enableTouchscroll && !isScoreMode && touchscroll.handleMove(player, e.nativeEvent)
      }
      onPointerDown={(e) => {
        if (isScoreMode) {
          const rect = canvasRef.current?.getBoundingClientRect()
          if (rect) {
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            if (editMode && onSelectNote) {
              const hit = getScoreNoteAtClientPoint(x, y)
              onSelectNote(hit)
              return
            }
            const seekTime = getScoreSeekTimeAtClientPoint(x, y)
            if (seekTime !== null) {
              player.seek(seekTime)
            }
          }
          return
        }
        if (enableTouchscroll) {
          touchscroll.handleDown(player, e.nativeEvent)
        }
      }}
      onPointerUp={(e) =>
        enableTouchscroll && !isScoreMode && touchscroll.handleUp(player, e.nativeEvent)
      }
    >
      <Canvas ref={canvasRef as LegacyRef<HTMLCanvasElement>} render={renderCanvas} />
    </div>
  )
}

export default CanvasRenderer
