import {
  authLoadingAtom,
  authModalOpenAtom,
  authUserAtom,
  signOut,
  SYNC_DIRTY_EVENT,
  syncStatusAtom,
  THEME_CHANGE_EVENT,
  usernameModalOpenAtom,
  userProfileAtom,
} from '@/features/auth'
import { enabledInputIdsAtom } from '@/features/midi'
import { GitHub, Logo, Menu } from '@/icons'
import clsx from 'clsx'
import { useAtomValue, useSetAtom } from 'jotai'
import { Check, Cloud, CloudOff, Loader2, LogOut, Moon, Pencil, Sun, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, MenuItem, MenuTrigger, Menu as RacMenu, Separator } from 'react-aria-components'
import { Link, useLocation, useNavigate } from 'react-router'
import { Popover } from './Popover'

type NavItemDef = { route: string; label: string; matchPrefixes?: string[] }
const navItems: NavItemDef[] = [
  { route: '/', label: 'Home' },
  { route: '/songs', label: 'Library' },
  { route: '/freeplay', label: 'Free Play' },
  {
    route: '/games',
    label: 'Games',
    matchPrefixes: [
      '/games',
      '/daily',
      '/tempo-climb',
      '/beat-echo',
      '/scale-sprint',
      '/pulse-lab',
      '/scale-studio',
      '/chord-drill',
      '/ear-quiz',
    ],
  },
  { route: '/frequently-asked-questions', label: 'FAQ' },
]

const mobileExtraItems: NavItemDef[] = [{ route: '/about', label: 'About' }]

const GITHUB_URL = 'https://github.com/leitmotif-app/leitmotif-app'

let sharedLogoAngle = 0
let lastLogoSpinAt = 0

export default function AppBar() {
  const [isDark, setIsDark] = useState(true)
  const enabledInputs = useAtomValue(enabledInputIdsAtom)
  const hasMidi = enabledInputs.size > 0

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('leitmotif-theme') : null
    const dark = saved !== 'light'
    setIsDark(dark)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'

    const handleThemeSync = (e: Event) => {
      const theme = (e as CustomEvent<{ theme?: string }>).detail?.theme
      if (theme === 'dark' || theme === 'light') {
        setIsDark(theme === 'dark')
      }
    }
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeSync)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleThemeSync)
  }, [])

  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    try {
      localStorage.setItem('leitmotif-theme', next ? 'dark' : 'light')
    } catch {}
    window.dispatchEvent(new CustomEvent(SYNC_DIRTY_EVENT))
  }

  const [logoAngle, setLogoAngle] = useState(() =>
    Date.now() - lastLogoSpinAt < 150 ? Math.max(0, sharedLogoAngle - 360) : sharedLogoAngle,
  )

  useEffect(() => {
    if (logoAngle !== sharedLogoAngle) {
      const id = window.requestAnimationFrame(() => setLogoAngle(sharedLogoAngle))
      return () => window.cancelAnimationFrame(id)
    }
  }, [logoAngle])

  const handleLogoClick = () => {
    sharedLogoAngle += 360
    lastLogoSpinAt = Date.now()
    setLogoAngle(sharedLogoAngle)
  }

  return (
    <header
      className="border-sr-line/80 bg-sr-surface/80 text-sr-ink sticky top-0 z-40 w-full border-b backdrop-blur-xl"
      style={{
        paddingLeft: 'calc(100vw - 100%)',
      }}
    >
      <div className="mx-auto flex h-[64px] w-full max-w-[1040px] items-center justify-between px-6">
        {/* Left: Brand */}
        <Link
          to="/"
          className="group text-sr-ink relative flex items-center gap-2.5 transition select-none hover:opacity-90"
        >
          <span
            onClick={handleLogoClick}
            style={{
              transform: `rotate(${logoAngle}deg)`,
              transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="inline-flex h-[26px] w-[26px] items-center justify-center"
          >
            <Logo height={26} width={26} />
          </span>
          <span className="text-[17px] font-semibold tracking-[-0.025em]">Leitmotif</span>
        </Link>

        {/* Center: iOS Segmented Navigation Pill */}
        <nav
          className="border-sr-line bg-sr-surface-2/85 hidden items-center gap-0.5 rounded-full border p-1 md:flex"
          aria-label="Main navigation"
        >
          {navItems.map((nav) => (
            <NavItem key={nav.route} item={nav} />
          ))}
        </nav>

        {/* Right: Minimal tactile icon actions */}
        <div className="flex items-center gap-2">
          {hasMidi && (
            <span
              title={`${enabledInputs.size} MIDI keyboard connected`}
              className="border-sr-line bg-sr-surface-2 text-sr-ink-2 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              midi
            </span>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="text-sr-ink-2 hover:border-sr-line hover:bg-sr-surface-2 hover:text-sr-ink flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-transparent transition"
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub"
            title="GitHub"
            className="text-sr-ink-2 hover:border-sr-line hover:bg-sr-surface-2 hover:text-sr-ink hidden h-8 w-8 items-center justify-center rounded-full border border-transparent transition sm:flex"
          >
            <GitHub size={16} />
          </a>
          <AccountButton />
          <Link
            to="/songs"
            className="lm-pill-cta bg-sr-ink text-sr-surface ml-1 inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-95"
          >
            <span>play</span>
            <span className="lm-pill-arrow" aria-hidden="true">
              →
            </span>
          </Link>
          <div className="md:hidden">
            <SmallWindowNav />
          </div>
        </div>
      </div>
    </header>
  )
}

function AccountButton() {
  const user = useAtomValue(authUserAtom)
  const profile = useAtomValue(userProfileAtom)
  const loading = useAtomValue(authLoadingAtom)
  const syncStatus = useAtomValue(syncStatusAtom)
  const openAuthModal = useSetAtom(authModalOpenAtom)
  const openUsernameModal = useSetAtom(usernameModalOpenAtom)

  if (loading) {
    return (
      <div
        className="text-sr-ink-2 hidden h-8 w-8 items-center justify-center sm:flex"
        aria-hidden="true"
      >
        <Loader2 size={14} className="animate-spin" />
      </div>
    )
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openAuthModal(true)}
        className="border-sr-line bg-sr-surface-2 text-sr-ink hover:border-sr-ink/30 hidden h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition sm:inline-flex"
      >
        <User size={13} />
        <span>sign in</span>
      </button>
    )
  }

  const label = profile?.username ? `@${profile.username}` : 'account'
  const initial = (profile?.username?.[0] ?? user.email?.[0] ?? 'U').toUpperCase()

  return (
    <MenuTrigger>
      <Button
        aria-label="Account menu"
        className="border-sr-line bg-sr-surface-2 text-sr-ink hover:border-sr-ink/30 hidden h-8 cursor-pointer items-center gap-1.5 rounded-full border pr-2.5 pl-1 text-xs font-medium transition focus:outline-none sm:inline-flex"
      >
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt=""
            referrerPolicy="no-referrer"
            className="h-6 w-6 rounded-full object-cover"
          />
        ) : (
          <span className="bg-sr-ink text-sr-surface flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold">
            {initial}
          </span>
        )}
        <span className="max-w-[110px] truncate">{label}</span>
      </Button>
      <Popover className="border-sr-line bg-sr-surface text-sr-ink w-[230px] rounded-2xl border p-2 shadow-2xl">
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <p className="text-sr-ink truncate text-sm font-semibold">{label}</p>
            {profile?.is_admin && (
              <span className="rounded-full border border-indigo-400/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                admin
              </span>
            )}
          </div>
          {user.email && <p className="text-sr-ink-2 truncate text-[11px]">{user.email}</p>}
          <div className="text-sr-ink-2 mt-1.5 flex items-center gap-1.5 text-[11px]">
            {syncStatus === 'syncing' && (
              <>
                <Loader2 size={11} className="animate-spin" />
                <span>Syncing…</span>
              </>
            )}
            {syncStatus === 'synced' && (
              <>
                <Check size={11} className="text-emerald-400" />
                <span>Cloud synced</span>
              </>
            )}
            {syncStatus === 'error' && (
              <>
                <CloudOff size={11} className="text-amber-400" />
                <span>Sync error</span>
              </>
            )}
            {syncStatus === 'idle' && (
              <>
                <Cloud size={11} />
                <span>Cloud sync ready</span>
              </>
            )}
          </div>
        </div>
        <Separator className="border-sr-line mx-2 my-1 border-t" />
        <RacMenu className="outline-none">
          <MenuItem
            onAction={() => openUsernameModal(true)}
            className="text-sr-ink data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition outline-none"
          >
            <Pencil size={13} />
            <span>Change username</span>
          </MenuItem>
          <MenuItem
            onAction={() => void signOut()}
            className="data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-red-400 transition outline-none"
          >
            <LogOut size={13} />
            <span>Sign out</span>
          </MenuItem>
        </RacMenu>
      </Popover>
    </MenuTrigger>
  )
}

function SmallWindowNav() {
  const navigate = useNavigate()
  const user = useAtomValue(authUserAtom)
  const profile = useAtomValue(userProfileAtom)
  const openAuthModal = useSetAtom(authModalOpenAtom)
  const openUsernameModal = useSetAtom(usernameModalOpenAtom)

  return (
    <MenuTrigger>
      <Button
        aria-label="Open menu"
        className="text-sr-ink hover:bg-sr-surface-2 flex h-8 w-8 items-center justify-center rounded-full transition"
      >
        <Menu height={18} width={18} />
      </Button>
      <Popover className="border-sr-line bg-sr-surface text-sr-ink w-[min(90vw,260px)] rounded-2xl border p-2 shadow-2xl">
        <RacMenu className="outline-none">
          {[...navItems, ...mobileExtraItems].map((nav) => (
            <MenuItem
              key={nav.route}
              onAction={() => navigate(nav.route)}
              className="text-sr-ink data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition outline-none"
            >
              {nav.label}
            </MenuItem>
          ))}
          <Separator className="border-sr-line mx-2 my-1 border-t" />
          {!user ? (
            <MenuItem
              onAction={() => openAuthModal(true)}
              className="text-sr-ink data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition outline-none"
            >
              <User size={15} />
              <span>sign in</span>
            </MenuItem>
          ) : (
            <>
              <MenuItem
                onAction={() => openUsernameModal(true)}
                className="text-sr-ink data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition outline-none"
              >
                <Pencil size={15} />
                <span>{profile?.username ? `@${profile.username}` : 'set username'}</span>
              </MenuItem>
              <MenuItem
                onAction={() => void signOut()}
                className="data-[focused]:bg-sr-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-red-400 transition outline-none"
              >
                <LogOut size={15} />
                <span>sign out</span>
              </MenuItem>
            </>
          )}
          <MenuItem
            href={GITHUB_URL}
            target="_blank"
            className="text-sr-ink-2 data-[focused]:bg-sr-surface-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition outline-none"
            aria-label="GitHub"
          >
            <GitHub size={15} />
            <span>GitHub</span>
          </MenuItem>
        </RacMenu>
      </Popover>
    </MenuTrigger>
  )
}

function NavItem({ item }: { item: NavItemDef }) {
  const currentRoute = useLocation().pathname
  const isActive =
    currentRoute === item.route ||
    Boolean(item.matchPrefixes?.some((p) => currentRoute === p || currentRoute.startsWith(`${p}/`)))

  return (
    <Link
      to={item.route}
      className={clsx(
        'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200',
        isActive ? 'bg-sr-surface text-sr-ink shadow-sm' : 'text-sr-ink-2 hover:text-sr-ink',
      )}
    >
      {item.label}
    </Link>
  )
}
