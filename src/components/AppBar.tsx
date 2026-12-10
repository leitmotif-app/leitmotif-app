import { enabledInputIdsAtom } from '@/features/midi'
import { LucideGithub as GitHub, Logo, Menu } from '@/icons'
import clsx from 'clsx'
import { useAtomValue } from 'jotai'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, MenuItem, MenuTrigger, Menu as RacMenu, Separator } from 'react-aria-components'
import { Link, useLocation, useNavigate } from 'react-router'
import { Popover } from './Popover'

type NavItemDef = { route: string; label: string; accent: string }
const navItems: NavItemDef[] = [
  { route: '/songs', label: 'library', accent: '#818cf8' },
  { route: '/freeplay', label: 'free play', accent: '#38bdf8' },
  { route: '/frequently-asked-questions', label: 'faq', accent: '#a78bfa' },
  { route: '/about', label: 'about', accent: '#34d399' },
]

const GITHUB_URL = 'https://github.com/leitmotif-app/leitmotif-app'

export default function AppBar() {
  const [isDark, setIsDark] = useState(true)
  const enabledInputs = useAtomValue(enabledInputIdsAtom)
  const hasMidi = enabledInputs.size > 0

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('leitmotif-theme') : null
    const dark = saved !== 'light'
    setIsDark(dark)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [])

  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    try {
      localStorage.setItem('leitmotif-theme', next ? 'dark' : 'light')
    } catch {}
  }

  return (
    <header
      className="relative w-full bg-sr-surface text-sr-ink"
      style={{
        paddingLeft: 'calc(100vw - 100%)',
      }}
    >
      <div className="mx-auto flex h-[76px] w-full max-w-[980px] items-center justify-between px-6">
        {/* Left: Brand */}
        <Link
          to="/"
          className="group flex items-center gap-2.5 text-sr-ink transition hover:opacity-80"
        >
          <Logo height={28} width={28} className="transition-transform duration-300 group-hover:scale-105" />
          <span className="font-serif text-[18px] font-bold tracking-[-0.02em]">Leitmotif</span>
        </Link>

        {/* Center: Clean lowercase inline nav links with active underline */}
        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          {navItems.map((nav) => (
            <NavItem key={nav.route} item={nav} />
          ))}
        </nav>

        {/* Right: Minimal tactile icon actions */}
        <div className="flex items-center gap-2">
          {hasMidi && (
            <span
              title={`${enabledInputs.size} MIDI keyboard connected`}
              className="hidden items-center gap-1.5 rounded-full border border-sr-line bg-sr-surface-2 px-2.5 py-1 text-[11px] font-medium text-sr-ink-2 sm:inline-flex"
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
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-transparent text-sr-ink-2 transition hover:border-sr-line hover:bg-sr-surface-2 hover:text-sr-ink"
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub"
            title="GitHub"
            className="hidden h-8 w-8 items-center justify-center rounded-full border border-transparent text-sr-ink-2 transition hover:border-sr-line hover:bg-sr-surface-2 hover:text-sr-ink sm:flex"
          >
            <GitHub size={16} />
          </a>
          <Link
            to="/songs"
            className="lm-pill-cta ml-1 inline-flex items-center rounded-full bg-sr-ink px-3.5 py-1.5 text-xs font-semibold text-sr-surface transition hover:opacity-90 active:scale-95"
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

function SmallWindowNav() {
  const navigate = useNavigate()
  return (
    <MenuTrigger>
      <Button
        aria-label="Open menu"
        className="flex h-8 w-8 items-center justify-center rounded-full text-sr-ink transition hover:bg-sr-surface-2"
      >
        <Menu height={18} width={18} />
      </Button>
      <Popover className="w-[min(90vw,260px)] rounded-2xl border border-sr-line bg-sr-surface p-2 text-sr-ink shadow-2xl">
        <RacMenu className="outline-none">
          {navItems.map((nav) => (
            <MenuItem
              key={nav.label}
              onAction={() => navigate(nav.route)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-sr-ink transition outline-none data-[focused]:bg-sr-surface-2"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: nav.accent }}
              />
              {nav.label}
            </MenuItem>
          ))}
          <Separator className="mx-2 my-1 border-t border-sr-line" />
          <MenuItem
            href={GITHUB_URL}
            target="_blank"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-sr-ink-2 transition outline-none data-[focused]:bg-sr-surface-2"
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
  const isActive = currentRoute === item.route
  return (
    <Link
      to={item.route}
      className={clsx(
        'group relative py-1 text-[14px] font-medium transition-colors',
        isActive ? 'text-sr-ink' : 'text-sr-ink-2 hover:text-sr-ink',
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <span
          className={clsx(
            'h-1.5 w-1.5 rounded-full transition-all duration-200',
            isActive ? 'scale-100 opacity-100' : 'scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100',
          )}
          style={{ backgroundColor: item.accent }}
        />
        {item.label}
      </span>
      <span
        className={clsx(
          'absolute right-0 -bottom-0.5 left-0 h-[1.5px] rounded-full bg-sr-ink transition-transform duration-200',
          isActive ? 'scale-x-100' : 'scale-x-0',
        )}
      />
    </Link>
  )
}
