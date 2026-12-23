import type {
  BarHandStats,
  BarMasteryRecord,
  PracticeHand,
  SongMasteryData,
} from '@/features/persist/mastery'
import type { SongConfig } from '@/types'
import type { CloudSyncPayload, GlobalPrefs } from './types'

const PRACTICE_HANDS: PracticeHand[] = ['both', 'left', 'right']

/**
 * Cloud wins for global prefs when present; local fills any unset fields.
 */
export function mergeGlobalPrefs(local: GlobalPrefs, remote?: GlobalPrefs | null): GlobalPrefs {
  if (!remote) return { ...local }
  const merged: GlobalPrefs = { ...local }
  if (remote.theme === 'dark' || remote.theme === 'light') {
    merged.theme = remote.theme
  }
  if (typeof remote.keyboardSize === 'number') {
    merged.keyboardSize = remote.keyboardSize
  }
  if (typeof remote.muteMidiInput === 'boolean') {
    merged.muteMidiInput = remote.muteMidiInput
  }
  if (typeof remote.midiInputVolume === 'number' && Number.isFinite(remote.midiInputVolume)) {
    merged.midiInputVolume = Math.max(0, Math.min(1, remote.midiInputVolume))
  }
  if (remote.lastSession !== undefined && remote.lastSession !== null) {
    merged.lastSession = remote.lastSession
  }
  if (remote.dailyStreak) {
    const l = local.dailyStreak
    const r = remote.dailyStreak
    if (!l || (r.lastCompletedDate ?? '') > (l.lastCompletedDate ?? '')) {
      merged.dailyStreak = r
    } else if ((r.lastCompletedDate ?? '') === (l.lastCompletedDate ?? '')) {
      merged.dailyStreak = {
        streak: Math.max(l.streak, r.streak),
        lastCompletedDate: r.lastCompletedDate ?? l.lastCompletedDate,
        bestAccuracy: Math.max(l.bestAccuracy, r.bestAccuracy),
      }
    }
  }
  return merged
}

/**
 * Merges per-song settings: preserves local-only songs, cloud wins on shared song keys.
 */
export function mergeSongSettings(
  local: Record<string, SongConfig>,
  remote?: Record<string, SongConfig> | null,
): Record<string, SongConfig> {
  if (!remote) return { ...local }
  return { ...local, ...remote }
}

function mergeBarHandStats(
  a: BarHandStats | undefined,
  b: BarHandStats | undefined,
): BarHandStats | undefined {
  if (!a) return b ? { ...b } : undefined
  if (!b) return { ...a }
  return {
    bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy),
    bestTempo: Math.max(a.bestTempo, b.bestTempo),
    bestAccuracyAtFullTempo: Math.max(a.bestAccuracyAtFullTempo, b.bestAccuracyAtFullTempo),
    mastered: a.mastered || b.mastered,
    attempts: Math.max(a.attempts, b.attempts),
    lastPlayedAt: Math.max(a.lastPlayedAt, b.lastPlayedAt),
  }
}

function mergeSongMastery(local: SongMasteryData, remote: SongMasteryData): SongMasteryData {
  const barKeys = new Set([
    ...Object.keys(local.bars).map(Number),
    ...Object.keys(remote.bars).map(Number),
  ])
  const bars: Record<number, BarMasteryRecord> = {}

  for (const measure of barKeys) {
    const localBar = local.bars[measure]
    const remoteBar = remote.bars[measure]
    const mergedBar: BarMasteryRecord = {}
    for (const hand of PRACTICE_HANDS) {
      const mergedHand = mergeBarHandStats(localBar?.[hand], remoteBar?.[hand])
      if (mergedHand) {
        mergedBar[hand] = mergedHand
      }
    }
    bars[measure] = mergedBar
  }

  return {
    songId: local.songId || remote.songId,
    totalBars: Math.max(local.totalBars, remote.totalBars),
    lastPlayedAt: Math.max(local.lastPlayedAt, remote.lastPlayedAt),
    bars,
  }
}

/**
 * Smart merge for bar mastery: keeps higher accuracy, tempo, attempts, and preserves mastered=true.
 */
export function mergeBarMastery(
  local: Record<string, SongMasteryData>,
  remote?: Record<string, SongMasteryData> | null,
): Record<string, SongMasteryData> {
  if (!remote) return { ...local }
  const songIds = new Set([...Object.keys(local), ...Object.keys(remote)])
  const merged: Record<string, SongMasteryData> = {}

  for (const songId of songIds) {
    const l = local[songId]
    const r = remote[songId]
    if (l && r) {
      merged[songId] = mergeSongMastery(l, r)
    } else if (l) {
      merged[songId] = l
    } else if (r) {
      merged[songId] = r
    }
  }

  return merged
}

export function mergeCloudSyncPayload(
  local: CloudSyncPayload,
  remote?: Partial<CloudSyncPayload> | null,
): CloudSyncPayload {
  return {
    global_prefs: mergeGlobalPrefs(local.global_prefs, remote?.global_prefs),
    song_settings: mergeSongSettings(local.song_settings, remote?.song_settings),
    bar_mastery: mergeBarMastery(local.bar_mastery, remote?.bar_mastery),
  }
}

/**
 * Recursively strips NUL (\u0000) characters from strings and object keys so
 * Postgres jsonb never rejects payloads containing MIDI metadata NUL bytes.
 */
export function stripNullChars<T>(value: T): T {
  if (typeof value === 'string') {
    return value.replace(/\u0000/g, '') as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripNullChars(item)) as T
  }
  if (value && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      cleaned[k.replace(/\u0000/g, '')] = stripNullChars(v)
    }
    return cleaned as T
  }
  return value
}
