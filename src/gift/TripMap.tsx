import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import type { UnlockedTrip } from '../api/types'

const PAD = 56

/** How much of the map the stop panel covers: a right-hand card on wide screens, a bottom sheet on phones. */
function panelInsets(map: HTMLElement): { right: number; bottom: number } {
  const panel = map.parentElement?.querySelector<HTMLElement>('.stop-panel')
  if (!panel) return { right: 0, bottom: 0 }
  if (getComputedStyle(panel).position === 'fixed') {
    const mapRect = map.getBoundingClientRect()
    const bottom = Math.max(0, mapRect.bottom - (window.innerHeight - panel.offsetHeight))
    return { right: 0, bottom: bottom < map.clientHeight - 120 ? bottom : 0 }
  }
  return { right: Math.max(0, map.clientWidth - panel.offsetLeft), bottom: 0 }
}

const PIN = 32
/** Pins closer than this on screen get fanned out so each number stays readable and clickable. */
const CROWDED = 30

const pinIcon = (n: number, dx = 0, dy = 0) =>
  L.divIcon({ className: 'pin', html: `<span>${n}</span>`, iconSize: [PIN, PIN], iconAnchor: [PIN / 2 - dx, PIN / 2 - dy] })

/** Groups indexes of points that sit within `CROWDED` px of each other, transitively. */
function crowdedGroups(points: L.Point[]): number[][] {
  const seen = new Set<number>()
  const groups: number[][] = []
  points.forEach((_, start) => {
    if (seen.has(start)) return
    const group = [start]
    seen.add(start)
    for (let k = 0; k < group.length; k += 1) {
      points.forEach((p, j) => {
        if (!seen.has(j) && p.distanceTo(points[group[k]]) < CROWDED) {
          seen.add(j)
          group.push(j)
        }
      })
    }
    groups.push(group)
  })
  return groups
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export function TripMap({
  trip,
  selected,
  onSelect,
}: {
  trip: UnlockedTrip
  selected: string | null
  onSelect: (stopId: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef(new Map<string, L.Marker>())
  const boundsRef = useRef<L.LatLngBounds | null>(null)
  const panelOpenRef = useRef(false)
  const selectedRef = useRef(selected)
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
    selectedRef.current = selected
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const markers = markersRef.current
    // Controls sit on the left so the stop panel (right / bottom) never hides the OSM attribution.
    const map = L.map(container, { zoomControl: false, attributionControl: false, worldCopyJump: true })
    L.control.zoom({ position: 'topleft' }).addTo(map)
    L.control.attribution({ position: 'bottomleft' }).addTo(map)
    L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map)

    if (trip.route.length > 1) {
      L.polyline(trip.route, { color: '#04140a', weight: 7, opacity: 0.55, interactive: false }).addTo(map)
      L.polyline(trip.route, { color: '#8dffa8', weight: 3, dashArray: '1 9', lineCap: 'round', interactive: false }).addTo(map)
    }

    trip.stops.forEach((stop, i) => {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: pinIcon(i + 1),
        title: stop.name,
        alt: stop.name,
        keyboard: true,
        riseOnHover: true,
      })
      marker.on('click', () => onSelectRef.current(stop.id))
      marker.addTo(map)
      markers.set(stop.id, marker)
    })

    // Fan out crowded pins in a small ring, with a thin line back to where each stop really is.
    const leaders = L.layerGroup().addTo(map)
    const layout = () => {
      leaders.clearLayers()
      const at = trip.stops.map((s) => map.latLngToContainerPoint([s.lat, s.lng]))
      for (const group of crowdedGroups(at)) {
        const cx = group.reduce((sum, i) => sum + at[i].x, 0) / group.length
        const cy = group.reduce((sum, i) => sum + at[i].y, 0) / group.length
        // Room for the active pin's 1.18x scale plus a small gap between neighbors.
        const radius = Math.max(30, (group.length * (PIN + 16)) / (2 * Math.PI))
        group.forEach((i, k) => {
          const stop = trip.stops[i]
          const marker = markers.get(stop.id)
          if (!marker) return
          if (group.length === 1) {
            marker.setIcon(pinIcon(i + 1))
            return
          }
          const angle = -Math.PI / 2 + (2 * Math.PI * k) / group.length
          const target = L.point(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle))
          marker.setIcon(pinIcon(i + 1, target.x - at[i].x, target.y - at[i].y))
          L.polyline([[stop.lat, stop.lng], map.containerPointToLatLng(target)], {
            className: 'pin-leader',
            weight: 1,
            interactive: false,
          }).addTo(leaders)
        })
      }
      markers.forEach((marker, id) => marker.getElement()?.classList.toggle('is-active', id === selectedRef.current))
    }
    map.on('zoomend', layout)

    const points: L.LatLngExpression[] = [...trip.route, ...trip.stops.map((s): [number, number] => [s.lat, s.lng])]
    boundsRef.current = points.length ? L.latLngBounds(points) : null
    if (boundsRef.current) map.fitBounds(boundsRef.current, { padding: [PAD, PAD], maxZoom: 11 })
    else map.setView([20, 0], 2)
    mapRef.current = map
    panelOpenRef.current = false
    layout()

    const resize = new ResizeObserver(() => map.invalidateSize())
    resize.observe(container)
    return () => {
      resize.disconnect()
      map.remove()
      markers.clear()
      mapRef.current = null
    }
  }, [trip])

  useEffect(() => {
    const map = mapRef.current
    const container = containerRef.current
    markersRef.current.forEach((marker, id) => marker.getElement()?.classList.toggle('is-active', id === selected))
    if (!map || !container) return

    // Keep the route clear of the stop panel: refit when it opens or closes, pan when it switches stops.
    const { right, bottom } = panelInsets(container)
    const padding = { paddingTopLeft: [PAD, PAD] as L.PointTuple, paddingBottomRight: [PAD + right, PAD + bottom] as L.PointTuple }
    const open = selected !== null
    const marker = selected ? markersRef.current.get(selected) : undefined
    if (open !== panelOpenRef.current && boundsRef.current) {
      map.fitBounds(boundsRef.current, { ...padding, maxZoom: 11 })
    } else if (marker) {
      map.panInside(marker.getLatLng(), padding)
    }
    panelOpenRef.current = open
  }, [selected, trip])

  return <div className="map" ref={containerRef} data-testid="trip-map" />
}
