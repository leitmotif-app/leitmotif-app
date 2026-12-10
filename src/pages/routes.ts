import { index, prefix, route, type RouteConfig } from '@react-router/dev/routes'

export default [
  index('./home/page.tsx'),
  route('about', './about/page.tsx'),
  route('frequently-asked-questions', './faq/page.tsx'),
  route('freeplay', './freeplay/page.tsx'),
  route('play', './play/page.tsx'),
  route('songs', './songs/page.tsx'),
  route('mastery', './training/speed/page.tsx'),
  route('sightread', './training/sightread/page.tsx'),
  route('guess', './training/guess/page.tsx'),
  ...prefix('training', [
    route('phrases', './training/phrases/page.tsx'),
  ]),
] satisfies RouteConfig
