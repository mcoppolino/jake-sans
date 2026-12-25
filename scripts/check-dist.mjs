// Fails the build if any dev-only mock content reached the production bundle.
// Why: the repo and bundle are public; only runtime API responses may carry trip content.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MOCK_TRIPS } from '../mock/data.ts'
import { MOCK_PASSWORD } from '../mock/mockApi.ts'

const dist = process.argv[2] ?? 'dist'
const markers = new Set(['__mock', 'mock server', `"${MOCK_PASSWORD}"`])
for (const trip of MOCK_TRIPS) {
  markers.add(trip.title)
  markers.add(trip.id)
  for (const stop of trip.stops) markers.add(stop.name)
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(html|js|css|json|svg|txt|map)$/.test(name)) yield path
  }
}

const hits = []
for (const file of files(dist)) {
  const text = readFileSync(file, 'utf8')
  for (const marker of markers) if (text.includes(marker)) hits.push(`${file}: ${marker}`)
}

if (hits.length) {
  console.error(`Mock content found in ${dist}/:\n${hits.join('\n')}`)
  process.exit(1)
}
console.log(`${dist}/ is clean (${markers.size} mock markers checked)`)
