import * as idb from 'idb-keyval'
import * as jotai from 'jotai'

export interface SongPlaylist {
  id: string
  name: string
  songIds: string[]
  createdAt: number
}

const PLAYLISTS_KEY = 'leitmotif:playlists:v1'
const store = jotai.getDefaultStore()

export const playlistsAtom = jotai.atom<SongPlaylist[]>([])

async function readPlaylistsRaw(): Promise<SongPlaylist[]> {
  if (typeof globalThis.window === 'undefined') return []
  try {
    const raw = (await idb.get(PLAYLISTS_KEY)) as SongPlaylist[] | undefined
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

async function writePlaylists(list: SongPlaylist[]): Promise<void> {
  await idb.set(PLAYLISTS_KEY, list)
  store.set(playlistsAtom, list)
}

export async function loadPlaylists(): Promise<SongPlaylist[]> {
  const list = await readPlaylistsRaw()
  store.set(playlistsAtom, list)
  return list
}

export async function createPlaylist(
  name: string,
  initialSongIds: string[] = [],
): Promise<SongPlaylist> {
  const existing = await readPlaylistsRaw()
  const trimmed = name.trim() || `Playlist ${existing.length + 1}`
  const playlist: SongPlaylist = {
    id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: trimmed,
    songIds: Array.from(new Set(initialSongIds)),
    createdAt: Date.now(),
  }
  const nextList = [...existing, playlist]
  await writePlaylists(nextList)
  return playlist
}

export async function renamePlaylist(id: string, name: string): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) return
  const existing = await readPlaylistsRaw()
  const nextList = existing.map((pl) => (pl.id === id ? { ...pl, name: trimmed } : pl))
  await writePlaylists(nextList)
}

export async function deletePlaylist(id: string): Promise<void> {
  const existing = await readPlaylistsRaw()
  const nextList = existing.filter((pl) => pl.id !== id)
  await writePlaylists(nextList)
}

export async function toggleSongInPlaylist(playlistId: string, songId: string): Promise<boolean> {
  const existing = await readPlaylistsRaw()
  let added = false
  const nextList = existing.map((pl) => {
    if (pl.id !== playlistId) return pl
    const exists = pl.songIds.includes(songId)
    added = !exists
    return {
      ...pl,
      songIds: exists ? pl.songIds.filter((id) => id !== songId) : [...pl.songIds, songId],
    }
  })
  await writePlaylists(nextList)
  return added
}

export async function removeSongFromAllPlaylists(songId: string): Promise<void> {
  const existing = await readPlaylistsRaw()
  let changed = false
  const nextList = existing.map((pl) => {
    if (!pl.songIds.includes(songId)) return pl
    changed = true
    return { ...pl, songIds: pl.songIds.filter((id) => id !== songId) }
  })
  if (changed) {
    await writePlaylists(nextList)
  }
}
