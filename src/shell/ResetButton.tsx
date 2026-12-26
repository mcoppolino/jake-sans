import { useEffect, useState } from 'react'

// Everything this site stores uses this prefix. The origin (mcoppolino.github.io) is shared with
// other pages, so only our own keys are removed.
const PREFIX = 'tty.'

function clearSiteStorage(): void {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key)
    } catch {
      // Storage can be unavailable (private mode); nothing to clear then.
    }
  }
}

/** Two taps: "reset" arms it, "sure?" clears saved progress and reloads to the login screen. */
export function ResetButton() {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const id = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(id)
  }, [armed])

  return (
    <button
      type="button"
      className="reset"
      data-armed={armed}
      title={armed ? 'Tap again to clear saved progress and log out' : 'Clear saved progress and log out'}
      onClick={() => {
        if (!armed) {
          setArmed(true)
          return
        }
        clearSiteStorage()
        window.location.reload()
      }}
    >
      {armed ? 'sure?' : 'reset'}
    </button>
  )
}
