// Development-only fixtures. Every place, name and sentence here is fictional placeholder
// content; the real trips only ever come from the API at runtime.
import type { UnlockedTrip } from '../src/api/types.ts'

const photo = (seed: string, alt: string) => ({
  url: `/__mock/photos/${seed}.svg`,
  alt,
  credit: 'Placeholder image · mock server',
})

// Exercises the sanitizer: the handler, the script and the inline image must all be stripped.
const xssProbe = '<img src="x" onerror="window.__xss = 1"><script>window.__xss = 2</script>\n\n![inline](https://example.com/x.png)'

export const MOCK_TRIPS: UnlockedTrip[] = [
  {
    id: 'sample-a',
    title: 'Sample Trip A: Meridian Loop',
    summary:
      'A **placeholder** loop between three made-up harbors. Real copy arrives from the API once a stage is solved.',
    season: 'Any season',
    days: 6,
    route: [
      [37.45, 24.85],
      [37.05, 25.45],
      [36.6, 25.05],
    ],
    stops: [
      {
        id: 'port-null',
        name: 'Port Null',
        lat: 37.45,
        lng: 24.85,
        nights: 2,
        body: `### Port Null\n\nA fictional harbor used to preview the stop panel.\n\n- Walk the *imaginary* seawall\n- Eat at a placeholder cafe\n- Read more on [example.com](https://example.com)\n\n${xssProbe}`,
        photos: [photo('a1', 'Placeholder harbor at dawn'), photo('a2', 'Placeholder boats'), photo('a3', 'Placeholder street')],
      },
      {
        id: 'lantern-key',
        name: 'Lantern Key',
        lat: 37.05,
        lng: 25.45,
        nights: 2,
        body: '### Lantern Key\n\nA made-up island with a made-up lighthouse.\n\n> Placeholder quote for typography checks.',
        photos: [photo('a4', 'Placeholder lighthouse'), photo('a5', 'Placeholder shoreline')],
      },
      {
        id: 'driftwood-shoals',
        name: 'Driftwood Shoals',
        lat: 36.6,
        lng: 25.05,
        nights: 2,
        body: '### Driftwood Shoals\n\nShallow water, long evenings, all of it fictional.',
        photos: [photo('a6', 'Placeholder sandbar')],
      },
    ],
  },
  {
    id: 'sample-b',
    title: 'Sample Trip B: The Long Weekend',
    summary: 'One placeholder city, two neighborhoods, no real places.',
    season: 'Shoulder season',
    days: 4,
    route: [
      [38.02, 23.73],
      [37.97, 23.77],
    ],
    stops: [
      {
        id: 'old-quarter',
        name: 'Old Quarter',
        lat: 38.02,
        lng: 23.73,
        nights: 2,
        body: '### Old Quarter\n\nPlaceholder streets for testing **rich text** and photo credits.',
        photos: [photo('b1', 'Placeholder plaza'), photo('b2', 'Placeholder market')],
      },
      {
        id: 'hill-market',
        name: 'Hill Market',
        lat: 37.97,
        lng: 23.77,
        nights: 2,
        body: '### Hill Market\n\n1. Placeholder breakfast\n2. Placeholder museum\n3. Placeholder sunset',
        photos: [photo('b3', 'Placeholder hillside')],
      },
    ],
  },
  {
    id: 'sample-c',
    title: 'Sample Trip C: Three-Part Crossing',
    summary: 'A fictional crossing that decrypts one leg at a time.',
    season: 'Late summer',
    days: 9,
    route: [
      [39.6, 19.9],
      [38.25, 20.65],
      [37.05, 22.05],
    ],
    parts: { unlocked: 3, total: 3 },
    stops: [
      {
        id: 'equator-station',
        name: 'Equator Station',
        lat: 39.6,
        lng: 19.9,
        part: 1,
        nights: 3,
        body: '### Equator Station\n\nPart one of a placeholder route.',
        photos: [photo('c1', 'Placeholder station')],
      },
      {
        id: 'saltglass-bay',
        name: 'Saltglass Bay',
        lat: 38.25,
        lng: 20.65,
        part: 2,
        nights: 3,
        body: '### Saltglass Bay\n\nPart two of a placeholder route.',
        photos: [photo('c2', 'Placeholder bay'), photo('c3', 'Placeholder dunes')],
      },
      {
        id: 'far-lighthouse',
        name: 'Far Lighthouse',
        lat: 37.05,
        lng: 22.05,
        part: 3,
        nights: 3,
        body: '### Far Lighthouse\n\nPart three of a placeholder route.',
        photos: [photo('c4', 'Placeholder cliffs')],
      },
    ],
  },
]
