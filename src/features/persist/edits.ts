import type { Song } from '@/types'
import { isBrowser } from '@/utils'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import { atom, getDefaultStore } from 'jotai'

export type NoteEdit = {
  midiNote?: number
  track?: number
  deleted?: boolean
  finger?: 1 | 2 | 3 | 4 | 5 | null
}

export type SongEdits = Record<number, NoteEdit>

const EDITS_STORAGE_KEY = 'sightread:song-edits:v1'

export const songEditsMapAtom = atom<Record<string, SongEdits>>({})
let hasLoadedEditsFromIdb = false

export function applySongEdits(song: Song, edits: SongEdits | undefined): Song {
  if (!edits || Object.keys(edits).length === 0) {
    return song
  }

  const nextNotes = song.notes
    .map((note, idx) => {
      const edit = edits[idx]
      if (!edit) return note
      if (edit.deleted) return null
      return {
        ...note,
        sourceIndex: note.sourceIndex ?? idx,
        midiNote:
          edit.midiNote !== undefined ? Math.max(21, Math.min(108, edit.midiNote)) : note.midiNote,
        track: edit.track !== undefined ? edit.track : note.track,
        finger: edit.finger !== undefined ? (edit.finger ?? undefined) : note.finger,
      }
    })
    .filter((n): n is NonNullable<typeof n> => n !== null)

  return {
    ...song,
    notes: nextNotes,
    items: [...song.measures, ...nextNotes].sort((a, b) => a.time - b.time),
  }
}

export async function loadAllSongEdits(): Promise<Record<string, SongEdits>> {
  const store = getDefaultStore()
  if (!isBrowser() || hasLoadedEditsFromIdb) {
    return store.get(songEditsMapAtom)
  }
  try {
    const stored = await idbGet<Record<string, SongEdits>>(EDITS_STORAGE_KEY)
    hasLoadedEditsFromIdb = true
    if (stored && typeof stored === 'object') {
      store.set(songEditsMapAtom, stored)
      return stored
    }
  } catch (err) {
    console.error('Failed to load song edits from IndexedDB', err)
  }
  return store.get(songEditsMapAtom)
}

export async function saveSongNoteEdit(
  songId: string,
  noteIndex: number,
  patch: NoteEdit,
): Promise<SongEdits> {
  const store = getDefaultStore()
  if (isBrowser() && !hasLoadedEditsFromIdb) {
    await loadAllSongEdits()
  }
  const currentMap = store.get(songEditsMapAtom)
  const prevSongEdits = currentMap[songId] ?? {}
  const nextSongEdits: SongEdits = {
    ...prevSongEdits,
    [noteIndex]: {
      ...prevSongEdits[noteIndex],
      ...patch,
    },
  }
  const nextMap = { ...currentMap, [songId]: nextSongEdits }
  store.set(songEditsMapAtom, nextMap)

  if (isBrowser()) {
    try {
      await idbSet(EDITS_STORAGE_KEY, nextMap)
    } catch (err) {
      console.error('Failed to save song edits to IndexedDB', err)
    }
  }
  return nextSongEdits
}

export async function clearSongEdits(songId: string): Promise<void> {
  const store = getDefaultStore()
  const currentMap = store.get(songEditsMapAtom)
  if (!(songId in currentMap)) return
  const nextMap = { ...currentMap }
  delete nextMap[songId]
  store.set(songEditsMapAtom, nextMap)

  if (isBrowser()) {
    try {
      await idbSet(EDITS_STORAGE_KEY, nextMap)
    } catch (err) {
      console.error('Failed to clear song edits in IndexedDB', err)
    }
  }
}
