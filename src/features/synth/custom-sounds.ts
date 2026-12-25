import { isBrowser } from '@/utils'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import { atom, getDefaultStore } from 'jotai'
import { getAudioContext } from './utils'

export const CUSTOM_SOUND_PREFIX = 'custom:'
const CUSTOM_SOUNDS_STORAGE_KEY = 'leitmotif:custom-sounds:v1'

export interface StoredCustomSound {
  id: string
  name: string
  mimeType: string
  rootNote: number
  bytes: ArrayBuffer
  createdAt: number
}

export interface CustomSoundMeta {
  id: string
  instrumentId: string
  name: string
  mimeType: string
  rootNote: number
  createdAt: number
}

export const customSoundsAtom = atom<CustomSoundMeta[]>([])

const bufferCache = new Map<string, AudioBuffer>()
let hasLoadedCustomSounds = false

export function isCustomSoundId(value: string | number | undefined): value is string {
  return typeof value === 'string' && value.startsWith(CUSTOM_SOUND_PREFIX)
}

export function getCustomSoundRawId(instrumentId: string): string {
  return instrumentId.slice(CUSTOM_SOUND_PREFIX.length)
}

export function makeCustomInstrumentId(id: string): string {
  return `${CUSTOM_SOUND_PREFIX}${id}`
}

function toMeta(item: StoredCustomSound): CustomSoundMeta {
  return {
    id: item.id,
    instrumentId: makeCustomInstrumentId(item.id),
    name: item.name,
    mimeType: item.mimeType,
    rootNote: item.rootNote,
    createdAt: item.createdAt,
  }
}

export async function loadCustomSounds(): Promise<CustomSoundMeta[]> {
  const store = getDefaultStore()
  if (!isBrowser()) return []
  if (hasLoadedCustomSounds) {
    return store.get(customSoundsAtom)
  }
  try {
    const stored = (await idbGet<StoredCustomSound[]>(CUSTOM_SOUNDS_STORAGE_KEY)) ?? []
    hasLoadedCustomSounds = true
    const metas = stored.map(toMeta)
    store.set(customSoundsAtom, metas)
    return metas
  } catch {
    return []
  }
}

const SILENCE_THRESHOLD = 0.004 // ~-48 dB

/**
 * Trims leading silence from a decoded AudioBuffer while keeping ~1ms of lead-in
 * so the attack transient is never clipped. Prevents low (slowed-down) notes from
 * stretching intro silence and feeling unresponsive.
 */
function trimLeadingSilence(audioContext: AudioContext, buffer: AudioBuffer): AudioBuffer {
  const { numberOfChannels, length, sampleRate } = buffer
  if (length === 0) return buffer

  let firstActiveSample = -1
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numberOfChannels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]) > SILENCE_THRESHOLD) {
        firstActiveSample = i
        break
      }
    }
    if (firstActiveSample !== -1) break
  }

  // Entire file is silent or already starts cleanly near frame 0
  if (firstActiveSample <= 0) return buffer

  const padSamples = Math.round(sampleRate * 0.001)
  const startOffset = Math.max(0, firstActiveSample - padSamples)
  if (startOffset === 0 || startOffset >= length) return buffer

  const trimmedLength = length - startOffset
  const trimmed = audioContext.createBuffer(numberOfChannels, trimmedLength, sampleRate)
  for (let ch = 0; ch < numberOfChannels; ch++) {
    trimmed.getChannelData(ch).set(buffer.getChannelData(ch).subarray(startOffset))
  }
  return trimmed
}

export async function saveCustomSound(file: File, rootNote = 60): Promise<CustomSoundMeta> {
  const rawBuffer = await file.arrayBuffer()
  const cleanName = file.name.replace(/\.[a-z0-9]{1,6}$/i, '').trim() || 'Custom Sound'
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const entry: StoredCustomSound = {
    id,
    name: cleanName,
    mimeType: file.type || 'audio/wav',
    rootNote: Math.max(21, Math.min(108, Math.round(rootNote))),
    bytes: rawBuffer,
    createdAt: Date.now(),
  }

  // Validate audio file can actually be decoded before saving
  const audioContext = getAudioContext()
  const decoded = trimLeadingSilence(
    audioContext,
    await audioContext.decodeAudioData(rawBuffer.slice(0)),
  )
  bufferCache.set(id, decoded)

  const existing = (await idbGet<StoredCustomSound[]>(CUSTOM_SOUNDS_STORAGE_KEY)) ?? []
  const next = [entry, ...existing]
  await idbSet(CUSTOM_SOUNDS_STORAGE_KEY, next)
  hasLoadedCustomSounds = true
  getDefaultStore().set(customSoundsAtom, next.map(toMeta))
  return toMeta(entry)
}

export async function updateCustomSoundRootNote(id: string, rootNote: number): Promise<void> {
  const clamped = Math.max(21, Math.min(108, Math.round(rootNote)))
  const existing = (await idbGet<StoredCustomSound[]>(CUSTOM_SOUNDS_STORAGE_KEY)) ?? []
  const next = existing.map((item) => (item.id === id ? { ...item, rootNote: clamped } : item))
  await idbSet(CUSTOM_SOUNDS_STORAGE_KEY, next)
  getDefaultStore().set(customSoundsAtom, next.map(toMeta))
}

export async function deleteCustomSound(id: string): Promise<void> {
  bufferCache.delete(id)
  const existing = (await idbGet<StoredCustomSound[]>(CUSTOM_SOUNDS_STORAGE_KEY)) ?? []
  const next = existing.filter((item) => item.id !== id)
  await idbSet(CUSTOM_SOUNDS_STORAGE_KEY, next)
  getDefaultStore().set(customSoundsAtom, next.map(toMeta))
}

export async function getCustomSoundData(
  id: string,
): Promise<{ buffer: AudioBuffer; rootNote: number; name: string } | null> {
  if (!isBrowser()) return null
  const existing = (await idbGet<StoredCustomSound[]>(CUSTOM_SOUNDS_STORAGE_KEY)) ?? []
  const item = existing.find((s) => s.id === id)
  if (!item) return null

  let buffer = bufferCache.get(id)
  if (!buffer) {
    const audioContext = getAudioContext()
    buffer = trimLeadingSilence(
      audioContext,
      await audioContext.decodeAudioData(item.bytes.slice(0)),
    )
    bufferCache.set(id, buffer)
  }

  return {
    buffer,
    rootNote: item.rootNote,
    name: item.name,
  }
}

export function getCustomSoundDisplayName(instrumentId: string): string {
  const store = getDefaultStore()
  const rawId = getCustomSoundRawId(instrumentId)
  const found = store.get(customSoundsAtom).find((s) => s.id === rawId)
  return found?.name ?? 'Custom Sound'
}
