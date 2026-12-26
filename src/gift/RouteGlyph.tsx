import type { UnlockedTrip } from '../api/types'

const W = 160
const H = 72
const PAD = 10

/** A tiny equirectangular sketch of a trip's route for overviews. */
export function RouteGlyph({ trip }: { trip: UnlockedTrip }) {
  const points = trip.route.length ? trip.route : trip.stops.map((s): [number, number] => [s.lat, s.lng])
  if (!points.length) return null

  const midLat = points.reduce((sum, [lat]) => sum + lat, 0) / points.length
  const k = Math.cos((midLat * Math.PI) / 180)
  const xs = points.map(([, lng]) => lng * k)
  const ys = points.map(([lat]) => -lat)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = Math.min((W - PAD * 2) / Math.max(maxX - minX, 1e-6), (H - PAD * 2) / Math.max(maxY - minY, 1e-6))
  const ox = (W - (maxX - minX) * scale) / 2
  const oy = (H - (maxY - minY) * scale) / 2
  const project = (lat: number, lng: number) => [ox + (lng * k - minX) * scale, oy + (-lat - minY) * scale] as const

  const path = points.map(([lat, lng]) => project(lat, lng).join(',')).join(' ')
  return (
    <svg className="route-glyph" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={path} />
      {trip.stops.map((stop) => {
        const [x, y] = project(stop.lat, stop.lng)
        return <circle key={stop.id} cx={x} cy={y} r={3.5} />
      })}
    </svg>
  )
}
