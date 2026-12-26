import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, type ApiClient } from '../api/client'

type Tone = 'dim' | 'err'
interface LogLine {
  id: number
  text: string
  tone?: Tone
}

type Stage = 'login' | 'password' | 'wait'

// Like PAM, a refusal never comes back instantly.
const FAIL_DELAY_MS = 900

let nextId = 0
const line = (text: string, tone?: Tone): LogLine => ({ id: nextId++, text, tone })

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function loginError(err: unknown): LogLine {
  if (err instanceof ApiError) {
    if (err.kind === 'auth') return line('Login incorrect', 'err')
    if (err.kind === 'rate') {
      return line(`Too many tries. Wait ${err.retryAfter ? `${err.retryAfter} seconds` : 'a minute'} and try again.`, 'err')
    }
    if (err.kind === 'network') return line("Can't reach the server. Check your connection and try again.", 'err')
  }
  return line("The server isn't responding. Try again in a minute.", 'err')
}

export default function LoginScreen({
  api,
  notice,
  onLogin,
}: {
  api: ApiClient
  notice?: string
  onLogin: () => void
}) {
  const [log, setLog] = useState<LogLine[]>(() => [
    line('vm tty1', 'dim'),
    line(''),
    ...(notice ? [line(notice, 'err'), line('')] : []),
  ])
  const [stage, setStage] = useState<Stage>('login')
  const [value, setValue] = useState('')
  const usernameRef = useRef('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (stage !== 'wait') inputRef.current?.focus()
  }, [stage])

  useEffect(() => {
    document.title = 'login'
  }, [])

  const append = (...lines: LogLine[]) => setLog((prev) => [...prev, ...lines])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const typed = value
    setValue('')

    if (stage === 'login') {
      append(line(`vm login: ${typed}`))
      usernameRef.current = typed.trim()
      if (usernameRef.current) setStage('password')
      return
    }

    if (stage === 'password') {
      append(line('Password: '))
      setStage('wait')
      const started = Date.now()
      try {
        await api.login(usernameRef.current, typed)
        onLogin()
      } catch (err) {
        await sleep(Math.max(0, FAIL_DELAY_MS - (Date.now() - started)))
        append(line(''), loginError(err), line(''))
        setStage('login')
      }
    }
  }

  const isPassword = stage === 'password'

  return (
    <main className="tty" onClick={() => inputRef.current?.focus()}>
      <div className="tty-log" role="log" aria-live="polite">
        {log.map((l) => (
          <p key={l.id} className={l.tone ? `tone-${l.tone}` : undefined}>
            {l.text || '\u00a0'}
          </p>
        ))}
      </div>
      {stage !== 'wait' && (
        <form className="tty-line" onSubmit={submit}>
          <span>{isPassword ? 'Password: ' : 'vm login: '}</span>
          <span className="tty-typed">{isPassword ? '' : value}</span>
          <span className="cursor" aria-hidden="true" />
          <input
            ref={inputRef}
            key={stage}
            className="tty-input"
            type={isPassword ? 'password' : 'text'}
            name={isPassword ? 'password' : 'username'}
            aria-label={isPassword ? 'Password' : 'Login'}
            autoComplete={isPassword ? 'current-password' : 'username'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onSelect={(e) => {
              const el = e.currentTarget
              const end = el.value.length
              if (el.selectionStart !== end) el.setSelectionRange(end, end)
            }}
          />
        </form>
      )}
    </main>
  )
}
