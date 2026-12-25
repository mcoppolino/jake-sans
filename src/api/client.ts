import type { CompleteResponse, ExecResponse, GiftResponse, LoginResponse, SessionResponse } from './types'

export type ApiErrorKind = 'auth' | 'rate' | 'network' | 'server'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number
  /** Seconds to wait before retrying, from a 429 `Retry-After` header. */
  readonly retryAfter?: number

  constructor(kind: ApiErrorKind, status: number, message: string, retryAfter?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.retryAfter = retryAfter
  }
}

export interface TokenStore {
  get(): string | null
  set(token: string): void
  clear(): void
}

export function storageTokenStore(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined, key = 'tty.session'): TokenStore {
  let memory: string | null = null
  return {
    get() {
      try {
        return storage?.getItem(key) ?? memory
      } catch {
        return memory
      }
    },
    set(token) {
      memory = token
      try {
        storage?.setItem(key, token)
      } catch {
        // Storage can be unavailable (private mode, quota); keep the token in memory.
      }
    },
    clear() {
      memory = null
      try {
        storage?.removeItem(key)
      } catch {
        // ignore
      }
    },
  }
}

export interface ApiClientOptions {
  base: string
  store: TokenStore
  fetch?: typeof fetch
  timeoutMs?: number
}

export interface ApiClient {
  hasSession(): boolean
  login(username: string, password: string): Promise<LoginResponse>
  session(): Promise<SessionResponse>
  exec(line: string): Promise<ExecResponse>
  /** Ctrl+C: cancels a pending password prompt or pager on the server. */
  interrupt(): Promise<ExecResponse>
  gift(): Promise<GiftResponse>
  /** Tab completion for the last word of `line`. */
  complete(line: string): Promise<CompleteResponse>
  /** Reports the finale choice. Resolves false when the server has no such endpoint. */
  choose(tripId: string): Promise<boolean>
  logout(): void
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)
  const date = Date.parse(value)
  if (Number.isNaN(date)) return undefined
  return Math.max(0, Math.ceil((date - Date.now()) / 1000))
}

function errorMessage(data: unknown): string | undefined {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error
  return undefined
}

export function createApiClient({ base, store, fetch: fetchImpl, timeoutMs = 20_000 }: ApiClientOptions): ApiClient {
  const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init))
  const root = base.replace(/\/+$/, '')

  // The server rotates the token on every call, so authorized requests run one at a time.
  let chain: Promise<unknown> = Promise.resolve()
  function queued<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task, task)
    chain = next.catch(() => undefined)
    return next
  }

  async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown, auth = false): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (auth) {
      const token = store.get()
      if (!token) throw new ApiError('auth', 401, 'Not logged in')
      headers.Authorization = `Bearer ${token}`
    }

    let res: Response
    try {
      res = await doFetch(`${root}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      throw new ApiError('network', 0, 'Connection lost')
    }

    const data: unknown = await res.json().catch(() => null)
    if (!res.ok) {
      const message = errorMessage(data) ?? (res.statusText || `HTTP ${res.status}`)
      if (res.status === 401) {
        if (auth) store.clear()
        throw new ApiError('auth', 401, message)
      }
      if (res.status === 429) throw new ApiError('rate', 429, message, parseRetryAfter(res.headers.get('Retry-After')))
      throw new ApiError('server', res.status, message)
    }
    if (data === null || typeof data !== 'object') throw new ApiError('server', res.status, 'Bad response')
    return data as T
  }

  return {
    hasSession: () => store.get() !== null,

    login: (username, password) =>
      queued(async () => {
        const res = await request<LoginResponse>('POST', '/api/login', { username, password })
        store.set(res.token)
        return res
      }),

    session: () => queued(() => request<SessionResponse>('GET', '/api/session', undefined, true)),

    exec: (line) =>
      queued(async () => {
        const res = await request<ExecResponse>('POST', '/api/exec', { line }, true)
        if (typeof res.token === 'string' && res.token) store.set(res.token)
        return res
      }),

    interrupt: () =>
      queued(async () => {
        const res = await request<ExecResponse>('POST', '/api/exec', { line: '', signal: 'INT' }, true)
        if (typeof res.token === 'string' && res.token) store.set(res.token)
        return res
      }),

    gift: () => queued(() => request<GiftResponse>('GET', '/api/gift', undefined, true)),

    complete: (line) =>
      queued(async () => {
        const res = await request<Partial<CompleteResponse>>('POST', '/api/complete', { line }, true)
        const candidates = Array.isArray(res.candidates) ? res.candidates.filter((c) => typeof c === 'string') : []
        return { candidates, common: typeof res.common === 'string' ? res.common : '' }
      }),

    choose: (tripId) =>
      queued(async () => {
        try {
          await request('POST', '/api/choose', { tripId }, true)
          return true
        } catch (err) {
          if (err instanceof ApiError && (err.status === 404 || err.status === 405)) return false
          throw err
        }
      }),

    logout: () => store.clear(),
  }
}
