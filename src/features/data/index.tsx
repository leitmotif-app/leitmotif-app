import { parseMidi, parseSongFile } from '@/features/parsers'
import { getRecordingById } from '@/features/persist/recordings'
import { Song, SongSource } from '@/types'
import { base64ToBytes } from '@/utils'
import type { SWRResponse } from 'swr'
import useSWRImmutable from 'swr/immutable'
import * as persistence from '../persist/persistence'

async function handleSong(filename: string, response: Response): Promise<Song> {
  return response.arrayBuffer().then((buf) => parseSongFile(filename, new Uint8Array(buf)))
}

function getBuiltinSongUrl(id: string) {
  return `/music/songs/${id}`
}

function getBase64Song(data: string): Song {
  const binaryMidi = base64ToBytes(data)
  return parseMidi(binaryMidi)
}

export async function fetchSong(id: string, source: SongSource): Promise<Song> {
  if (source === 'builtin') {
    const url = getBuiltinSongUrl(id)
    return fetch(url).then((res) => handleSong(id, res))
  } else if (source === 'base64') {
    return getBase64Song(id)
  } else if (source === 'recording') {
    const rec = await getRecordingById(id)
    if (!rec) {
      throw new Error(`Could not find recording ${id}`)
    }
    return parseMidi(rec.bytes)
  } else if (source === 'local') {
    await persistence.initialize()

    const uploaded = await persistence.getUploadedSongFile(id)
    if (uploaded) {
      return parseSongFile(uploaded.name, uploaded.bytes)
    }

    const handle = await persistence.getSongHandle(id)
    const file = await handle?.getFile()
    if (!file) {
      throw new Error(`Could not get song for ${id}, ${source}`)
    }
    const buffer = await file.arrayBuffer()
    return parseSongFile(file.name, new Uint8Array(buffer))
  }

  return Promise.reject(new Error(`Could not get song for ${id}, ${source}`))
}

export function useSong(id: string, source: SongSource): SWRResponse<Song, any, any> {
  return useSWRImmutable([id, source], ([id, source]) => fetchSong(id, source))
}
