import { index, route, type RouteConfig } from '@react-router/dev/routes'

export default [
  index('./home/page.tsx'),
  route('about', './about/page.tsx'),
  route('frequently-asked-questions', './faq/page.tsx'),
  route('freeplay', './freeplay/page.tsx'),
  route('play', './play/page.tsx'),
  route('songs', './songs/page.tsx'),
  route('s/:slug', './share/page.tsx', { id: 'share-song' }),
  route('s/m/:hash/:slug?', './share/page.tsx', { id: 'share-match' }),
  route('p/:slug/:items?', './share/page.tsx', { id: 'share-playlist' }),
  route('games', './games/page.tsx'),
  route('daily', './games/daily/page.tsx'),
  route('tempo-climb', './games/speed-reading/page.tsx'),
  route('beat-echo', './games/rhythm-parrot/page.tsx'),
  route('scale-sprint', './games/scale-rush/page.tsx'),
  route('pulse-lab', './games/rhythm/page.tsx'),
  route('scale-studio', './games/scales/page.tsx'),
  route('chord-drill', './games/chord-drill/page.tsx'),
  route('ear-quiz', './games/ear-quiz/page.tsx'),
] satisfies RouteConfig
