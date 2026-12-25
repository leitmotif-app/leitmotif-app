import {
  customSoundsAtom,
  deleteCustomSound,
  getCustomSoundDisplayName,
  gmInstruments,
  InstrumentName,
  isCustomSoundId,
  loadCustomSounds,
  saveCustomSound,
  updateCustomSoundRootNote,
} from '@/features/synth'
import { formatInstrumentName } from '@/utils'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { Check, ChevronDown, Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

const ROOT_NOTE_OPTIONS = [
  { label: 'C2', midi: 36 },
  { label: 'C3', midi: 48 },
  { label: 'G3', midi: 55 },
  { label: 'A3', midi: 57 },
  { label: 'C4', midi: 60 },
  { label: 'E4', midi: 64 },
  { label: 'G4', midi: 67 },
  { label: 'A4', midi: 69 },
  { label: 'C5', midi: 72 },
  { label: 'C6', midi: 84 },
]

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
  const [uploadError, setUploadError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const activeItemRef = useRef<HTMLButtonElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const customSounds = useAtomValue(customSoundsAtom)

  useEffect(() => {
    void loadCustomSounds()
  }, [])

  const items = useMemo(
    () =>
      gmInstruments.map((instrument) => ({
        id: instrument,
        name: formatInstrumentName(instrument),
      })),
    [],
  )

  const selectedLabel = isCustomSoundId(value)
    ? (customSounds.find((s) => s.instrumentId === value)?.name ?? getCustomSoundDisplayName(value))
    : formatInstrumentName(value)

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadError(null)
    try {
      const saved = await saveCustomSound(file, 60)
      onChange(saved.instrumentId as InstrumentName)
      setOpen(false)
    } catch {
      setUploadError('Could not read audio file')
    }
  }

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
            'border-sr-line bg-sr-surface absolute right-0 z-50 max-h-72 w-64 overflow-y-auto rounded-xl border p-1 shadow-2xl backdrop-blur-xl',
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          <div className="border-sr-line/60 mb-1 border-b pb-1">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-sr-ink-3 text-[10px] font-semibold tracking-wider uppercase">
                Custom sounds
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-sr-accent hover:bg-sr-surface-2 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition"
              >
                <Plus className="h-3 w-3" />
                Add sound
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => void handleUploadFile(e)}
              />
            </div>
            {uploadError && <div className="px-2 pb-1 text-[10px] text-red-400">{uploadError}</div>}
            {customSounds.length === 0 ? (
              <div className="text-sr-ink-3 px-2 pb-1 text-[10px]">
                Upload any audio file to pitch across the keys
              </div>
            ) : (
              customSounds.map((sound) => {
                const isSelected = sound.instrumentId === value
                return (
                  <div
                    key={sound.id}
                    className={clsx(
                      'flex items-center gap-1 rounded-lg px-2 py-1 transition',
                      isSelected ? 'bg-sr-surface-3' : 'hover:bg-sr-surface-2',
                    )}
                  >
                    <button
                      ref={isSelected ? activeItemRef : undefined}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(sound.instrumentId as InstrumentName)
                        setOpen(false)
                      }}
                      className={clsx(
                        'flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-xs',
                        isSelected
                          ? 'text-sr-ink font-semibold'
                          : 'text-sr-ink-2 hover:text-sr-ink',
                      )}
                    >
                      <span className="truncate">{sound.name}</span>
                      {isSelected && <Check className="h-3 w-3 shrink-0 text-[#0a84ff]" />}
                    </button>
                    <select
                      aria-label={`Root pitch for ${sound.name}`}
                      value={sound.rootNote}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        void updateCustomSoundRootNote(sound.id, Number(e.target.value))
                      }
                      className="border-sr-line bg-sr-surface text-sr-ink-2 cursor-pointer rounded border px-1 py-0.5 text-[10px] outline-none"
                    >
                      {ROOT_NOTE_OPTIONS.map((opt) => (
                        <option key={opt.midi} value={opt.midi}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove ${sound.name}`}
                      title="Remove sound"
                      onClick={(e) => {
                        e.stopPropagation()
                        void deleteCustomSound(sound.id)
                        if (isSelected) {
                          onChange('acoustic_grand_piano')
                        }
                      }}
                      className="text-sr-ink-3 cursor-pointer rounded p-0.5 transition hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )
              })
            )}
          </div>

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
