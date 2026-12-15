import { GitHub, Logo } from '@/icons'
import { Link } from 'react-router'

const GITHUB_URL = 'https://github.com/leitmotif-app/leitmotif-app'

export function MarketingFooter() {
  return (
    <footer className="w-full bg-sr-surface text-sr-ink-2">
      <div className="mx-auto flex w-full max-w-[1040px] flex-wrap items-center justify-between gap-4 border-t border-sr-line px-6 py-8 text-xs">
        <Link to="/" className="flex items-center gap-2 text-sr-ink transition hover:opacity-80">
          <Logo width={18} height={18} />
          <span className="font-semibold tracking-[-0.015em]">Leitmotif</span>
        </Link>
        <div className="flex items-center gap-5">
          <Link to="/games" className="font-medium text-sr-ink-2 transition hover:text-sr-ink">
            Games
          </Link>
          <Link to="/frequently-asked-questions" className="font-medium text-sr-ink-2 transition hover:text-sr-ink">
            FAQ
          </Link>
          <Link to="/about" className="font-medium text-sr-ink-2 transition hover:text-sr-ink">
            About
          </Link>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-sr-ink-2 transition hover:text-sr-ink"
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
