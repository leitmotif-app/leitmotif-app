import { parseMidi } from '@/features/parsers'
import { InstrumentName } from '@/features/synth'
import { isBrowser } from '@/utils'
import * as idb from 'idb-keyval'
import { atom, getDefaultStore } from 'jotai'

const RECORDINGS_KEY = 'leitmotif:freeplay-recordings:v1'

export interface StoredRecording {
  id: string
  title: string
  bytes: Uint8Array
  duration: number
  noteCount: number
  instrument: InstrumentName
  createdAt: number
}

export const recordingsAtom = atom<StoredRecording[]>([])

const store = getDefaultStore()

async function persistList(list: StoredRecording[]) {
  store.set(recordingsAtom, list)
  if (isBrowser()) {
    try {
      await idb.set(RECORDINGS_KEY, list)
    } catch (err) {
      console.error('Failed to persist recordings to IndexedDB', err)
    }
  }
}

export async function loadRecordings(): Promise<StoredRecording[]> {
  if (!isBrowser()) return []
  try {
    const stored = (await idb.get<StoredRecording[]>(RECORDINGS_KEY)) ?? []
    const sorted = [...stored].sort((a, b) => b.createdAt - a.createdAt)
    store.set(recordingsAtom, sorted)
    return sorted
  } catch (err) {
    console.error('Failed to load recordings from IndexedDB', err)
    return []
  }
}

export async function getRecordingById(id: string): Promise<StoredRecording | undefined> {
  const inMemory = store.get(recordingsAtom).find((r) => r.id === id)
  if (inMemory) return inMemory
  const loaded = await loadRecordings()
  return loaded.find((r) => r.id === id)
}

export async function saveRecording(input: {
  title: string
  bytes: Uint8Array
  instrument: InstrumentName
}): Promise<StoredRecording> {
  const existing = await loadRecordings()
  const parsed = parseMidi(input.bytes)
  const item: StoredRecording = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim() || 'Untitled Recording',
    bytes: input.bytes,
    duration: parsed.duration,
    noteCount: parsed.notes.length,
    instrument: input.instrument,
    createdAt: Date.now(),
  }
  const next = [item, ...existing]
  await persistList(next)
  return item
}

export async function renameRecording(id: string, title: string): Promise<void> {
  const clean = title.trim()
  if (!clean) return
  const existing = await loadRecordings()
  const next = existing.map((r) => (r.id === id ? { ...r, title: clean } : r))
  await persistList(next)
}

export async function deleteRecording(id: string): Promise<void> {
  const existing = await loadRecordings()
  const next = existing.filter((r) => r.id !== id)
  await persistList(next)
}
