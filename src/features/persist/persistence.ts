import type { Song, SongConfig, SongMetadata } from '@/types'
import * as idb from 'idb-keyval'
import * as jotai from 'jotai'
import { isSupportedSongFile, parseSongFile } from '../parsers'
import * as storageKeys from './constants'
import Storage from './storage'

interface LocalDir {
  id: string
  addedAt: number
  handle: FileSystemDirectoryHandle
}

// Clean up deprecated localStorage keys
if (globalThis.localStorage?.length > 0) {
  for (const key of storageKeys.DEPRECATED_LOCAL_STORAGE_KEYS) {
    localStorage.removeItem(key)
  }
}

type LocalDirKey = string

export const localDirsAtom = jotai.atom<LocalDir[]>([])
export const requiresPermissionAtom = jotai.atom<boolean>(false)
export const localSongsAtom = jotai.atom<Map<string, SongMetadata[]>>(new Map())
export const isInitializedAtom = jotai.atom<boolean>(false)

const store = jotai.getDefaultStore()

export async function initialize() {
  if (store.get(isInitializedAtom)) {
    return Promise.resolve()
  }
  if (typeof globalThis.window === 'undefined') {
    store.set(isInitializedAtom, true)
    return Promise.resolve()
  }
  try {
    const dirs: LocalDir[] = (await idb.get(storageKeys.OBSERVED_DIRECTORIES)) ?? []
    store.set(localDirsAtom, dirs)
    const uploaded: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
    if (uploaded.length > 0) {
      syncUploadedSongsAtom(uploaded)
    }
    const hasPermission = await Promise.all(dirs.map((dir) => checkPermission(dir.handle)))
    if (!hasPermission.every((p) => p)) {
      store.set(requiresPermissionAtom, true)
      return
    }
    await scanFolders()
  } catch (e) {
    console.error('persistence init failed', e)
  } finally {
    store.set(isInitializedAtom, true)
  }
}

async function checkPermission(handle: FileSystemDirectoryHandle) {
  const permission = await handle.queryPermission({ mode: 'read' })
  return permission === 'granted'
}

// Check if File System Access API is supported
export function isFileSystemAccessSupported(): boolean {
  return 'showDirectoryPicker' in window
}

export async function addFolder(): Promise<void> {
  if (!isFileSystemAccessSupported()) {
    throw new Error('File System Access API is not supported in this browser')
  }
  await initialize()

  try {
    const newHandle = await window.showDirectoryPicker({
      mode: 'read',
      startIn: 'music',
    })

    // Add directory if it isn't already in the set
    const dirs = store.get(localDirsAtom)
    const alreadyExists = (
      await Promise.all(dirs.map((d) => d.handle.isSameEntry(newHandle)))
    ).find((d) => d)
    if (!alreadyExists) {
      dirs.push({ id: crypto.randomUUID(), handle: newHandle, addedAt: Date.now() })
      store.set(localDirsAtom, dirs)
      await idb.set(storageKeys.OBSERVED_DIRECTORIES, dirs)
      await scanFolders()
    }

    return
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      return
    }
    throw error
  }
}

export const isScanningAtom = jotai.atom<false | Promise<void>>(false)

export async function scanFolders() {
  const inProgressScan = store.get(isScanningAtom)
  if (inProgressScan !== false) {
    await inProgressScan
    return
  }
  const { resolve, reject, promise } = Promise.withResolvers()
  store.set(isScanningAtom, promise as Promise<void>)
  try {
    let songs = new Map()
    const dirs = store.get(localDirsAtom)
    if (store.get(requiresPermissionAtom)) {
      for (const dir of dirs) {
        const didGrant = (await dir.handle.requestPermission({ mode: 'read' })) === 'granted'
        if (!didGrant) {
          console.warn('Permission not granted for', dir.handle.name)
          return
        }
      }
      store.set(requiresPermissionAtom, false)
    }
    for (const dir of dirs) {
      const dirSongs = await scanFolder(dir)
      songs.set(dir.id, dirSongs)
    }
    const uploaded: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
    if (uploaded.length > 0) {
      songs.set(UPLOADED_DIR_ID, uploaded.map(toUploadedSongMeta))
    }
    store.set(localSongsAtom, songs)
    resolve(undefined)
  } catch (error) {
    reject(new Error('Error scanning folders:', { cause: error }))
  } finally {
    store.set(isScanningAtom, false)
  }
}

function isSupportedLocalFile(file: File): boolean {
  return file.type === 'audio/midi' || file.type === 'audio/mid' || isSupportedSongFile(file.name)
}

const UPLOADED_FILES_KEY = 'sightread:uploaded-files:v1'
const UPLOADED_DIR_ID = '__uploaded__'

type StoredUploadedFile = {
  id: string
  name: string
  title?: string
  bytes: Uint8Array
  duration: number
  lastModified: number
}

function toUploadedSongMeta(f: StoredUploadedFile): SongMetadata {
  return {
    id: f.id,
    title: f.title?.trim() || f.name.replace(/\.[^.]+$/, ''),
    file: f.name,
    source: 'local' as const,
    difficulty: 0,
    duration: f.duration,
    lastModified: f.lastModified,
  }
}

export async function importMusicFiles(files: FileList | File[]): Promise<SongMetadata[]> {
  await initialize()
  const existing: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
  const byName = new Map(existing.map((f) => [f.name, f]))
  const addedMeta: SongMetadata[] = []

  for (const file of Array.from(files)) {
    if (!isSupportedLocalFile(file)) continue
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const parsed = await parseSongFile(file.name, bytes)
      const id = `${UPLOADED_DIR_ID}/${file.name}`
      const prev = byName.get(file.name)
      const entry: StoredUploadedFile = {
        id,
        name: file.name,
        title: prev?.title,
        bytes,
        duration: parsed.duration,
        lastModified: file.lastModified || Date.now(),
      }
      byName.set(file.name, entry)
      addedMeta.push(toUploadedSongMeta(entry))
    } catch (err) {
      console.error(`Error importing music file ${file.name}:`, err)
    }
  }

  const nextList = Array.from(byName.values())
  await idb.set(UPLOADED_FILES_KEY, nextList)
  syncUploadedSongsAtom(nextList)
  return addedMeta
}

function syncUploadedSongsAtom(list: StoredUploadedFile[]) {
  const nextMap = new Map(store.get(localSongsAtom))
  if (list.length === 0) {
    nextMap.delete(UPLOADED_DIR_ID)
  } else {
    nextMap.set(UPLOADED_DIR_ID, list.map(toUploadedSongMeta))
  }
  store.set(localSongsAtom, nextMap)
}

export function isUploadedSongId(id: string): boolean {
  return id.startsWith(`${UPLOADED_DIR_ID}/`)
}

export async function renameUploadedSong(id: string, nextTitle: string): Promise<void> {
  if (!isUploadedSongId(id)) return
  await initialize()
  const trimmed = nextTitle.trim()
  if (!trimmed) return
  const existing: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
  const nextList = existing.map((f) => (f.id === id ? { ...f, title: trimmed } : f))
  await idb.set(UPLOADED_FILES_KEY, nextList)
  syncUploadedSongsAtom(nextList)
}

export async function deleteUploadedSong(id: string): Promise<void> {
  if (!isUploadedSongId(id)) return
  await initialize()
  const existing: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
  const nextList = existing.filter((f) => f.id !== id)
  await idb.set(UPLOADED_FILES_KEY, nextList)
  syncUploadedSongsAtom(nextList)
}

export async function getUploadedSongFile(
  id: string,
): Promise<{ name: string; bytes: Uint8Array } | undefined> {
  if (!isUploadedSongId(id)) return undefined
  const list: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
  const match = list.find((f) => f.id === id)
  return match ? { name: match.name, bytes: new Uint8Array(match.bytes) } : undefined
}

export async function getAllUploadedSongFiles(): Promise<
  Array<{ id: string; name: string; title: string; bytes: Uint8Array }>
> {
  await initialize()
  const list: StoredUploadedFile[] = (await idb.get(UPLOADED_FILES_KEY)) ?? []
  return list.map((f) => ({
    id: f.id,
    name: f.name,
    title: f.title ?? f.name,
    bytes: new Uint8Array(f.bytes),
  }))
}

export async function getSongHandle(id: string): Promise<FileSystemFileHandle | undefined> {
  await initialize()
  const [dirId, basename] = id.split('/')

  const dir = store.get(localDirsAtom).find((d) => d.id === dirId)
  if (!dir) {
    console.error('Missing expected directory handle')
    return
  }

  const localSongs = store.get(localSongsAtom)
  const dirSongs = localSongs.get(dir?.id)
  return dirSongs?.find((s) => s.handle?.name === basename)?.handle
}
initialize()

async function scanFolder(dir: LocalDir): Promise<SongMetadata[]> {
  const songs: SongMetadata[] = []

  try {
    for await (const [name, handle] of dir.handle.entries()) {
      if (handle.kind === 'file') {
        const fileHandle = handle as FileSystemFileHandle
        const file = await fileHandle.getFile()

        try {
          if (isSupportedLocalFile(file)) {
            const title = name.replace(/\.[^.]+$/, '')
            const id = name

            let buffer = await file.arrayBuffer()
            let bytes = new Uint8Array(buffer)
            let duration = (await parseSongFile(name, bytes)).duration
            const songMetadata: SongMetadata = {
              id: dir.id + '/' + name,
              title,
              file: id,
              source: 'local',
              difficulty: 0,
              duration,
              handle: fileHandle,
            }

            songs.push(songMetadata)
          }
        } catch (error) {
          console.error(`Error parsing music file ${name}:`, error)
        }
      }
    }
  } catch (error) {
    console.error('Error scanning folder:', error)
    throw new Error(`Failed to scan folder: ${(error as Error).message}`)
  }

  return songs
}

export function removeFolder(id: string) {
  const dirs = store.get(localDirsAtom).filter((d) => d.id !== id)
  store.set(localDirsAtom, dirs)
  idb.set(storageKeys.OBSERVED_DIRECTORIES, dirs)
  scanFolders()
}

export function hasUploadedSong(id: string): Song | null {
  return Storage.get<Song>(id)
}

export function getPersistedSongSettings(file: string) {
  return Storage.get<SongConfig>(`${file}/settings`)
}

export function setPersistedSongSettings(file: string, config: SongConfig) {
  return Storage.set(`${file}/settings`, config)
}
