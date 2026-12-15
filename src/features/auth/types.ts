import type { KeyboardSize } from '@/features/midi'
import type { SongMasteryData } from '@/features/persist/mastery'
import type { SongConfig } from '@/types'

export type UserProfile = {
  id: string
  username: string | null
  avatar_url: string | null
  is_admin: boolean
  created_at: string
  updated_at: string
}

export type DailyStreakData = {
  streak: number
  lastCompletedDate: string | null
  bestAccuracy: number
}

export type GlobalPrefs = {
  theme?: 'dark' | 'light'
  keyboardSize?: KeyboardSize
  muteMidiInput?: boolean
  midiInputVolume?: number
  lastSession?: Record<string, unknown> | null
  dailyStreak?: DailyStreakData | null
}

export type CloudSyncPayload = {
  global_prefs: GlobalPrefs
  song_settings: Record<string, SongConfig>
  bar_mastery: Record<string, SongMasteryData>
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

export const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,20}$/

export function validateUsername(
  raw: string,
  options?: { isAdmin?: boolean },
): { valid: true; value: string } | { valid: false; error: string } {
  const value = raw.trim()
  if (options?.isAdmin) {
    if (value.length === 0) {
      return { valid: false, error: 'Username cannot be empty.' }
    }
    return { valid: true, value }
  }
  if (value.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters.' }
  }
  if (value.length > 20) {
    return { valid: false, error: 'Username must be 20 characters or fewer.' }
  }
  if (!USERNAME_REGEX.test(value)) {
    return { valid: false, error: 'Use only letters, numbers, underscores, or hyphens.' }
  }
  return { valid: true, value }
}
