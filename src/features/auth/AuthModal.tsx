import { X as XMark } from '@/icons'
import { useAtom } from 'jotai'
import { Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Button, Dialog, Modal as RACModal, ModalOverlay } from 'react-aria-components'
import { authModalOpenAtom, signInWithEmail, signInWithGoogle, signUpWithEmail } from './context'
import { isSupabaseConfigured } from './supabase'

type AuthMode = 'signin' | 'signup'

export function AuthModal() {
  const [open, setOpen] = useAtom(authModalOpenAtom)
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const close = () => {
    if (busy) return
    setOpen(false)
    setError(null)
    setNotice(null)
  }

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setError(null)
    setNotice(null)
  }

  const handleGoogle = async () => {
    setBusy(true)
    setError(null)
    const res = await signInWithGoogle()
    if (res.error) {
      setError(res.error)
      setBusy(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setBusy(true)
    setError(null)
    setNotice(null)

    if (mode === 'signin') {
      const res = await signInWithEmail(email, password)
      setBusy(false)
      if (res.error) {
        setError(res.error)
      } else {
        setEmail('')
        setPassword('')
        setOpen(false)
      }
      return
    }

    const res = await signUpWithEmail(email, password)
    setBusy(false)
    if (res.error) {
      setError(res.error)
    } else if (res.needsConfirmation) {
      setNotice('Check your email to confirm your account, then sign in.')
    } else {
      setEmail('')
      setPassword('')
      setOpen(false)
    }
  }

  return (
    <ModalOverlay
      isOpen={open}
      isDismissable={!busy}
      onOpenChange={(isOpen) => {
        if (!isOpen) close()
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <RACModal className="w-full max-w-[380px] rounded-2xl border border-sr-line bg-sr-surface text-sr-ink shadow-2xl outline-none">
        <Dialog aria-label="Sign in to Leitmotif" className="relative p-6 outline-none">
          <Button
            onPress={close}
            aria-label="Close"
            className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sr-ink-2 transition hover:bg-sr-surface-2 hover:text-sr-ink"
          >
            <XMark height={18} width={18} />
          </Button>

          <h2 className="font-serif text-xl font-bold tracking-[-0.02em] text-sr-ink">
            {mode === 'signin' ? 'Sign in to Leitmotif' : 'Create your account'}
          </h2>
          <p className="mt-1 text-xs text-sr-ink-2">
            Sync your settings and bar mastery across devices.
          </p>

          {!isSupabaseConfigured ? (
            <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-sr-ink">
              Supabase is not configured yet. Add{' '}
              <code className="rounded bg-sr-surface-2 px-1 py-0.5 font-mono text-[11px]">
                VITE_SUPABASE_URL
              </code>{' '}
              and{' '}
              <code className="rounded bg-sr-surface-2 px-1 py-0.5 font-mono text-[11px]">
                VITE_SUPABASE_PUBLISHABLE_KEY
              </code>{' '}
              to <code className="font-mono text-[11px]">.env.local</code> and restart the dev
              server.
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 rounded-xl border border-sr-line bg-sr-surface-2 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`cursor-pointer rounded-lg py-1.5 transition ${
                    mode === 'signin'
                      ? 'bg-sr-surface text-sr-ink shadow-sm'
                      : 'text-sr-ink-2 hover:text-sr-ink'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`cursor-pointer rounded-lg py-1.5 transition ${
                    mode === 'signup'
                      ? 'bg-sr-surface text-sr-ink shadow-sm'
                      : 'text-sr-ink-2 hover:text-sr-ink'
                  }`}
                >
                  Create account
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-sr-line bg-sr-surface-2 px-4 py-2.5 text-sm font-medium text-sr-ink transition hover:border-sr-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>

              <div className="my-4 flex items-center gap-3 text-[11px] text-sr-ink-2">
                <span className="h-px flex-1 bg-sr-line" />
                <span>or with email</span>
                <span className="h-px flex-1 bg-sr-line" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-sr-ink-2" htmlFor="auth-email">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-sr-line bg-sr-surface-2 px-3 py-2 text-sm text-sr-ink placeholder:text-sr-ink-2/60 focus:border-sr-ink/50 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-sr-ink-2" htmlFor="auth-password">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
                    className="w-full rounded-xl border border-sr-line bg-sr-surface-2 px-3 py-2 text-sm text-sr-ink placeholder:text-sr-ink-2/60 focus:border-sr-ink/50 focus:outline-none"
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {error}
                  </p>
                )}

                {notice && (
                  <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                    {notice}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-1 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sr-ink px-4 py-2.5 text-sm font-semibold text-sr-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy && <Loader2 size={15} className="animate-spin" />}
                  <span>{mode === 'signin' ? 'Sign in' : 'Create account'}</span>
                </button>
              </form>
            </>
          )}
        </Dialog>
      </RACModal>
    </ModalOverlay>
  )
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.85c2.25-2.07 3.57-5.13 3.57-8.59z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.85-2.98c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.08C3.24 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.29A7.24 7.24 0 0 1 4.87 12c0-.8.14-1.57.38-2.29V6.63H1.27A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l3.98-3.08z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.24 2.7 1.27 6.63l3.98 3.08c.95-2.85 3.61-4.96 6.75-4.96z"
      />
    </svg>
  )
}
