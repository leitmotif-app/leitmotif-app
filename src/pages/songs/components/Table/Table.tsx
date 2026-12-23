import { computeSongMasterySummary, isUploadedSongId, SongMasteryData } from '@/features/persist'
import { ChevronDown } from '@/icons'
import { SongMetadata } from '@/types'
import { formatTime } from '@/utils'
import clsx from 'clsx'
import { Trash2 } from 'lucide-react'
import * as React from 'react'
import { useMemo, useState } from 'react'
import { useCollator, useFilter } from 'react-aria'
import { Cell, Column, Table as RacTable, Row, TableBody, TableHeader } from 'react-aria-components'

type SongsTableProps = {
  rows: SongMetadata[]
  search: string
  selectedId?: string
  masteryMap?: Record<string, SongMasteryData>
  onSelectRow: (id: string) => void
  onDeleteSong?: (id: string) => void
}

type SortState = {
  column: 'title' | 'progress' | 'lastPlayed' | 'duration'
  direction: 'ascending' | 'descending'
}

function formatRelativeDate(ts?: number): string {
  if (!ts) return '-'
  const diffMin = Math.floor((Date.now() - ts) / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 30) return `${diffDays}d ago`
  return new Date(ts).toLocaleDateString()
}

export default function Table({
  rows,
  search,
  selectedId,
  masteryMap = {},
  onSelectRow,
  onDeleteSong,
}: SongsTableProps) {
  const { contains } = useFilter({ sensitivity: 'base' })
  const collator = useCollator({ numeric: true, sensitivity: 'base' })
  const [sortDescriptor, setSortDescriptor] = useState<SortState>({
    column: 'title',
    direction: 'ascending',
  })

  const filtered = useMemo(() => {
    if (!search) return rows
    return rows.filter((row) => contains(row.title, search))
  }, [contains, rows, search])

  const sorted = useMemo(() => {
    const next = [...filtered]
    const { column, direction } = sortDescriptor
    next.sort((a, b) => {
      let cmp = 0
      if (column === 'duration') {
        cmp = a.duration - b.duration
      } else if (column === 'progress') {
        const pa = computeSongMasterySummary(masteryMap[a.id], 0, 'both').percent
        const pb = computeSongMasterySummary(masteryMap[b.id], 0, 'both').percent
        cmp = pa - pb
      } else if (column === 'lastPlayed') {
        const la = masteryMap[a.id]?.lastPlayedAt ?? 0
        const lb = masteryMap[b.id]?.lastPlayedAt ?? 0
        cmp = la - lb
      } else {
        cmp = collator.compare(a.title, b.title)
      }
      if (cmp === 0) {
        cmp = collator.compare(a.title, b.title)
      }
      return direction === 'descending' ? -cmp : cmp
    })
    return next
  }, [collator, filtered, masteryMap, sortDescriptor])

  return (
    <div
      className="border-sr-line bg-sr-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border"
      style={{
        ['--sort-icon-gap' as any]: '1.25rem',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <RacTable
          aria-label="Songs"
          className="flex h-full w-full flex-col text-sm"
          sortDescriptor={sortDescriptor}
          onSortChange={(descriptor) =>
            setSortDescriptor({
              column: descriptor.column as SortState['column'],
              direction: descriptor.direction as SortState['direction'],
            })
          }
        >
          <TableHeader className="bg-sr-surface-2 table w-full table-fixed">
            <Column
              id="title"
              isRowHeader
              allowsSorting
              className="border-sr-line text-sr-ink-2 cursor-pointer border-b px-4 py-2 text-left text-[11px] font-semibold tracking-wider uppercase outline-none"
            >
              {({ sortDirection }) => (
                <div className="relative flex items-center">
                  <span className="truncate pr-[var(--sort-icon-gap)]">Title</span>
                  <SortIcon direction={sortDirection} />
                </div>
              )}
            </Column>
            <Column
              id="progress"
              allowsSorting
              className="border-sr-line text-sr-ink-2 w-28 cursor-pointer border-b px-3 py-2 text-right text-[11px] font-semibold tracking-wider uppercase outline-none"
            >
              {({ sortDirection }) => (
                <div className="flex items-center justify-end gap-1">
                  <span>Progress</span>
                  <SortIcon direction={sortDirection} />
                </div>
              )}
            </Column>
            <Column
              id="lastPlayed"
              allowsSorting
              className="border-sr-line text-sr-ink-2 hidden w-32 cursor-pointer border-b px-3 py-2 text-right text-[11px] font-semibold tracking-wider uppercase outline-none sm:table-cell"
            >
              {({ sortDirection }) => (
                <div className="flex items-center justify-end gap-1">
                  <span>Last played</span>
                  <SortIcon direction={sortDirection} />
                </div>
              )}
            </Column>
            <Column
              id="duration"
              allowsSorting
              className="border-sr-line text-sr-ink-2 w-24 cursor-pointer border-b px-4 py-2 text-right text-[11px] font-semibold tracking-wider uppercase outline-none"
            >
              {({ sortDirection }) => (
                <div className="flex items-center justify-end gap-1">
                  <span>Length</span>
                  <SortIcon direction={sortDirection} />
                </div>
              )}
            </Column>
          </TableHeader>
          <TableBody
            className="block flex-1 overflow-y-auto"
            items={sorted}
            renderEmptyState={() => (
              <div className="text-sr-ink-2 p-8 text-center text-sm">No matching songs</div>
            )}
          >
            {(item) => {
              const mastery = masteryMap[item.id]
              const progressPct = computeSongMasterySummary(mastery, 0, 'both').percent
              const isSelected = selectedId === item.id
              return (
                <Row
                  id={item.id}
                  className={clsx(
                    'border-sr-line/60 text-sr-ink table w-full table-fixed cursor-pointer border-b transition-colors outline-none',
                    isSelected ? 'bg-sr-accent/10 text-sr-ink' : 'hover:bg-sr-surface-2/70',
                  )}
                  onAction={() => onSelectRow(item.id)}
                >
                  <Cell className="truncate px-4 py-2.5 text-sm font-medium">{item.title}</Cell>
                  <Cell className="text-sr-ink-2 w-28 px-3 py-2.5 text-right font-mono text-xs">
                    {mastery ? (
                      <span
                        className={clsx(
                          progressPct >= 90
                            ? 'font-semibold text-[#66800b] dark:text-[#879a39]'
                            : 'text-sr-ink',
                        )}
                      >
                        {progressPct}%
                      </span>
                    ) : (
                      '-'
                    )}
                  </Cell>
                  <Cell className="text-sr-ink-2 hidden w-32 px-3 py-2.5 text-right text-xs sm:table-cell">
                    {formatRelativeDate(mastery?.lastPlayedAt)}
                  </Cell>
                  <Cell className="text-sr-ink-2 w-24 px-4 py-2.5 text-right font-mono text-xs">
                    <div className="flex items-center justify-end gap-2">
                      <span>{formatTime(item.duration)}</span>
                      {onDeleteSong &&
                        (isUploadedSongId(item.id) || item.source === 'recording') && (
                          <button
                            type="button"
                            aria-label={`Delete ${item.title}`}
                            title={
                              item.source === 'recording' ? 'Delete replay' : 'Delete imported song'
                            }
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation()
                              onDeleteSong(item.id)
                            }}
                            className="border-sr-line bg-sr-surface text-sr-ink-3 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border transition hover:border-red-500/40 hover:text-red-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                    </div>
                  </Cell>
                </Row>
              )
            }}
          </TableBody>
        </RacTable>
      </div>
    </div>
  )
}

function SortIcon({ direction }: { direction?: 'ascending' | 'descending' }) {
  if (!direction) return null
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
      <ChevronDown className={clsx('h-3.5 w-3.5', direction === 'descending' && 'rotate-180')} />
    </span>
  )
}

export function TableSkeleton() {
  return (
    <div className="border-sr-line bg-sr-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
      <div className="border-sr-line bg-sr-surface-2 h-9 border-b" />
      <div className="space-y-2 p-4">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="bg-sr-surface-2 h-8 animate-pulse rounded" />
        ))}
      </div>
    </div>
  )
}
