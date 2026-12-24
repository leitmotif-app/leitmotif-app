import { gmInstruments, InstrumentName } from '@/features/synth'
import { formatInstrumentName } from '@/utils'
import clsx from 'clsx'
import { Check, ChevronDown, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

type PickInstrumentProps = {
  value: InstrumentName
  onChange: (instrument: InstrumentName) => void
  isLoading?: boolean
  errorMessage?: string
  isDisabled?: boolean
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

const triggerStyles = {
  sm: 'h-7 px-2.5 text-[11px]',
  md: 'h-8 px-3 text-xs',
  lg: 'h-9 px-3.5 text-sm',
}

export function PickInstrument({
  value,
  onChange,
  isLoading,
  errorMessage,
  isDisabled,
  className,
  size = 'md',
}: PickInstrumentProps) {
  const [open, setOpen] = useState(false)
  const [openUpward, setOpenUpward] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const activeItemRef = useRef<HTMLButtonElement | null>(null)

  const items = useMemo(
    () =>
      gmInstruments.map((instrument) => ({
        id: instrument,
        name: formatInstrumentName(instrument),
      })),
    [],
  )

  const selectedLabel = formatInstrumentName(value)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (open && listRef.current && activeItemRef.current) {
      const list = listRef.current
      const item = activeItemRef.current
      list.scrollTop = Math.max(0, item.offsetTop - list.clientHeight / 2 + item.clientHeight / 2)
    }
  }, [open])

  const handleToggleOpen = () => {
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      setOpenUpward(spaceBelow < 280 && rect.top > spaceBelow)
    }
    setOpen((prev) => !prev)
  }

  return (
    <div ref={containerRef} className={clsx('relative inline-block', className)}>
      <button
        type="button"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select instrument"
        title={errorMessage || selectedLabel}
        onClick={handleToggleOpen}
        className={clsx(
          'border-sr-line bg-sr-surface-2 text-sr-ink hover:border-sr-line-2 hover:bg-sr-surface-3 flex w-full cursor-pointer items-center justify-between gap-2 rounded-full border font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
          triggerStyles[size],
        )}
      >
        <span className="truncate">{selectedLabel}</span>
        {isLoading ? (
          <Loader2 className="text-sr-ink-2 h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : (
          <ChevronDown
            className={clsx(
              'text-sr-ink-2 h-3.5 w-3.5 shrink-0 transition-transform',
              open && 'rotate-180',
            )}
          />
        )}
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label="Instruments"
          className={clsx(
            'border-sr-line bg-sr-surface absolute right-0 z-50 max-h-60 w-60 overflow-y-auto rounded-xl border p-1 shadow-2xl backdrop-blur-xl',
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          {items.map((item) => {
            const isSelected = item.id === value
            return (
              <button
                key={item.id}
                ref={isSelected ? activeItemRef : undefined}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(item.id)
                  setOpen(false)
                }}
                className={clsx(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                  isSelected
                    ? 'bg-sr-surface-3 text-sr-ink font-semibold'
                    : 'text-sr-ink-2 hover:bg-sr-surface-2 hover:text-sr-ink',
                )}
              >
                <span className="truncate">{item.name}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#0a84ff]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
