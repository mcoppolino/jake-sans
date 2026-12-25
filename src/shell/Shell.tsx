import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, type ApiClient } from '../api/client'
import { isUnlocked, type Progress, type SolvedEvent, type Trip } from '../api/types'
import { ErrorBoundary } from '../ErrorBoundary'
import { loadTildeFont } from '../fonts'
import { prefersReducedMotion } from '../motion'
import { KEYS, TerminalSession } from '../terminal/TerminalSession'
import { AccessGranted, UnlockCard } from './Moments'
import { allComplete, findUnlock, tripState, type UnlockInfo } from './progress'

const GiftView = lazy(() => import('../gift/GiftView'))
const Finale = lazy(() => import('../gift/Finale'))

type View = 'terminal' | 'gift' | 'finale'

const MARK = { locked: '□', partial: '◧', complete: '■' } as const

type TouchKey = { label: string; title: string; key?: string; text?: string }

const ARROW_KEYS: readonly TouchKey[] = [
  { label: '↑', title: 'Previous command', key: KEYS.up },
  { label: '↓', title: 'Next command', key: KEYS.down },
  { label: '←', title: 'Cursor left', key: KEYS.left },
  { label: '→', title: 'Cursor right', key: KEYS.right },
  { label: 'Tab', title: 'Complete the command or file name', key: '\t' },
]

// Characters that sit on the second or third page of most phone keyboards.
const SYMBOL_KEYS: readonly TouchKey[] = [
  ...['/', '-', '|', '>', '~', '.', '{', '}', "'", '$'].map((ch) => ({ label: ch, title: `Type ${ch}`, text: ch })),
  { label: '^C', title: 'Cancel line', key: KEYS.interrupt },
  { label: '^L', title: 'Clear screen', key: KEYS.clear },
]

/** Parts in a multi-part stage; the trip only reports it once its first part is unlocked. */
function partsTotal(trips: readonly Trip[] | null, exercise: number): number {
  const trip = trips?.[exercise - 1]
  return trip && isUnlocked(trip) && trip.parts ? trip.parts.total : 3
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function useVisualViewport() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const update = () => {
      root.style.setProperty('--vvh', `${vv.height}px`)
      root.style.setProperty('--vvt', `${vv.offsetTop}px`)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      root.style.removeProperty('--vvh')
      root.style.removeProperty('--vvt')
    }
  }, [])
}

export default function Shell({ api, fresh, onExit }: { api: ApiClient; fresh: boolean; onExit: (notice?: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const touchInputRef = useRef<HTMLInputElement>(null)
  const sessionRef = useRef<TerminalSession | null>(null)
  const tripsRef = useRef<Trip[] | null>(null)

  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [unlock, setUnlock] = useState<UnlockInfo | null>(null)
  const [accessGranted, setAccessGranted] = useState(false)
  const [view, setView] = useState<View>('terminal')
  const [giftTab, setGiftTab] = useState(0)
  const [touchFocused, setTouchFocused] = useState(false)
  const [secretInput, setSecretInput] = useState(false)
  const [copyText, setCopyText] = useState<string | null>(null)

  const touch = useMemo(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, [])
  useVisualViewport()

  const applyTrips = useCallback((next: Trip[]) => {
    tripsRef.current = next
    setTrips(next)
  }, [])

  const refresh = useCallback(async (): Promise<Trip[] | null> => {
    try {
      const [session, gift] = await Promise.all([api.session(), api.gift()])
      setProgress(session.progress)
      applyTrips(gift.trips)
      return gift.trips
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'auth') onExit('session expired')
      return null
    }
  }, [api, applyTrips, onExit])

  const showUnlock = useCallback((info: UnlockInfo | null) => {
    if (!info) return
    sessionRef.current?.blur()
    setUnlock(info)
  }, [])

  const onSolved = useCallback(
    async (events: SolvedEvent[]) => {
      const session = sessionRef.current
      const event = events[events.length - 1]
      if (!session || !event) return
      const before = tripsRef.current

      if (event.exercise === 0) {
        await Promise.all([session.playDecrypt('unlocking your trips'), refresh()])
        setAccessGranted(true)
        return
      }

      const what = event.part ? `part ${event.part} of ${partsTotal(before, event.exercise)}` : `trip ${event.exercise}`
      const [, after] = await Promise.all([session.playDecrypt(`unlocking ${what}`), refresh()])
      if (after) {
        showUnlock(findUnlock(before, after, event))
        return
      }
      // The solve counted on the server; only loading the trip failed. Keep trying in the background.
      session.writeLine("\x1b[2mCouldn't load the new trip just now. Trying again in a moment…\x1b[0m")
      void (async () => {
        for (let attempt = 1; attempt <= 4; attempt += 1) {
          await sleep(3000 * attempt)
          const trips = await refresh()
          if (trips) {
            showUnlock(findUnlock(before, trips, event))
            return
          }
        }
      })()
    },
    [refresh, showUnlock],
  )

  // The terminal is created once per mount; callbacks reach the latest closures through this ref.
  const handlers = useRef({ onSolved, onExit })
  useEffect(() => {
    handlers.current = { onSolved, onExit }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let session: TerminalSession | null = null
    const fontSize = window.innerWidth < 640 ? 19 : window.innerWidth < 1100 ? 22 : 24

    const fontReady = Promise.all([
      document.fonts?.load(`${fontSize}px VT323`).catch(() => undefined),
      loadTildeFont(),
    ])
    void fontReady.then(async () => {
      if (cancelled) return
      session = new TerminalSession({
        container,
        api,
        touch,
        fontSize,
        reducedMotion: prefersReducedMotion(),
        onSolved: (events) => handlers.current.onSolved(events),
        onAuthLost: (message) => handlers.current.onExit(message),
        onBusyChange: setBusy,
        onLineChange: (line, cursor) => {
          const input = touchInputRef.current
          if (!input) return
          input.value = line
          input.setSelectionRange(cursor, cursor)
        },
        onPrompt: (echo) => {
          setSecretInput(!echo)
          const input = touchInputRef.current
          if (input?.value) session?.syncTouchLine(input.value, input.selectionStart ?? input.value.length)
        },
      })
      sessionRef.current = session
      session.focus()
      const started = await session.start(fresh)
      if (cancelled || !started) return
      setProgress(started.progress)
      setReady(true)
      try {
        const gift = await api.gift()
        if (cancelled) return
        applyTrips(gift.trips)
        // Nothing left to solve: start on the trips instead of the terminal.
        if (gift.trips.length && started.progress.exercise > gift.trips.length) {
          session.blur()
          setView('gift')
        }
      } catch {
        // The gift meter stays hidden until the next successful refresh.
      }
    })

    return () => {
      cancelled = true
      session?.dispose()
      sessionRef.current = null
    }
  }, [api, applyTrips, fresh, touch])

  useEffect(() => {
    document.title = 'tty1'
  }, [])

  const backToTerminal = useCallback(() => {
    setUnlock(null)
    setView('terminal')
    requestAnimationFrame(() => sessionRef.current?.focus())
  }, [])

  const openGift = useCallback((tab?: number) => {
    sessionRef.current?.blur()
    setUnlock(null)
    if (tab !== undefined) setGiftTab(tab)
    setView('gift')
  }, [])

  const openFinale = useCallback(() => {
    sessionRef.current?.blur()
    setUnlock(null)
    setView('finale')
  }, [])

  const dismissAccess = useCallback(() => setAccessGranted(false), [])

  function runHint() {
    const session = sessionRef.current
    if (!session?.run('hint')) return
    if (touchInputRef.current) touchInputRef.current.value = ''
    session.focus()
  }

  // Touch proxy input: the native field owns typing, the terminal mirrors it.
  function syncFromInput() {
    const input = touchInputRef.current
    if (input) sessionRef.current?.syncTouchLine(input.value, input.selectionStart ?? input.value.length)
  }

  function submitTouch(event: FormEvent) {
    event.preventDefault()
    const input = touchInputRef.current
    const session = sessionRef.current
    if (!input || !session?.isReady) return
    session.submitTouchLine(input.value)
    input.value = ''
  }

  function pressTouchKey(spec: TouchKey) {
    const input = touchInputRef.current
    const session = sessionRef.current
    if (!input || !session) return
    if (spec.text) {
      input.setRangeText(spec.text, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
      syncFromInput()
    } else if (spec.key) {
      const { line, cursor } = session.sendKey(spec.key)
      input.value = line
      input.setSelectionRange(cursor, cursor)
    }
    input.focus({ preventScroll: true })
  }

  async function pasteTouch() {
    const input = touchInputRef.current
    if (!input) return
    try {
      const text = (await navigator.clipboard.readText()).replace(/[\r\n]+/g, ' ')
      input.setRangeText(text, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
      syncFromInput()
    } catch {
      // Clipboard read was refused; nothing to paste.
    }
    input.focus({ preventScroll: true })
  }

  const renderKey = (spec: TouchKey) => (
    <button
      key={spec.label}
      type="button"
      title={spec.title}
      aria-label={spec.title}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => pressTouchKey(spec)}
    >
      {spec.label}
    </button>
  )

  const finished = allComplete(trips)
  const exercise = progress?.exercise ?? 0
  const total = trips?.length
  const stage = !progress
    ? '…'
    : exercise === 0
      ? 'STAGE 0'
      : finished || (total !== undefined && exercise > total)
        ? 'COMPLETE'
        : `STAGE ${exercise}${total ? `/${total}` : ''}${progress.part ? ` · PART ${progress.part} OF ${partsTotal(trips, exercise)}` : ''}`
  const showGift = exercise >= 1 && !!trips?.length
  const decrypted = trips?.filter((t) => tripState(t) !== 'locked').length ?? 0

  return (
    <div className={`shell${ready ? ' is-ready' : ''}${touch ? ' is-touch' : ''}`} data-view={view}>
      <header className="statusbar" aria-label="Session status">
        <span className="stage" data-testid="stage">
          {stage}
        </span>
        <span className="activity" data-on={busy} aria-hidden="true" />
        <div className="statusbar-actions">
          {finished && (
            <button type="button" className="btn btn-primary pick-trip" onClick={openFinale}>
              Pick a trip
            </button>
          )}
          {showGift && trips && (
            <button
              type="button"
              className="meter"
              onClick={() => openGift()}
              aria-label={`${decrypted} of ${trips.length} trips unlocked. Open trips.`}
            >
              <span className="meter-label">trips</span>
              <span className="meter-marks" aria-hidden="true">
                {trips.map((t) => (
                  <span key={t.id} data-state={tripState(t)}>
                    {MARK[tripState(t)]}
                  </span>
                ))}
              </span>
            </button>
          )}
          <button type="button" className="hint" onClick={runHint} disabled={!ready}>
            ? hint
          </button>
        </div>
      </header>

      <div
        className="term"
        onClick={() => (touch ? touchInputRef.current?.focus({ preventScroll: true }) : sessionRef.current?.focus())}
      >
        {/* No padding here: xterm's fit reads this element's size to work out rows and columns. */}
        <div className="term-host" ref={containerRef} />
      </div>

      {touch && (
        <form className="touchbar" onSubmit={submitTouch}>
          <input
            ref={touchInputRef}
            className="touch-input"
            // Password prompts use a masked native field so the on-screen keyboard skips suggestions.
            type={secretInput ? 'password' : 'text'}
            aria-label="Command"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="send"
            onInput={syncFromInput}
            onSelect={syncFromInput}
            onFocus={() => setTouchFocused(true)}
            onBlur={() => setTouchFocused(false)}
          />
          {!touchFocused && (
            <button type="button" className="tap-to-type" onClick={() => touchInputRef.current?.focus()}>
              Tap to type
            </button>
          )}
          <div className="touch-keys" role="toolbar" aria-label="Terminal keys">
            {ARROW_KEYS.map(renderKey)}
            <button
              type="button"
              className="key-word"
              title="Copy text from the terminal"
              onClick={() => setCopyText(sessionRef.current?.recentText() ?? '')}
            >
              Copy
            </button>
            <button type="button" className="key-word" title="Paste" onPointerDown={(e) => e.preventDefault()} onClick={() => void pasteTouch()}>
              Paste
            </button>
            {SYMBOL_KEYS.map(renderKey)}
          </div>
        </form>
      )}

      {copyText !== null && (
        <div className="copy-sheet" role="dialog" aria-modal="true" aria-labelledby="copy-title">
          <div className="copy-head">
            <p id="copy-title">Press and hold to select text, then copy it.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setCopyText(null)
                touchInputRef.current?.focus({ preventScroll: true })
              }}
            >
              Done
            </button>
          </div>
          <pre
            ref={(el) => {
              if (el) el.scrollTop = el.scrollHeight
            }}
          >
            {copyText || 'Nothing to copy yet.'}
          </pre>
        </div>
      )}

      {accessGranted && <AccessGranted onDone={dismissAccess} />}

      {unlock && trips && (
        <UnlockCard
          info={unlock}
          total={trips.length}
          finished={finished}
          onOpen={() => openGift(unlock.index)}
          onFinale={openFinale}
          onClose={backToTerminal}
        />
      )}

      {view !== 'terminal' && trips && (
        <ErrorBoundary
          fallback={(reset) => (
            <div className="overlay-error" role="alert">
              <p>Couldn't open your trips. Reloading usually fixes it, and your progress is saved.</p>
              <div className="confirm-actions">
                <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                  Reload
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => {
                    reset()
                    backToTerminal()
                  }}
                >
                  Back to terminal
                </button>
              </div>
            </div>
          )}
        >
          <Suspense fallback={<div className="overlay-loading">Loading…</div>}>
            {view === 'gift' ? (
              <GiftView
                trips={trips}
                tab={giftTab}
                onTab={setGiftTab}
                finished={finished}
                onClose={backToTerminal}
                onFinale={openFinale}
              />
            ) : (
              <Finale api={api} trips={trips} onBack={() => setView('gift')} onClose={backToTerminal} />
            )}
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
