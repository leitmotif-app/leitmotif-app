import { Modal } from '@/components'
import {
  deleteRecording,
  loadRecordings,
  recordingsAtom,
  renameRecording,
  StoredRecording,
} from '@/features/persist'
import { formatInstrumentName, formatTime } from '@/utils'
import { useAtomValue } from 'jotai'
import { Check, ExternalLink, Pencil, Play, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

type SavedRecordingsModalProps = {
  show: boolean
  onClose: () => void
  onReplay: (recording: StoredRecording) => void
}

function formatCreatedAt(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export default function SavedRecordingsModal({
  show,
  onClose,
  onReplay,
}: SavedRecordingsModalProps) {
  const navigate = useNavigate()
  const recordings = useAtomValue(recordingsAtom)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')

  useEffect(() => {
    void loadRecordings()
  }, [])

  useEffect(() => {
    if (show) {
      void loadRecordings()
    } else {
      setEditingId(null)
      setDraftTitle('')
    }
  }, [show])

  function startRename(rec: StoredRecording) {
    setEditingId(rec.id)
    setDraftTitle(rec.title)
  }

  async function commitRename(id: string) {
    const trimmed = draftTitle.trim()
    if (trimmed) {
      await renameRecording(id, trimmed)
    }
    setEditingId(null)
    setDraftTitle('')
  }

  return (
    <Modal
      show={show}
      onClose={onClose}
      className="overflow-hidden rounded-[26px] border border-sr-line bg-sr-surface p-0 text-sr-ink shadow-2xl"
      modalClassName="max-w-[680px] w-[min(94vw,680px)]"
    >
      <div className="flex max-h-[min(82vh,640px)] flex-col bg-sr-surface text-left">
        <div className="flex items-center justify-between border-b border-sr-line px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-sr-ink">Saved Replays</h2>
            <p className="text-xs text-sr-ink-2">
              Stored locally on this device, separate from your Library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved replays"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface-2 text-sr-ink-2 transition hover:text-sr-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {recordings.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sr-line bg-sr-surface-2 px-6 py-12 text-center">
              <p className="text-sm font-medium text-sr-ink">No saved replays yet</p>
              <p className="mt-1 text-xs text-sr-ink-2">
                Press Record in Free Play, play something, then click Save Replay.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {recordings.map((rec) => {
                const isEditing = editingId === rec.id
                return (
                  <li
                    key={rec.id}
                    className="flex flex-col gap-3 rounded-2xl border border-sr-line bg-sr-surface-2 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          className="flex items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void commitRename(rec.id)
                          }}
                        >
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            autoFocus
                            aria-label="Rename replay"
                            className="w-full rounded-xl border border-sr-line bg-sr-surface px-3 py-1.5 text-sm font-semibold text-sr-ink outline-none focus:border-sr-accent"
                          />
                          <button
                            type="submit"
                            aria-label="Save replay name"
                            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-sr-ink text-sr-surface transition hover:opacity-90"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null)
                              setDraftTitle('')
                            }}
                            aria-label="Cancel rename"
                            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-sr-ink-2 transition hover:text-sr-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-sr-ink">
                            {rec.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => startRename(rec)}
                            aria-label={`Rename ${rec.title}`}
                            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-sr-ink-3 transition hover:bg-sr-surface hover:text-sr-ink"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-sr-ink-2">
                        <span className="font-mono">{formatTime(rec.duration)}</span>
                        <span>{rec.noteCount} notes</span>
                        <span>{formatInstrumentName(rec.instrument)}</span>
                        <span className="text-sr-ink-3">{formatCreatedAt(rec.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onReplay(rec)}
                        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-sr-ink px-3 text-xs font-semibold text-sr-surface transition hover:opacity-90"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Replay</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          navigate(`/play?id=${encodeURIComponent(rec.id)}&source=recording`)
                        }}
                        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface px-3 text-xs font-medium text-sr-ink transition hover:bg-sr-surface-3"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Practice</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteRecording(rec.id)}
                        aria-label={`Delete ${rec.title}`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-sr-line bg-sr-surface text-sr-ink-3 transition hover:border-red-500/40 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}
