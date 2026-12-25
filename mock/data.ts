// Development-only fixtures. Every place, name and sentence here is fictional placeholder
// content; the real trips only ever come from the API at runtime.
import type { UnlockedTrip } from '../src/api/types.ts'

const photo = (seed: string, alt: string) => ({
  url: `/__mock/photos/${seed}.svg`,
  alt,
  credit: 'Placeholder image · mock server',
})

const xssProbe = '<img src="x" onerror="window.__xss = 1"><script>window.__xss = 2</script>'

export const MOCK_TRIPS: UnlockedTrip[] = [
  {
    id: 'sample-a',
    title: 'Sample Trip A: Meridian Loop',
    summary:
      'A **placeholder** loop between three made-up harbors. Real copy arrives from the API once a stage is solved.',
    season: 'Any season',
    days: 6,
    route: [
      [1.9, -1.2],
      [0.4, 0.6],
      [-1.1, -0.9],
    ],
    stops: [
      {
        id: 'port-null',
        name: 'Port Null',
        lat: 1.9,
        lng: -1.2,
        nights: 2,
        body: `### Port Null\n\nA fictional harbor used to preview the stop panel.\n\n- Walk the *imaginary* seawall\n- Eat at a placeholder cafe\n- Read more on [example.com](https://example.com)\n\n${xssProbe}`,
        photos: [photo('a1', 'Placeholder harbor at dawn'), photo('a2', 'Placeholder boats'), photo('a3', 'Placeholder street')],
      },
      {
        id: 'lantern-key',
        name: 'Lantern Key',
        lat: 0.4,
        lng: 0.6,
        nights: 2,
        body: '### Lantern Key\n\nA made-up island with a made-up lighthouse.\n\n> Placeholder quote for typography checks.',
        photos: [photo('a4', 'Placeholder lighthouse'), photo('a5', 'Placeholder shoreline')],
      },
      {
        id: 'driftwood-shoals',
        name: 'Driftwood Shoals',
        lat: -1.1,
        lng: -0.9,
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
      [-2.6, 2.1],
      [-2.75, 2.35],
    ],
    stops: [
      {
        id: 'old-quarter',
        name: 'Old Quarter',
        lat: -2.6,
        lng: 2.1,
        nights: 2,
        body: '### Old Quarter\n\nPlaceholder streets for testing **rich text** and photo credits.',
        photos: [photo('b1', 'Placeholder plaza'), photo('b2', 'Placeholder market')],
      },
      {
        id: 'hill-market',
        name: 'Hill Market',
        lat: -2.75,
        lng: 2.35,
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
      [3.2, 1.0],
      [2.4, 2.6],
      [1.2, 3.4],
    ],
    parts: { unlocked: 3, total: 3 },
    stops: [
      {
        id: 'equator-station',
        name: 'Equator Station',
        lat: 3.2,
        lng: 1.0,
        part: 1,
        nights: 3,
        body: '### Equator Station\n\nPart one of a placeholder route.',
        photos: [photo('c1', 'Placeholder station')],
      },
      {
        id: 'saltglass-bay',
        name: 'Saltglass Bay',
        lat: 2.4,
        lng: 2.6,
        part: 2,
        nights: 3,
        body: '### Saltglass Bay\n\nPart two of a placeholder route.',
        photos: [photo('c2', 'Placeholder bay'), photo('c3', 'Placeholder dunes')],
      },
      {
        id: 'far-lighthouse',
        name: 'Far Lighthouse',
        lat: 1.2,
        lng: 3.4,
        part: 3,
        nights: 3,
        body: '### Far Lighthouse\n\nPart three of a placeholder route.',
        photos: [photo('c4', 'Placeholder cliffs')],
      },
    ],
  },
]
