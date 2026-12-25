import { useRef, useState, type KeyboardEvent } from 'react'
import type { Photo } from '../api/types'
import { prefersReducedMotion } from '../motion'

function Slide({ photo }: { photo: Photo }) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  return (
    <>
      {failed ? (
        <div className="photo-missing" role="img" aria-label={photo.alt}>
          Couldn't load this photo.
        </div>
      ) : (
        <img
          src={photo.url}
          alt={photo.alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={loaded ? undefined : 'is-loading'}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      <figcaption>
        {photo.credit}
        {photo.license && ` · ${photo.license}`}
        {photo.source && /^https?:\/\//.test(photo.source) && (
          <>
            {' · '}
            <a href={photo.source} target="_blank" rel="noopener noreferrer">
              source
            </a>
          </>
        )}
      </figcaption>
    </>
  )
}

export function PhotoCarousel({ photos }: { photos: Photo[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  if (!photos.length) return null

  const go = (next: number) => {
    const track = trackRef.current
    if (!track) return
    const clamped = Math.max(0, Math.min(photos.length - 1, next))
    track.scrollTo({ left: clamped * track.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(index + 1)
    else if (e.key === 'ArrowLeft') go(index - 1)
    else return
    e.preventDefault()
  }

  return (
    <div className="carousel" role="region" aria-roledescription="carousel" aria-label="Photos">
      <div
        className="carousel-track"
        ref={trackRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          const track = e.currentTarget
          setIndex(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)))
        }}
      >
        {photos.map((photo, i) => (
          <figure
            key={`${photo.url}-${i}`}
            className="carousel-slide"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${photos.length}`}
          >
            <Slide photo={photo} />
          </figure>
        ))}
      </div>
      {photos.length > 1 && (
        <div className="carousel-controls">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous photo">
            ←
          </button>
          <span aria-live="polite">
            {index + 1} / {photos.length}
          </span>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index >= photos.length - 1}
            aria-label="Next photo"
          >
            →
          </button>
        </div>
      )}
    </div>
  )
}
