import { ClipboardPaste, FileText, FolderOpen } from 'lucide-react'
import Modal from './Modal'

type ImportChooserModalProps = {
  show: boolean
  onClose: () => void
  onPickFolder: () => void
  onPickFile: () => void
  onPickScreenshot: () => void
}

export function ImportChooserModal({
  show,
  onClose,
  onPickFolder,
  onPickFile,
  onPickScreenshot,
}: ImportChooserModalProps) {
  return (
    <Modal
      show={show}
      onClose={onClose}
      className="border-sr-line bg-sr-surface text-sr-ink w-[min(92vw,380px)] rounded-2xl border p-5 shadow-2xl"
      modalClassName="w-auto max-w-none bg-transparent border-none shadow-none p-0"
      overlayClassName="bg-black/60 backdrop-blur-sm"
    >
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Add sheet or song</h2>
          <p className="text-sr-ink-2 text-[11px]">Choose how you want to bring music in.</p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              onClose()
              onPickFolder()
            }}
            className="border-sr-line bg-sr-surface-2/60 hover:border-sr-line-2 hover:bg-sr-surface-3 flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0a84ff]/15 text-[#0a84ff]">
              <FolderOpen className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sr-ink text-xs font-semibold">Upload folder</p>
              <p className="text-sr-ink-2 text-[11px]">Import supported songs from a folder</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose()
              onPickFile()
            }}
            className="border-sr-line bg-sr-surface-2/60 hover:border-sr-line-2 hover:bg-sr-surface-3 flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0a84ff]/15 text-[#0a84ff]">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sr-ink text-xs font-semibold">Upload file</p>
              <p className="text-sr-ink-2 text-[11px]">MIDI, MusicXML, ABC, LilyPond, or image</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose()
              onPickScreenshot()
            }}
            className="border-sr-line bg-sr-surface-2/60 hover:border-sr-line-2 hover:bg-sr-surface-3 flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0a84ff]/15 text-[#0a84ff]">
              <ClipboardPaste className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sr-ink text-xs font-semibold">Screenshot</p>
              <p className="text-sr-ink-2 text-[11px]">Paste a copied sheet music screenshot</p>
            </div>
          </button>
        </div>
      </div>
    </Modal>
  )
}
