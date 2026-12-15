import { useSong } from '@/features/data'
import { usePlayer } from '@/features/player'
import { getHandSettings, SongVisualizer } from '@/features/SongVisualization'
import { SongSource, VisualizationMode } from '@/types'
import { useEffect, useMemo } from 'react'
import { getDefaultSongSettings } from '../SongVisualization/utils'

interface SongPreviewProps {
  songBytes?: ArrayBuffer
  songId: string
  source: SongSource
  visualization?: VisualizationMode
  zoom?: number
}

function SongPreview({ songId, source, visualization, zoom = 1 }: SongPreviewProps) {
  const { data: song } = useSong(songId, source)
  const player = usePlayer()
  const songConfig = useMemo(() => {
    const defaults = getDefaultSongSettings(song)
    return {
      ...defaults,
      visualization: visualization ?? defaults.visualization,
      countdownEnabled: false,
      metronome: { ...defaults.metronome, enabled: false, volume: 0 },
    }
  }, [song, visualization])

  useEffect(() => {
    if (!song) {
      return
    }
    player.setSong(song, songConfig)
  }, [song, player, songConfig])

  return (
    <SongVisualizer
      song={song}
      config={songConfig}
      getTime={() => player.getTime()}
      hand="both"
      handSettings={getHandSettings(songConfig)}
      interactive={false}
      zoom={zoom}
    />
  )
}

export type { SongPreviewProps }
export { SongPreview }
