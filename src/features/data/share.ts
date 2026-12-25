import * as persistence from '@/features/persist/persistence'
import { getRecordingById, loadRecordings } from '@/features/persist/recordings'
import { SongSource } from '@/types'
import { base64ToBytes, bytesToBase64 } from '@/utils'

export const MAX_SHARE_URL_LENGTH = 4000
const MAX_BASE64_MIDI_BYTES = 2900

export type SongShareUrlResult =
  { status: 'ok'; url: string; mode: 'direct' | 'base64' | 'match' } | { status: 'failed' }

export type ShareSongResult = 'shared' | 'copied' | 'copied-match' | 'cancelled' | 'failed'

function isMidiFilename(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.endsWith('.mid') || lower.endsWith('.midi')
}

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function computeSongHash(bytes: Uint8Array): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export async function findMatchingLocalSong({
  hash,
  title,
  base64Id,
}: {
  hash?: string | null
  title?: string | null
  base64Id?: string | null
}): Promise<{ id: string; source: 'local' | 'recording' } | null> {
  try {
    let targetHash = hash?.trim().toLowerCase() || ''
    if (!targetHash && base64Id) {
      try {
        targetHash = computeSongHash(base64ToBytes(base64Id))
      } catch {
        // Ignore invalid base64 payload
      }
    }
    const normTitle = title ? normalizeTitle(title) : ''

    const uploaded = await persistence.getAllUploadedSongFiles()
    if (targetHash) {
      const byHash = uploaded.find((f) => computeSongHash(f.bytes) === targetHash)
      if (byHash) return { id: byHash.id, source: 'local' }
    }

    const recordings = await loadRecordings()
    if (targetHash) {
      const byHash = recordings.find((r) => computeSongHash(r.bytes) === targetHash)
      if (byHash) return { id: byHash.id, source: 'recording' }
    }

    if (normTitle) {
      const byTitle = uploaded.find(
        (f) => normalizeTitle(f.title) === normTitle || normalizeTitle(f.name) === normTitle,
      )
      if (byTitle) return { id: byTitle.id, source: 'local' }
    }
  } catch {
    return null
  }
  return null
}

export async function buildSongShareUrl(
  id: string,
  source: SongSource,
  title?: string,
): Promise<SongShareUrlResult> {
  if (typeof window === 'undefined') {
    return { status: 'failed' }
  }

  const origin = window.location.origin

  if (source === 'builtin') {
    const slug = toSlug(id) || encodeURIComponent(id)
    return {
      status: 'ok',
      mode: 'direct',
      url: `${origin}/s/${slug}`,
    }
  }

  if (source === 'base64') {
    let hash = ''
    try {
      hash = computeSongHash(base64ToBytes(id))
    } catch {
      // Ignore invalid base64
    }
    const params = new URLSearchParams({ source: 'base64', id })
    if (hash) params.set('hash', hash)
    if (title?.trim()) params.set('title', title.trim())
    const url = `${origin}/songs?${params.toString()}`
    if (url.length <= MAX_SHARE_URL_LENGTH) {
      return { status: 'ok', mode: 'base64', url }
    }
    if (!hash && !title?.trim()) return { status: 'failed' }
    const matchParams = new URLSearchParams({ source: 'match' })
    if (hash) matchParams.set('hash', hash)
    if (title?.trim()) matchParams.set('title', title.trim())
    return { status: 'ok', mode: 'match', url: `${origin}/songs?${matchParams.toString()}` }
  }

  try {
    let bytes: Uint8Array | null = null
    let filename = ''
    if (source === 'recording') {
      const rec = await getRecordingById(id)
      bytes = rec?.bytes ?? null
      filename = rec?.title ?? ''
    } else if (source === 'local') {
      await persistence.initialize()
      const uploaded = await persistence.getUploadedSongFile(id)
      if (uploaded) {
        bytes = uploaded.bytes
        filename = uploaded.name
      } else {
        const handle = await persistence.getSongHandle(id)
        const file = await handle?.getFile()
        if (file) {
          bytes = new Uint8Array(await file.arrayBuffer())
          filename = file.name
        }
      }
    }

    if (!bytes || bytes.length === 0) {
      return { status: 'failed' }
    }

    const hash = computeSongHash(bytes)
    const shareTitle = title?.trim() || filename.replace(/\.[a-z0-9]{1,5}$/i, '').trim()

    if (
      bytes.length <= MAX_BASE64_MIDI_BYTES &&
      (source === 'recording' || isMidiFilename(filename))
    ) {
      const params = new URLSearchParams({
        source: 'base64',
        id: bytesToBase64(bytes),
        hash,
      })
      if (shareTitle) params.set('title', shareTitle)
      const url = `${origin}/songs?${params.toString()}`
      if (url.length <= MAX_SHARE_URL_LENGTH) {
        return { status: 'ok', mode: 'base64', url }
      }
    }

    // Fallback: share a clean fingerprint/slug link that opens anyone's matching local copy
    const slug = shareTitle ? toSlug(shareTitle) : ''
    return {
      status: 'ok',
      mode: 'match',
      url: slug ? `${origin}/s/m/${hash}/${slug}` : `${origin}/s/m/${hash}`,
    }
  } catch {
    return { status: 'failed' }
  }
}

export async function buildPlaylistShareUrl(
  name: string,
  songItems: Array<{ id: string; source: SongSource }>,
): Promise<SongShareUrlResult> {
  if (typeof window === 'undefined') {
    return { status: 'failed' }
  }

  const origin = window.location.origin
  const slug = toSlug(name) || 'playlist'
  const tokens: string[] = []

  for (const item of songItems) {
    if (item.source === 'builtin') {
      tokens.push(toSlug(item.id) || encodeURIComponent(item.id))
      continue
    }
    try {
      let bytes: Uint8Array | null = null
      if (item.source === 'recording') {
        const rec = await getRecordingById(item.id)
        bytes = rec?.bytes ?? null
      } else if (item.source === 'local') {
        await persistence.initialize()
        const uploaded = await persistence.getUploadedSongFile(item.id)
        if (uploaded) {
          bytes = uploaded.bytes
        } else {
          const handle = await persistence.getSongHandle(item.id)
          const file = await handle?.getFile()
          if (file) bytes = new Uint8Array(await file.arrayBuffer())
        }
      }
      if (bytes && bytes.length > 0) {
        tokens.push(`h:${computeSongHash(bytes)}`)
      }
    } catch {
      // Skip unreadable local items
    }
  }

  const itemsPart = tokens.length > 0 ? `/${tokens.join(',')}` : ''
  const url = `${origin}/p/${slug}${itemsPart}`
  return { status: 'ok', mode: 'direct', url }
}

export async function sharePlaylist({
  name,
  songs,
}: {
  name: string
  songs: Array<{ id: string; source: SongSource }>
}): Promise<ShareSongResult> {
  const result = await buildPlaylistShareUrl(name, songs)
  if (result.status !== 'ok') {
    return 'failed'
  }

  const { url } = result

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: name, url })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url)
      return 'copied'
    } catch {
      return 'failed'
    }
  }

  return 'failed'
}

export async function shareSong({
  id,
  source,
  title,
}: {
  id: string
  source: SongSource
  title: string
}): Promise<ShareSongResult> {
  const result = await buildSongShareUrl(id, source, title)
  if (result.status !== 'ok') {
    return 'failed'
  }

  const { url, mode } = result

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url)
      return mode === 'match' ? 'copied-match' : 'copied'
    } catch {
      return 'failed'
    }
  }

  return 'failed'
}
