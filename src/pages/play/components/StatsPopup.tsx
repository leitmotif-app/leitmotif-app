import MovablePopup from '@/components/MovablePopup'
import {
  computeSongMasterySummary,
  masteryMapAtom,
  PracticeHand,
} from '@/features/persist'
import { usePlayer } from '@/features/player'
import { BarChart2 } from '@/icons'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { useState } from 'react'

type StatsPopupProps = {
  songId?: string
  totalBars?: number
  activeHand?: PracticeHand
}

export function StatsPopup({
  songId,
  totalBars = 0,
  activeHand = 'both',
}: StatsPopupProps) {
  const player = usePlayer()
  const [selectedHand, setSelectedHand] = useState<PracticeHand>(activeHand)

  const accuracy = useAtomValue(player.score.accuracy)
  const streak = useAtomValue(player.score.streak)
  const perfect = useAtomValue(player.score.perfect)
  const good = useAtomValue(player.score.good)
  const missed = useAtomValue(player.score.missed)
  const error = useAtomValue(player.score.error)
  const masteryMap = useAtomValue(masteryMapAtom)

  const songMastery = songId ? masteryMap[songId] : undefined
  const summary = computeSongMasterySummary(songMastery, totalBars, selectedHand)
  const barNumbers = Array.from({ length: summary.totalBars }, (_, i) => i + 1)

  return (
    <MovablePopup
      initialPosition={{ x: '100%', y: 64 }}
      header={
        <div className="flex h-10 w-full cursor-grab items-center gap-2">
          <div className="flex items-center gap-1.5">
            <BarChart2 className="h-4 w-4 text-sr-accent" />
            <span className="text-sm font-semibold text-white">Practice &amp; Mastery</span>
          </div>
          <span className="ml-auto font-mono text-sm font-semibold text-white">{accuracy}%</span>
        </div>
      }
    >
      <div className="flex w-full flex-col gap-3">
        <div className="flex items-center justify-between rounded-md bg-white/10 px-3 py-1.5">
          <span className="text-xs font-semibold tracking-wider text-gray-300 uppercase">
            Streak
          </span>
          <span className="font-mono text-lg font-bold text-white">{streak}</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <div className="flex flex-col items-center rounded-md bg-black/40 px-2 py-2">
            <span className="text-[10px] font-bold text-emerald-400">PERFECT</span>
            <span className="font-mono text-lg font-bold text-emerald-400">{perfect}</span>
          </div>
          <div className="flex flex-col items-center rounded-md bg-black/40 px-2 py-2">
            <span className="text-[10px] font-bold text-sky-400">GOOD</span>
            <span className="font-mono text-lg font-bold text-sky-400">{good}</span>
          </div>
          <div className="flex flex-col items-center rounded-md bg-black/40 px-2 py-2">
            <span className="text-[10px] font-bold text-rose-400">MISSED</span>
            <span className="font-mono text-lg font-bold text-rose-400">{missed}</span>
          </div>
          <div className="flex flex-col items-center rounded-md bg-black/40 px-2 py-2">
            <span className="text-[10px] font-bold text-amber-400">ERROR</span>
            <span className="font-mono text-lg font-bold text-amber-400">{error}</span>
          </div>
        </div>

        {summary.totalBars > 0 && (
          <div className="space-y-2 border-t border-white/10 pt-2.5">
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-white">Bar Mastery</span>
                <span className="text-[11px] text-gray-400">
                  {summary.masteredCount} / {summary.totalBars} bars mastered ({summary.percent}%)
                </span>
              </div>
              <div className="flex rounded bg-black/40 p-0.5 text-[10px] font-semibold uppercase">
                {(['both', 'left', 'right'] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setSelectedHand(h)}
                    className={clsx(
                      'cursor-pointer rounded px-1.5 py-0.5 transition',
                      selectedHand === h
                        ? 'bg-violet-600 text-white'
                        : 'text-gray-400 hover:text-white',
                    )}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
              {barNumbers.map((barNum) => {
                const stat = songMastery?.bars[barNum]?.[selectedHand]
                const isMastered = stat?.mastered ?? false
                const hasAttempt = (stat?.attempts ?? 0) > 0
                const title = stat
                  ? `Bar ${barNum}: ${stat.bestAccuracy}% best @ ${stat.bestTempo}% tempo${isMastered ? ' (Mastered)' : ''}`
                  : `Bar ${barNum}: Not practiced yet`
                return (
                  <div
                    key={barNum}
                    title={title}
                    className={clsx(
                      'flex h-5 w-6 items-center justify-center rounded text-[10px] font-mono font-medium',
                      isMastered
                        ? 'bg-[#66800b] text-white'
                        : hasAttempt
                          ? 'bg-violet-500/40 text-violet-100'
                          : 'bg-white/10 text-gray-400',
                    )}
                  >
                    {barNum}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </MovablePopup>
  )
}
