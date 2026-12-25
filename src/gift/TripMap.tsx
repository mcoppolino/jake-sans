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
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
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
        icon: L.divIcon({ className: 'pin', html: `<span>${i + 1}</span>`, iconSize: [32, 32], iconAnchor: [16, 16] }),
        title: stop.name,
        alt: stop.name,
        keyboard: true,
        riseOnHover: true,
      })
      marker.on('click', () => onSelectRef.current(stop.id))
      marker.addTo(map)
      markers.set(stop.id, marker)
    })

    const points: L.LatLngExpression[] = [...trip.route, ...trip.stops.map((s): [number, number] => [s.lat, s.lng])]
    boundsRef.current = points.length ? L.latLngBounds(points) : null
    if (boundsRef.current) map.fitBounds(boundsRef.current, { padding: [PAD, PAD], maxZoom: 11 })
    else map.setView([20, 0], 2)
    mapRef.current = map
    panelOpenRef.current = false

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
