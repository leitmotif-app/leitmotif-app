import { isBrowser } from '@/utils'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import { atom, getDefaultStore } from 'jotai'

export const MASTERY_ACCURACY_THRESHOLD = 90
export const MASTERY_TEMPO_THRESHOLD = 100

export type PracticeHand = 'both' | 'left' | 'right'

export type BarHandStats = {
  bestAccuracy: number
  bestTempo: number
  bestAccuracyAtFullTempo: number
  mastered: boolean
  attempts: number
  lastPlayedAt: number
}

export type BarMasteryRecord = {
  both?: BarHandStats
  left?: BarHandStats
  right?: BarHandStats
}

export type SongMasteryData = {
  songId: string
  totalBars: number
  lastPlayedAt: number
  bars: Record<number, BarMasteryRecord>
}

export type SongMasterySummary = {
  masteredCount: number
  totalBars: number
  percent: number
}

const MASTERY_STORAGE_KEY = 'sightread:bar-mastery:v1'

export const masteryMapAtom = atom<Record<string, SongMasteryData>>({})
let hasLoadedFromIdb = false

export function mergeBarResult(
  existing: SongMasteryData | undefined,
  input: {
    songId: string
    totalBars: number
    measureNumber: number
    hand: PracticeHand
    accuracy: number
    tempoPercent: number
    timestamp?: number
  },
): { data: SongMasteryData; mastered: boolean; newlyMastered: boolean } {
  const now = input.timestamp ?? Date.now()
  const accuracy = Math.max(0, Math.min(100, Math.round(input.accuracy)))
  const tempoPercent = Math.max(1, Math.round(input.tempoPercent))
  const atFullTempo = tempoPercent >= MASTERY_TEMPO_THRESHOLD

  const prevSong: SongMasteryData = existing ?? {
    songId: input.songId,
    totalBars: input.totalBars,
    lastPlayedAt: now,
    bars: {},
  }

  const prevBar: BarMasteryRecord = prevSong.bars[input.measureNumber] ?? {}
  const prevHand = prevBar[input.hand]
  const wasMastered = prevHand?.mastered ?? false

  const bestAccuracy = Math.max(prevHand?.bestAccuracy ?? 0, accuracy)
  const bestTempo = Math.max(prevHand?.bestTempo ?? 0, tempoPercent)
  const bestAccuracyAtFullTempo = Math.max(
    prevHand?.bestAccuracyAtFullTempo ?? 0,
    atFullTempo ? accuracy : 0,
  )
  const mastered = wasMastered || bestAccuracyAtFullTempo >= MASTERY_ACCURACY_THRESHOLD
  const newlyMastered = !wasMastered && mastered

  const nextHand: BarHandStats = {
    bestAccuracy,
    bestTempo,
    bestAccuracyAtFullTempo,
    mastered,
    attempts: (prevHand?.attempts ?? 0) + 1,
    lastPlayedAt: now,
  }

  const nextSong: SongMasteryData = {
    ...prevSong,
    totalBars: Math.max(prevSong.totalBars, input.totalBars),
    lastPlayedAt: now,
    bars: {
      ...prevSong.bars,
      [input.measureNumber]: {
        ...prevBar,
        [input.hand]: nextHand,
      },
    },
  }

  return { data: nextSong, mastered, newlyMastered }
}

export function computeSongMasterySummary(
  data: SongMasteryData | undefined,
  totalBars: number,
  hand: PracticeHand = 'both',
): SongMasterySummary {
  const barsTotal = Math.max(0, totalBars || data?.totalBars || 0)
  if (!data || barsTotal === 0) {
    return { masteredCount: 0, totalBars: barsTotal, percent: 0 }
  }

  let masteredCount = 0
  for (const bar of Object.values(data.bars)) {
    if (bar[hand]?.mastered) {
      masteredCount++
    }
  }
  masteredCount = Math.min(masteredCount, barsTotal)
  const percent = Math.round((masteredCount / barsTotal) * 100)
  return { masteredCount, totalBars: barsTotal, percent }
}

export async function loadAllSongMastery(): Promise<Record<string, SongMasteryData>> {
  const store = getDefaultStore()
  if (!isBrowser()) {
    return store.get(masteryMapAtom)
  }
  if (hasLoadedFromIdb) {
    return store.get(masteryMapAtom)
  }
  try {
    const stored = await idbGet<Record<string, SongMasteryData>>(MASTERY_STORAGE_KEY)
    hasLoadedFromIdb = true
    if (stored && typeof stored === 'object') {
      store.set(masteryMapAtom, stored)
      return stored
    }
  } catch (err) {
    console.error('Failed to load bar mastery from IndexedDB', err)
  }
  return store.get(masteryMapAtom)
}

export async function removeSongMastery(songId: string): Promise<void> {
  const store = getDefaultStore()
  const current = store.get(masteryMapAtom)
  if (!(songId in current)) return
  const next = { ...current }
  delete next[songId]
  store.set(masteryMapAtom, next)
  if (!isBrowser()) return
  try {
    await idbSet(MASTERY_STORAGE_KEY, next)
    window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
  } catch (err) {
    console.error('Failed to remove bar mastery from IndexedDB', err)
  }
}

export async function replaceAllSongMastery(next: Record<string, SongMasteryData>): Promise<void> {
  const store = getDefaultStore()
  hasLoadedFromIdb = true
  store.set(masteryMapAtom, next)
  if (!isBrowser()) return
  try {
    await idbSet(MASTERY_STORAGE_KEY, next)
  } catch (err) {
    console.error('Failed to replace bar mastery in IndexedDB', err)
  }
}

export async function recordBarMasteryResult(input: {
  songId: string
  totalBars: number
  measureNumber: number
  hand: PracticeHand
  accuracy: number
  tempoPercent: number
}): Promise<{ data: SongMasteryData; mastered: boolean; newlyMastered: boolean }> {
  const store = getDefaultStore()
  if (isBrowser() && !hasLoadedFromIdb) {
    await loadAllSongMastery()
  }
  const currentMap = store.get(masteryMapAtom)
  const merged = mergeBarResult(currentMap[input.songId], input)
  const nextMap = {
    ...currentMap,
    [input.songId]: merged.data,
  }
  store.set(masteryMapAtom, nextMap)

  if (isBrowser()) {
    try {
      await idbSet(MASTERY_STORAGE_KEY, nextMap)
      window.dispatchEvent(new CustomEvent('leitmotif-sync-dirty'))
    } catch (err) {
      console.error('Failed to save bar mastery to IndexedDB', err)
    }
  }

  return merged
}
