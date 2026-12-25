import { useEffect, useRef, useState } from 'react'
import type { ApiClient } from '../api/client'
import { isUnlocked, type Trip, type UnlockedTrip } from '../api/types'
import { Markdown } from './Markdown'
import { RouteGlyph } from './RouteGlyph'

const CHOICE_KEY = 'tty.choice'

function readChoice(): string | null {
  try {
    return localStorage.getItem(CHOICE_KEY)
  } catch {
    return null
  }
}

type Status = { kind: 'idle' } | { kind: 'confirm'; trip: UnlockedTrip } | { kind: 'sending'; trip: UnlockedTrip } | { kind: 'done'; trip: UnlockedTrip; sent: boolean | null } | { kind: 'error'; trip: UnlockedTrip }

export default function Finale({
  api,
  trips,
  onBack,
  onClose,
}: {
  api: ApiClient
  trips: Trip[]
  onBack: () => void
  onClose: () => void
}) {
  const unlocked = trips.filter(isUnlocked)
  const [status, setStatus] = useState<Status>(() => {
    const saved = unlocked.find((t) => t.id === readChoice())
    return saved ? { kind: 'done', trip: saved, sent: null } : { kind: 'idle' }
  })
  const headingRef = useRef<HTMLHeadingElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  useEffect(() => {
    if (status.kind === 'confirm') confirmRef.current?.focus()
  }, [status.kind])

  async function lockIn(trip: UnlockedTrip) {
    setStatus({ kind: 'sending', trip })
    try {
      const sent = await api.choose(trip.id)
      try {
        localStorage.setItem(CHOICE_KEY, trip.id)
      } catch {
        // The choice still shows for this visit.
      }
      setStatus({ kind: 'done', trip, sent })
    } catch {
      setStatus({ kind: 'error', trip })
    }
  }

  const chosenId = status.kind === 'done' ? status.trip.id : null

  return (
    <div className="finale" role="dialog" aria-modal="true" aria-labelledby="finale-title" data-testid="finale">
      <header className="finale-head">
        <div className="finale-nav">
          <button type="button" className="btn btn-quiet" onClick={onBack}>
            ← gift
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            terminal
          </button>
        </div>
        <h2 id="finale-title" ref={headingRef} tabIndex={-1}>
          {chosenId ? 'Locked in' : 'Choose your trip'}
        </h2>
        <p className="finale-lede">
          {status.kind === 'done'
            ? status.sent === false
              ? `${status.trip.title}. Tell them your pick.`
              : `${status.trip.title}. Your pick has been sent.`
            : `Every trip is decrypted. Pick the one you want to take.`}
        </p>
      </header>

      <div className="finale-grid">
        {unlocked.map((trip) => {
          const chosen = trip.id === chosenId
          return (
            <article key={trip.id} className="choice" data-chosen={chosen} data-dimmed={!!chosenId && !chosen}>
              <RouteGlyph trip={trip} />
              <h3>{trip.title}</h3>
              <p className="trip-meta">{trip.days} days</p>
              <p className="trip-season">{trip.season}</p>
              <Markdown source={trip.summary} />
              <ol className="choice-stops">
                {trip.stops.map((stop) => (
                  <li key={stop.id}>{stop.name}</li>
                ))}
              </ol>
              {!chosenId && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={status.kind === 'sending'}
                  onClick={() => setStatus({ kind: 'confirm', trip })}
                >
                  Choose this trip
                </button>
              )}
              {chosen && <p className="choice-badge">your pick</p>}
            </article>
          )
        })}
      </div>

      {(status.kind === 'confirm' || status.kind === 'sending' || status.kind === 'error') && (
        <div className="confirm" role="alertdialog" aria-labelledby="confirm-title">
          <p id="confirm-title">
            {status.kind === 'error' ? `Couldn't send your pick. Try again?` : `Lock in ${status.trip.title}?`}
          </p>
          <div className="confirm-actions">
            <button
              ref={confirmRef}
              type="button"
              className="btn btn-primary"
              disabled={status.kind === 'sending'}
              onClick={() => void lockIn(status.trip)}
            >
              {status.kind === 'sending' ? 'Sending…' : 'Lock it in'}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={status.kind === 'sending'}
              onClick={() => setStatus({ kind: 'idle' })}
            >
              Not yet
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
