import type { SongMasteryData } from '@/features/persist/mastery'
import { describe, expect, it } from 'bun:test'
import { mergeBarMastery, mergeGlobalPrefs, mergeSongSettings, stripNullChars } from './merge'
import { validateUsername } from './types'

describe('mergeGlobalPrefs', () => {
  it('prefers remote values when defined and keeps local fallbacks', () => {
    const merged = mergeGlobalPrefs(
      { theme: 'dark', keyboardSize: 61, muteMidiInput: true, midiInputVolume: 0.5 },
      { theme: 'light', keyboardSize: 88 },
    )
    expect(merged).toEqual({
      theme: 'light',
      keyboardSize: 88,
      muteMidiInput: true,
      midiInputVolume: 0.5,
    })
  })

  it('clamps remote midiInputVolume to [0, 1]', () => {
    const merged = mergeGlobalPrefs({ midiInputVolume: 0.5 }, { midiInputVolume: 2.5 })
    expect(merged.midiInputVolume).toBe(1)
  })
})

describe('mergeSongSettings', () => {
  it('preserves local-only songs and lets cloud win on shared keys', () => {
    const local = {
      'song-a/settings': { visualization: 'sheet' } as any,
      'song-b/settings': { visualization: 'falling-notes' } as any,
    }
    const remote = {
      'song-b/settings': { visualization: 'sheet' } as any,
      'song-c/settings': { visualization: 'falling-notes' } as any,
    }
    expect(mergeSongSettings(local, remote)).toEqual({
      'song-a/settings': { visualization: 'sheet' } as any,
      'song-b/settings': { visualization: 'sheet' } as any,
      'song-c/settings': { visualization: 'falling-notes' } as any,
    })
  })
})

describe('mergeBarMastery', () => {
  it('keeps best accuracy, tempo, attempts, and mastered=true across local and remote', () => {
    const local: Record<string, SongMasteryData> = {
      'builtin/ode': {
        songId: 'builtin/ode',
        totalBars: 16,
        lastPlayedAt: 200,
        bars: {
          1: {
            both: {
              bestAccuracy: 95,
              bestTempo: 100,
              bestAccuracyAtFullTempo: 95,
              mastered: true,
              attempts: 3,
              lastPlayedAt: 200,
            },
          },
          2: {
            left: {
              bestAccuracy: 70,
              bestTempo: 80,
              bestAccuracyAtFullTempo: 0,
              mastered: false,
              attempts: 1,
              lastPlayedAt: 150,
            },
          },
        },
      },
    }
    const remote: Record<string, SongMasteryData> = {
      'builtin/ode': {
        songId: 'builtin/ode',
        totalBars: 16,
        lastPlayedAt: 300,
        bars: {
          1: {
            both: {
              bestAccuracy: 88,
              bestTempo: 110,
              bestAccuracyAtFullTempo: 88,
              mastered: false,
              attempts: 5,
              lastPlayedAt: 300,
            },
            right: {
              bestAccuracy: 92,
              bestTempo: 100,
              bestAccuracyAtFullTempo: 92,
              mastered: true,
              attempts: 2,
              lastPlayedAt: 250,
            },
          },
        },
      },
    }

    const merged = mergeBarMastery(local, remote)
    expect(merged['builtin/ode'].lastPlayedAt).toBe(300)
    expect(merged['builtin/ode'].bars[1].both).toEqual({
      bestAccuracy: 95,
      bestTempo: 110,
      bestAccuracyAtFullTempo: 95,
      mastered: true,
      attempts: 5,
      lastPlayedAt: 300,
    })
    expect(merged['builtin/ode'].bars[1].right?.mastered).toBe(true)
    expect(merged['builtin/ode'].bars[2].left?.bestAccuracy).toBe(70)
  })
})

describe('validateUsername', () => {
  it('accepts valid handles and rejects invalid ones', () => {
    expect(validateUsername('piano_hero-99')).toEqual({ valid: true, value: 'piano_hero-99' })
    expect(validateUsername('ab').valid).toBe(false)
    expect(validateUsername('a'.repeat(21)).valid).toBe(false)
    expect(validateUsername('bad name!').valid).toBe(false)
  })

  it('allows custom handles for admins as long as non-empty', () => {
    expect(validateUsername('★', { isAdmin: true })).toEqual({ valid: true, value: '★' })
    expect(validateUsername('Owner Name!', { isAdmin: true })).toEqual({
      valid: true,
      value: 'Owner Name!',
    })
    expect(validateUsername('   ', { isAdmin: true }).valid).toBe(false)
  })
})

describe('stripNullChars', () => {
  it('removes NUL bytes recursively from strings, arrays, and object keys', () => {
    const input: Record<string, unknown> = {
      'track\u0000name': 'Piano\u0000\u0000',
      nested: [{ title: 'Nocturne\u0000 Op.9' }, 42, null],
    }
    expect(stripNullChars(input)).toEqual({
      trackname: 'Piano',
      nested: [{ title: 'Nocturne Op.9' }, 42, null],
    })
  })
})
