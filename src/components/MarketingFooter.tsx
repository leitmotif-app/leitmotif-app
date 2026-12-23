import { GitHub, Logo } from '@/icons'
import { Link } from 'react-router'

const GITHUB_URL = 'https://github.com/leitmotif-app/leitmotif-app'

export function MarketingFooter() {
  return (
    <footer className="bg-sr-surface text-sr-ink-2 w-full">
      <div className="border-sr-line mx-auto flex w-full max-w-[1040px] flex-wrap items-center justify-between gap-4 border-t px-6 py-8 text-xs">
        <Link to="/" className="text-sr-ink flex items-center gap-2 transition hover:opacity-80">
          <Logo width={18} height={18} />
          <span className="font-semibold tracking-[-0.015em]">Leitmotif</span>
        </Link>
        <div className="flex items-center gap-5">
          <Link to="/games" className="text-sr-ink-2 hover:text-sr-ink font-medium transition">
            Games
          </Link>
          <Link
            to="/frequently-asked-questions"
            className="text-sr-ink-2 hover:text-sr-ink font-medium transition"
          >
            FAQ
          </Link>
          <Link to="/about" className="text-sr-ink-2 hover:text-sr-ink font-medium transition">
            About
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="text-sr-ink-2 hover:text-sr-ink inline-flex items-center gap-1.5 font-medium transition"
          >
            <GitHub size={14} />
            <span>GitHub</span>
          </a>
        </div>
      </div>
    </footer>
  )
}

export default MarketingFooter
