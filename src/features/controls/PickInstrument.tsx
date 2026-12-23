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
  const containerRef = useRef<HTMLDivElement | null>(null)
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
    if (open && activeItemRef.current) {
      activeItemRef.current.scrollIntoView({ block: 'nearest' })
    }
  }, [open])

  return (
    <div ref={containerRef} className={clsx('relative inline-block', className)}>
      <button
        type="button"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select instrument"
        title={errorMessage || selectedLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={clsx(
          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-full border border-sr-line bg-sr-surface-2 font-medium text-sr-ink transition hover:border-sr-line-2 hover:bg-sr-surface-3 disabled:cursor-not-allowed disabled:opacity-50',
          triggerStyles[size],
        )}
      >
        <span className="truncate">{selectedLabel}</span>
        {isLoading ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sr-ink-2" />
        ) : (
          <ChevronDown
            className={clsx(
              'h-3.5 w-3.5 shrink-0 text-sr-ink-2 transition-transform',
              open && 'rotate-180',
            )}
          />
        )}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Instruments"
          className="absolute right-0 z-50 mt-1.5 max-h-72 w-60 overflow-y-auto rounded-xl border border-sr-line bg-sr-surface p-1 shadow-2xl backdrop-blur-xl"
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
                    ? 'bg-sr-surface-3 font-semibold text-sr-ink'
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
