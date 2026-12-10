import { X as XMark } from '@/icons'
import { useAtom, useAtomValue } from 'jotai'
import { Loader2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { Button, Dialog, Modal as RACModal, ModalOverlay } from 'react-aria-components'
import { saveUsername, signOut, usernameModalOpenAtom, userProfileAtom } from './context'
import { validateUsername } from './types'

export function UsernameModal() {
  const [open, setOpen] = useAtom(usernameModalOpenAtom)
  const profile = useAtomValue(userProfileAtom)
  const isAdmin = Boolean(profile?.is_admin)
  const isRequiredOnboarding = Boolean(profile && !profile.username)

  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setValue(profile?.username ?? '')
      setError(null)
    }
  }, [open, profile?.username])

  const close = () => {
    if (busy || isRequiredOnboarding) return
    setOpen(false)
    setError(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const check = validateUsername(value, { isAdmin })
    if (!check.valid) {
      setError(check.error)
      return
    }
    setBusy(true)
    setError(null)
    const res = await saveUsername(check.value)
    setBusy(false)
    if (res.error) {
      setError(res.error)
    }
  }

  return (
    <ModalOverlay
      isOpen={open}
      isDismissable={!busy && !isRequiredOnboarding}
      onOpenChange={(isOpen) => {
        if (!isOpen) close()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <RACModal className="w-full max-w-[380px] rounded-2xl border border-sr-line bg-sr-surface text-sr-ink shadow-2xl outline-none">
        <Dialog aria-label="Choose a username" className="relative p-6 outline-none">
          {!isRequiredOnboarding && (
            <Button
              onPress={close}
              aria-label="Close"
              className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sr-ink-2 transition hover:bg-sr-surface-2 hover:text-sr-ink"
            >
              <XMark height={18} width={18} />
            </Button>
          )}

          <h2 className="font-serif text-xl font-bold tracking-[-0.02em] text-sr-ink">
            {isRequiredOnboarding ? 'Choose your username' : 'Update username'}
          </h2>
          <p className="mt-1 text-xs text-sr-ink-2">
            {isRequiredOnboarding
              ? 'Pick a unique handle for your profile and future leaderboards.'
              : 'Your unique handle shown on your profile and future leaderboards.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-sr-ink-2" htmlFor="username-input">
                Username
              </label>
              <div className="flex items-center rounded-xl border border-sr-line bg-sr-surface-2 px-3 focus-within:border-sr-ink/50">
                <span className="text-sm text-sr-ink-2">@</span>
                <input
                  id="username-input"
                  type="text"
                  required
                  autoFocus
                  minLength={isAdmin ? 1 : 3}
                  maxLength={isAdmin ? 64 : 20}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value)
                    if (error) setError(null)
                  }}
                  placeholder="piano_virtuoso"
                  className="w-full bg-transparent py-2 pl-1 text-sm text-sr-ink placeholder:text-sr-ink-2/60 focus:outline-none"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-sr-ink-2">
                {isAdmin
                  ? 'Admin: any unique username allowed.'
                  : '3–20 characters · letters, numbers, underscores, or hyphens.'}
              </p>
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sr-ink px-4 py-2.5 text-sm font-semibold text-sr-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy && <Loader2 size={15} className="animate-spin" />}
              <span>{isRequiredOnboarding ? 'Claim username' : 'Save username'}</span>
            </button>

            {isRequiredOnboarding && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void signOut()}
                className="w-full cursor-pointer py-1 text-center text-xs text-sr-ink-2 transition hover:text-sr-ink"
              >
                Sign out instead
              </button>
            )}
          </form>
        </Dialog>
      </RACModal>
    </ModalOverlay>
  )
}
