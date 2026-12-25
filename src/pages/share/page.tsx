import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router'

export default function ShareRedirectPage() {
  const { slug, hash, items } = useParams()
  const navigate = useNavigate()

  useEffect(() => {
    if (items !== undefined) {
      const params = new URLSearchParams({ playlist: slug ?? 'playlist' })
      if (items) params.set('items', items)
      navigate(`/songs?${params.toString()}`, { replace: true })
      return
    }
    if (hash) {
      const params = new URLSearchParams({ source: 'match', hash })
      if (slug) params.set('title', slug.replace(/-/g, ' '))
      navigate(`/songs?${params.toString()}`, { replace: true })
      return
    }
    if (slug) {
      // Single-segment /p/:slug (empty playlist) vs /s/:slug (song)
      const isPlaylistRoute = window.location.pathname.startsWith('/p/')
      if (isPlaylistRoute) {
        navigate(`/songs?playlist=${encodeURIComponent(slug)}`, { replace: true })
      } else {
        navigate(`/songs?song=${encodeURIComponent(slug)}`, { replace: true })
      }
      return
    }
    navigate('/songs', { replace: true })
  }, [slug, hash, items, navigate])

  return null
}
