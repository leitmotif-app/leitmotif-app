import {
  KEYBOARD_PRESETS,
  keyboardSizeAtom,
  midiInputVolumeAtom,
  muteMidiInputAtom,
  type KeyboardSize,
} from '@/features/midi'
import { loadAllSongMastery, replaceAllSongMastery } from '@/features/persist/mastery'
import Storage from '@/features/persist/storage'
import type { SongConfig } from '@/types'
import { isBrowser } from '@/utils'
import { atom, getDefaultStore } from 'jotai'
import { mergeCloudSyncPayload, stripNullChars } from './merge'
import { supabase } from './supabase'
import type { CloudSyncPayload, GlobalPrefs, SyncStatus } from './types'

export const SYNC_DIRTY_EVENT = 'leitmotif-sync-dirty'
export const THEME_CHANGE_EVENT = 'leitmotif-theme-change'
export const DAILY_STREAK_UPDATED_EVENT = 'leitmotif-daily-streak-updated'

export const syncStatusAtom = atom<SyncStatus>('idle')

const PUSH_DEBOUNCE_MS = 1500
let isApplyingRemote = false
let pushTimer: ReturnType<typeof setTimeout> | null = null
let activeUserId: string | null = null
let dirtyListenerAttached = false

export function isApplyingRemoteSync(): boolean {
  return isApplyingRemote
}

export function notifySyncDirty(): void {
  if (!isBrowser() || isApplyingRemote) return
  window.dispatchEvent(new CustomEvent(SYNC_DIRTY_EVENT))
}

export async function collectLocalSyncPayload(): Promise<CloudSyncPayload> {
  const store = getDefaultStore()
  const global_prefs: GlobalPrefs = {}
  const song_settings: Record<string, SongConfig> = {}

  if (isBrowser()) {
    try {
      const savedTheme = localStorage.getItem('leitmotif-theme')
      if (savedTheme === 'dark' || savedTheme === 'light') {
        global_prefs.theme = savedTheme
      }
      global_prefs.keyboardSize = store.get(keyboardSizeAtom)
      global_prefs.muteMidiInput = store.get(muteMidiInputAtom)
      global_prefs.midiInputVolume = store.get(midiInputVolumeAtom)

      const rawSession = localStorage.getItem('leitmotif-last-session')
      if (rawSession) {
        try {
          global_prefs.lastSession = JSON.parse(rawSession)
        } catch {}
      }

      const rawDaily = localStorage.getItem('leitmotif-daily-challenge')
      if (rawDaily) {
        try {
          global_prefs.dailyStreak = JSON.parse(rawDaily)
        } catch {}
      }

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key || !key.endsWith('/settings')) continue
        const val = Storage.get<SongConfig>(key)
        if (val && typeof val === 'object') {
          song_settings[key] = val
        }
      }
    } catch (err) {
      console.error('Failed to collect local settings for sync', err)
    }
  }

  const bar_mastery = await loadAllSongMastery()
  return { global_prefs, song_settings, bar_mastery }
}

export async function applyMergedSyncPayload(payload: CloudSyncPayload): Promise<void> {
  if (!isBrowser()) return
  const store = getDefaultStore()
  isApplyingRemote = true
  try {
    const { global_prefs, song_settings, bar_mastery } = payload

    if (global_prefs.theme === 'dark' || global_prefs.theme === 'light') {
      try {
        localStorage.setItem('leitmotif-theme', global_prefs.theme)
      } catch {}
      document.documentElement.dataset.theme = global_prefs.theme
      window.dispatchEvent(
        new CustomEvent(THEME_CHANGE_EVENT, { detail: { theme: global_prefs.theme } }),
      )
    }

    if (
      typeof global_prefs.keyboardSize === 'number' &&
      KEYBOARD_PRESETS.some((p) => p.size === global_prefs.keyboardSize)
    ) {
      const size = global_prefs.keyboardSize as KeyboardSize
      store.set(keyboardSizeAtom, size)
      try {
        localStorage.setItem('sightread:keyboard-size', String(size))
      } catch {}
    }

    if (typeof global_prefs.muteMidiInput === 'boolean') {
      store.set(muteMidiInputAtom, global_prefs.muteMidiInput)
      try {
        localStorage.setItem('sightread:mute-midi-input', String(global_prefs.muteMidiInput))
      } catch {}
    }

    if (
      typeof global_prefs.midiInputVolume === 'number' &&
      Number.isFinite(global_prefs.midiInputVolume)
    ) {
      const clamped = Math.max(0, Math.min(1, global_prefs.midiInputVolume))
      store.set(midiInputVolumeAtom, clamped)
      try {
        localStorage.setItem('sightread:midi-input-volume', String(clamped))
      } catch {}
    }

    if (global_prefs.lastSession !== undefined && global_prefs.lastSession !== null) {
      try {
        localStorage.setItem('leitmotif-last-session', JSON.stringify(global_prefs.lastSession))
      } catch {}
    }

    if (global_prefs.dailyStreak) {
      try {
        localStorage.setItem('leitmotif-daily-challenge', JSON.stringify(global_prefs.dailyStreak))
        window.dispatchEvent(new CustomEvent(DAILY_STREAK_UPDATED_EVENT))
      } catch {}
    }

    for (const [key, config] of Object.entries(song_settings)) {
      if (key.endsWith('/settings') && config && typeof config === 'object') {
        Storage.set(key, config)
      }
    }

    await replaceAllSongMastery(bar_mastery)
  } finally {
    isApplyingRemote = false
  }
}

async function pushPayloadToCloud(userId: string, payload: CloudSyncPayload): Promise<boolean> {
  if (!supabase) return false
  const clean = stripNullChars(payload)
  const { error } = await supabase.from('user_sync_data').upsert(
    {
      user_id: userId,
      global_prefs: clean.global_prefs,
      song_settings: clean.song_settings,
      bar_mastery: clean.bar_mastery,
    },
    { onConflict: 'user_id' },
  )
  if (error) {
    console.error('Failed to push sync data to Supabase', error)
    return false
  }
  return true
}

export async function syncOnSignIn(userId: string): Promise<void> {
  if (!supabase) return
  const store = getDefaultStore()
  store.set(syncStatusAtom, 'syncing')
  try {
    const [{ data: remote, error }, local] = await Promise.all([
      supabase
        .from('user_sync_data')
        .select('global_prefs, song_settings, bar_mastery')
        .eq('user_id', userId)
        .maybeSingle(),
      collectLocalSyncPayload(),
    ])

    if (error) {
      console.error('Failed to fetch cloud sync data', error)
      store.set(syncStatusAtom, 'error')
      return
    }

    const merged = mergeCloudSyncPayload(local, remote as Partial<CloudSyncPayload> | null)
    await applyMergedSyncPayload(merged)
    const ok = await pushPayloadToCloud(userId, merged)
    store.set(syncStatusAtom, ok ? 'synced' : 'error')
  } catch (err) {
    console.error('Sync on sign-in failed', err)
    store.set(syncStatusAtom, 'error')
  }
}

function handleDirtyEvent() {
  if (!activeUserId || isApplyingRemote) return
  if (pushTimer) clearTimeout(pushTimer)
  const uid = activeUserId
  pushTimer = setTimeout(async () => {
    pushTimer = null
    if (!activeUserId || activeUserId !== uid) return
    const store = getDefaultStore()
    store.set(syncStatusAtom, 'syncing')
    try {
      const payload = await collectLocalSyncPayload()
      const ok = await pushPayloadToCloud(uid, payload)
      store.set(syncStatusAtom, ok ? 'synced' : 'error')
    } catch (err) {
      console.error('Debounced cloud push failed', err)
      store.set(syncStatusAtom, 'error')
    }
  }, PUSH_DEBOUNCE_MS)
}

export function startSyncListener(userId: string): void {
  activeUserId = userId
  if (!isBrowser() || dirtyListenerAttached) return
  window.addEventListener(SYNC_DIRTY_EVENT, handleDirtyEvent)
  dirtyListenerAttached = true
}

export function stopSyncListener(): void {
  activeUserId = null
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  if (isBrowser() && dirtyListenerAttached) {
    window.removeEventListener(SYNC_DIRTY_EVENT, handleDirtyEvent)
    dirtyListenerAttached = false
  }
  getDefaultStore().set(syncStatusAtom, 'idle')
}
