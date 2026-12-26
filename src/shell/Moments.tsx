import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../motion'
import type { UnlockInfo } from './progress'

const GLYPHS = '▓▒░<>/\\[]{}#*+=?'

/** Text that resolves from noise into the real string, left to right. */
export function ScrambleText({ text, duration = 900, delay = 0 }: { text: string; duration?: number; delay?: number }) {
  const reduced = prefersReducedMotion()
  const [shown, setShown] = useState('')

  useEffect(() => {
    if (reduced) return
    const chars = Array.from(text)
    const start = performance.now() + delay
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      const revealed = Math.floor(t * chars.length)
      setShown(
        chars
          .map((ch, i) => (i < revealed || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join(''),
      )
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [text, duration, delay, reduced])

  return (
    <>
      <span className="visually-hidden">{text}</span>
      <span aria-hidden="true">{reduced ? text : shown}</span>
    </>
  )
}

export function AccessGranted({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, prefersReducedMotion() ? 1800 : 3200)
    return () => clearTimeout(id)
  }, [onDone])

  return (
    <div className="access" role="status">
      <p className="access-title">
        <ScrambleText text="ACCESS GRANTED" duration={700} />
      </p>
      <p className="access-sub">You're in. Each stage you solve from here unlocks a trip.</p>
    </div>
  )
}

export function UnlockCard({
  info,
  total,
  finished,
  onOpen,
  onFinale,
  onClose,
}: {
  info: UnlockInfo
  total: number
  finished: boolean
  onOpen: () => void
  onFinale: () => void
  onClose: () => void
}) {
  const { trip, index, part, newStopIds } = info
  const primary = useRef<HTMLButtonElement>(null)
  const fresh = new Set(newStopIds)
  const status = part && trip.parts
    ? `Part ${part} of ${trip.parts.total} unlocked`
    : `Trip ${index + 1} of ${total} unlocked`

  useEffect(() => {
    primary.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="unlock-backdrop" aria-hidden="true" onClick={onClose} />
      <section className="unlock" role="dialog" aria-modal="false" aria-labelledby="unlock-title">
        <h2 id="unlock-title" className="unlock-title">
          <ScrambleText text={trip.title} delay={150} />
        </h2>
        <p className="unlock-status">{status}</p>
        <p className="unlock-meta">{trip.days} days</p>
        <p className="trip-season">
          <strong>When we'd go.</strong> {trip.season}
        </p>
        <ol className="unlock-route" aria-label="Stops">
          {trip.stops.map((stop) => (
            <li key={stop.id} className={fresh.has(stop.id) ? 'is-new' : undefined}>
              {stop.name}
            </li>
          ))}
        </ol>
        <div className="unlock-actions">
          {finished ? (
            <>
              <button ref={primary} type="button" className="btn btn-primary" onClick={onFinale}>
                Pick a trip
              </button>
              <button type="button" className="btn" onClick={onOpen}>
                See all trips
              </button>
            </>
          ) : (
            <button ref={primary} type="button" className="btn btn-primary" onClick={onOpen}>
              See the trip
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Back to terminal
          </button>
        </div>
      </section>
    </>
  )
}
