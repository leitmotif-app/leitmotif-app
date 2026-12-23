import type { User } from '@supabase/supabase-js'
import { atom, getDefaultStore } from 'jotai'
import { useEffect, type PropsWithChildren } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'
import { startSyncListener, stopSyncListener, syncOnSignIn } from './sync'
import { validateUsername, type UserProfile } from './types'

export const authUserAtom = atom<User | null>(null)
export const userProfileAtom = atom<UserProfile | null>(null)
export const isAdminAtom = atom<boolean>((get) => Boolean(get(userProfileAtom)?.is_admin))
export const authLoadingAtom = atom<boolean>(isSupabaseConfigured)
export const authModalOpenAtom = atom<boolean>(false)
export const usernameModalOpenAtom = atom<boolean>(false)

const PROFILE_SELECT = 'id, username, avatar_url, is_admin, created_at, updated_at'

let lastSyncedUserId: string | null = null

async function fetchOrCreateProfile(user: User): Promise<UserProfile | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    console.error('Failed to load user profile', error)
    return null
  }
  if (data) return data as UserProfile

  const avatarUrl =
    (user.user_metadata?.avatar_url as string | undefined) ??
    (user.user_metadata?.picture as string | undefined) ??
    null

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({ id: user.id, avatar_url: avatarUrl })
    .select(PROFILE_SELECT)
    .single()

  if (insertError) {
    console.error('Failed to create user profile', insertError)
    return null
  }
  return created as UserProfile
}

async function handleSignedInUser(user: User) {
  const store = getDefaultStore()
  store.set(authUserAtom, user)

  const profile = await fetchOrCreateProfile(user)
  store.set(userProfileAtom, profile)

  if (profile && !profile.username) {
    store.set(usernameModalOpenAtom, true)
  }

  if (lastSyncedUserId !== user.id) {
    lastSyncedUserId = user.id
    startSyncListener(user.id)
    await syncOnSignIn(user.id)
  }
}

function handleSignedOut() {
  const store = getDefaultStore()
  lastSyncedUserId = null
  stopSyncListener()
  store.set(authUserAtom, null)
  store.set(userProfileAtom, null)
  store.set(usernameModalOpenAtom, false)
}

export function AuthProvider({ children }: PropsWithChildren) {
  useEffect(() => {
    const store = getDefaultStore()
    if (!supabase) {
      store.set(authLoadingAtom, false)
      return
    }

    let cancelled = false

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (cancelled) return
        const user = data.session?.user ?? null
        if (user) {
          await handleSignedInUser(user)
        } else {
          handleSignedOut()
        }
      })
      .catch((err) => {
        console.error('Supabase session init failed', err)
      })
      .finally(() => {
        if (!cancelled) store.set(authLoadingAtom, false)
      })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null
      if (user) {
        void handleSignedInUser(user)
      } else {
        handleSignedOut()
      }
    })

    return () => {
      cancelled = true
      subscription.subscription.unsubscribe()
    }
  }, [])

  return <>{children}</>
}

export async function signInWithGoogle(): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured.' }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo:
        typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : undefined,
    },
  })
  return { error: error?.message ?? null }
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured.' }
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  return { error: error?.message ?? null }
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ error: string | null; needsConfirmation?: boolean }> {
  if (!supabase) return { error: 'Supabase is not configured.' }
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })
  if (error) return { error: error.message }
  // If email confirmation is turned on in Supabase dashboard, session will be null
  return { error: null, needsConfirmation: !data.session }
}

export async function signOut(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
  handleSignedOut()
}

export async function saveUsername(rawUsername: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const store = getDefaultStore()
  const user = store.get(authUserAtom)
  if (!user) return { error: 'You must be signed in.' }

  const isAdmin = store.get(isAdminAtom)
  const check = validateUsername(rawUsername, { isAdmin })
  if (!check.valid) return { error: check.error }

  const { data, error } = await supabase
    .from('profiles')
    .update({ username: check.value })
    .eq('id', user.id)
    .select(PROFILE_SELECT)
    .single()

  if (error) {
    if (error.code === '23505') {
      return { error: 'That username is already taken.' }
    }
    return { error: error.message }
  }

  store.set(userProfileAtom, data as UserProfile)
  store.set(usernameModalOpenAtom, false)
  return { error: null }
}
