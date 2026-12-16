import type { PianoRollOptions, PianoRollPaletteId } from '@/types'

export type HandColorPair = {
  right: { black: string; white: string }
  left: { black: string; white: string }
}

export const PIANO_ROLL_PALETTES: Record<
  Exclude<PianoRollPaletteId, 'custom'>,
  HandColorPair & { label: string }
> = {
  'sky-amber': {
    label: 'Sky / Amber',
    right: { black: '#2c6bb3', white: '#68a4d8' },
    left: { black: '#cb5c1e', white: '#f29b5c' },
  },
  'violet-amber': {
    label: 'Violet / Amber',
    right: { black: '#5b3ad6', white: '#8469f2' },
    left: { black: '#c86a12', white: '#f59e42' },
  },
  'emerald-coral': {
    label: 'Emerald / Coral',
    right: { black: '#1b8a6b', white: '#45c79e' },
    left: { black: '#c23b3b', white: '#f47272' },
  },
  'crimson-cyan': {
    label: 'Cyan / Rose',
    right: { black: '#1d7aa8', white: '#45b7e8' },
    left: { black: '#b83264', white: '#f06a9a' },
  },
  monochrome: {
    label: 'Monochrome Ice',
    right: { black: '#475569', white: '#cbd5e1' },
    left: { black: '#334155', white: '#94a3b8' },
  },
}

export const HAND_COLORS = PIANO_ROLL_PALETTES['sky-amber']

function darkenHex(hex: string, amount = 0.28): string {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex
  const factor = Math.max(0, 1 - amount)
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * factor)
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * factor)
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * factor)
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

export function resolveHandColors(options?: PianoRollOptions): HandColorPair {
  const rawPreset = options?.colorPreset as string | undefined
  const preset: PianoRollPaletteId =
    !rawPreset || rawPreset === 'sightread' ? 'sky-amber' : (rawPreset as PianoRollPaletteId)
  if (preset === 'custom') {
    const rightWhite = options?.customColors?.right || HAND_COLORS.right.white
    const leftWhite = options?.customColors?.left || HAND_COLORS.left.white
    return {
      right: { white: rightWhite, black: darkenHex(rightWhite) },
      left: { white: leftWhite, black: darkenHex(leftWhite) },
    }
  }
  return PIANO_ROLL_PALETTES[preset] ?? PIANO_ROLL_PALETTES['sky-amber']
}
