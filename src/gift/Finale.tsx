import { useEffect, useRef, useState } from 'react'
import type { ApiClient } from '../api/client'
import { isUnlocked, type Trip, type UnlockedTrip } from '../api/types'
import { prefersReducedMotion } from '../motion'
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
  const rootRef = useRef<HTMLDivElement>(null)
  const bannerRef = useRef<HTMLDivElement>(null)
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

  // Bring the banner into view once the pick is saved; on phones the confirm bar sits far below it.
  const justChose = status.kind === 'done' && status.sent !== null
  useEffect(() => {
    if (!justChose) return
    rootRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    bannerRef.current?.focus({ preventScroll: true })
  }, [justChose])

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
    <div ref={rootRef} className="finale" role="dialog" aria-modal="true" aria-labelledby="finale-title" data-testid="finale">
      {chosenId && (
        <div ref={bannerRef} className="xmas" role="status" tabIndex={-1}>
          <p className="xmas-title">
            <span>MERRY CHRISTMAS</span> <span>JAKE SANS</span>
          </p>
          <p className="xmas-from">from mike</p>
        </div>
      )}
      <header className="finale-head">
        <div className="finale-nav">
          <button type="button" className="btn btn-quiet" onClick={onBack}>
            ← Trips
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Terminal
          </button>
        </div>
        <h2 id="finale-title" ref={headingRef} tabIndex={-1}>
          {chosenId ? 'Your pick' : 'Pick your trip'}
        </h2>
        <p className="finale-lede">
          {status.kind === 'done'
            ? `You picked ${status.trip.title}.${status.sent === false ? ' Make sure you tell them.' : ''}`
            : 'You unlocked every trip. Which one do you want to take?'}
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
              <p className="trip-season">
                <strong>When to go.</strong> {trip.season}
              </p>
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
                  Pick this one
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
            {status.kind === 'error' ? "Couldn't save your pick. Try again?" : `Go with ${status.trip.title}?`}
          </p>
          <div className="confirm-actions">
            <button
              ref={confirmRef}
              type="button"
              className="btn btn-primary"
              disabled={status.kind === 'sending'}
              onClick={() => void lockIn(status.trip)}
            >
              {status.kind === 'sending' ? 'Saving…' : 'Yes, this one'}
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
