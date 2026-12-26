import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { isUnlocked, type Trip, type UnlockedTrip } from '../api/types'
import { prefersReducedMotion } from '../motion'
import { tripState } from '../shell/progress'
import { ResetButton } from '../shell/ResetButton'
import { Markdown } from './Markdown'
import { PhotoCarousel } from './PhotoCarousel'
import { TripMap } from './TripMap'

const nightsLabel = (n: number) => (n === 0 ? 'day trip' : `${n} ${n === 1 ? 'night' : 'nights'}`)

function StopPanel({
  trip,
  stopId,
  onSelect,
  onClose,
}: {
  trip: UnlockedTrip
  stopId: string
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const index = trip.stops.findIndex((s) => s.id === stopId)
  const stop = trip.stops[index]
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [stopId])

  if (!stop) return null
  const prev = trip.stops[index - 1]
  const next = trip.stops[index + 1]

  return (
    <aside className="stop-panel" aria-labelledby="stop-title" data-testid="stop-panel">
      <div className="stop-head">
        <h3 id="stop-title" ref={headingRef} tabIndex={-1}>
          {stop.name}
        </h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close stop details">
          ×
        </button>
      </div>
      <p className="stop-meta">
        Stop {index + 1} of {trip.stops.length} · {nightsLabel(stop.nights)}
      </p>
      <PhotoCarousel key={stop.id} photos={stop.photos} />
      <Markdown source={stop.body} />
      <nav className="stop-nav" aria-label="Other stops">
        <button type="button" className="btn btn-quiet" disabled={!prev} onClick={() => prev && onSelect(prev.id)}>
          {prev ? `← ${prev.name}` : 'First stop'}
        </button>
        <button type="button" className="btn btn-quiet" disabled={!next} onClick={() => next && onSelect(next.id)}>
          {next ? `${next.name} →` : 'Last stop'}
        </button>
      </nav>
    </aside>
  )
}

function TripDetail({ trip }: { trip: UnlockedTrip }) {
  const [selected, setSelected] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const select = (id: string) => {
    setSelected(id)
    // On phones the map sits above the stop list; bring it back into view beside the sheet.
    if (matchMedia('(max-width: 760px)').matches) {
      rootRef.current?.closest('.gift-body')?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    }
  }

  useEffect(() => {
    if (!selected) return
    // Capture phase so Escape closes the stop panel before it can close the whole gift view.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setSelected(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selected])

  const lockedParts = trip.parts ? Math.max(0, trip.parts.total - trip.parts.unlocked) : 0

  return (
    <div className="trip" ref={rootRef} data-has-panel={selected !== null}>
      <section className="trip-info">
        <h2>{trip.title}</h2>
        <p className="trip-meta">
          {trip.days} days · {trip.stops.length} {trip.stops.length === 1 ? 'stop' : 'stops'}
        </p>
        <p className="trip-season">
          <strong>When we'd go.</strong> {trip.season}
        </p>
        {lockedParts > 0 && trip.parts && (
          <p className="trip-parts">
            This is part {trip.parts.unlocked} of {trip.parts.total}. Solve the next part in the terminal to see the rest of the route.
          </p>
        )}
        <Markdown source={trip.summary} />
        <ol className="stop-list">
          {trip.stops.map((stop, i) => (
            <li key={stop.id}>
              <button type="button" aria-pressed={selected === stop.id} onClick={() => select(stop.id)}>
                <span className="stop-num">{i + 1}</span>
                <span className="stop-name">{stop.name}</span>
                <span className="stop-nights">{nightsLabel(stop.nights)}</span>
              </button>
            </li>
          ))}
          {Array.from({ length: lockedParts }, (_, i) => (
            <li key={`locked-${i}`} className="stop-locked" aria-label="Locked stop">
              <span className="stop-num">?</span>
              <span className="stop-name" aria-hidden="true">
                ▒▒▒▒▒▒▒▒▒
              </span>
            </li>
          ))}
        </ol>
      </section>
      <div className="trip-map">
        <TripMap trip={trip} selected={selected} onSelect={select} />
        {selected && (
          <StopPanel trip={trip} stopId={selected} onSelect={select} onClose={() => setSelected(null)} />
        )}
      </div>
    </div>
  )
}

function LockedTrip({ index, onClose }: { index: number; onClose: () => void }) {
  return (
    <div className="trip-locked">
      <div className="trip-locked-art" aria-hidden="true">
        <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice">
          <path d="M30 190 C 90 120, 150 200, 210 120 S 330 60, 370 90" />
          <circle cx="30" cy="190" r="9" />
          <circle cx="210" cy="120" r="9" />
          <circle cx="370" cy="90" r="9" />
        </svg>
        <div className="trip-locked-lines">
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="trip-locked-copy">
        <h2>Locked</h2>
        <p>Solve stage {index + 1} in the terminal to unlock this trip.</p>
        <button type="button" className="btn" onClick={onClose}>
          Back to terminal
        </button>
      </div>
    </div>
  )
}

export default function GiftView({
  trips,
  tab,
  onTab,
  finished,
  onClose,
  onFinale,
}: {
  trips: Trip[]
  tab: number
  onTab: (index: number) => void
  finished: boolean
  onClose: () => void
  onFinale: () => void
}) {
  const current = trips[Math.min(tab, trips.length - 1)]
  const closeRef = useRef<HTMLButtonElement>(null)
  const ids = useMemo(() => trips.map((_, i) => `trip-tab-${i}`), [trips])
  const activeIndex = Math.min(tab, trips.length - 1)

  // On phones the tab strip scrolls; keep the selected trip's tab on screen.
  useEffect(() => {
    document.getElementById(ids[activeIndex])?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeIndex, ids])

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function onTabKey(e: ReactKeyboardEvent, i: number) {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (i + delta + trips.length) % trips.length
    onTab(next)
    document.getElementById(ids[next])?.focus()
  }

  return (
    <div className="gift" role="dialog" aria-modal="true" aria-label="Gift" data-testid="gift-view">
      <header className="gift-bar">
        <button ref={closeRef} type="button" className="btn btn-quiet" onClick={onClose}>
          ← Terminal
        </button>
        <div className="gift-tabs" role="tablist" aria-label="Trips">
          {trips.map((trip, i) => {
            const state = tripState(trip)
            const active = trip === current
            return (
              <button
                key={trip.id}
                id={ids[i]}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="trip-panel"
                tabIndex={active ? 0 : -1}
                data-state={state}
                onClick={() => onTab(i)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                {isUnlocked(trip) ? trip.title : `Trip ${i + 1}`}
                {state !== 'complete' && (
                  <span className="tab-state">
                    {isUnlocked(trip) && trip.parts ? `part ${trip.parts.unlocked} of ${trip.parts.total}` : '(locked)'}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <div className="gift-bar-actions">
          {finished && (
            <button type="button" className="btn btn-primary" onClick={onFinale}>
              Pick a trip
            </button>
          )}
          <ResetButton />
        </div>
      </header>
      <div id="trip-panel" className="gift-body" role="tabpanel" aria-labelledby={ids[trips.indexOf(current)]}>
        {current && isUnlocked(current) ? (
          <TripDetail key={current.id} trip={current} />
        ) : (
          <LockedTrip index={trips.indexOf(current)} onClose={onClose} />
        )}
      </div>
    </div>
  )
}
