import { describe, expect, it } from 'vitest'
import { ApiError, createApiClient, storageTokenStore } from './client'

interface Call {
  url: string
  method: string
  auth: string | null
  body: unknown
}

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function setup(respond: (call: Call, index: number) => Response | Promise<Response>) {
  const calls: Call[] = []
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      auth: headers.get('Authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }
    calls.push(call)
    return respond(call, calls.length - 1)
  }
  const store = storageTokenStore(memoryStorage())
  const api = createApiClient({ base: 'https://api.example.test/', store, fetch })
  return { api, store, calls }
}

describe('api client', () => {
  it('logs in, stores the token and joins the base url', async () => {
    const { api, store, calls } = setup(() => json(200, { token: 't1', motd: 'hi' }))

    await expect(api.login('someone', 'pw')).resolves.toEqual({ token: 't1', motd: 'hi' })
    expect(calls[0]).toMatchObject({
      url: 'https://api.example.test/api/login',
      method: 'POST',
      auth: null,
      body: { username: 'someone', password: 'pw' },
    })
    expect(store.get()).toBe('t1')
    expect(api.hasSession()).toBe(true)
  })

  it('surfaces the server message on a failed login without storing anything', async () => {
    const { api, store } = setup(() => json(401, { error: 'Login incorrect' }))

    const err = await api.login('someone', 'nope').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ kind: 'auth', status: 401, message: 'Login incorrect' })
    expect(store.get()).toBeNull()
  })

  it('reports rate limiting with Retry-After seconds', async () => {
    const { api } = setup(() => json(429, { error: 'Too many attempts' }, { 'Retry-After': '30' }))

    await expect(api.login('someone', 'x')).rejects.toMatchObject({ kind: 'rate', status: 429, retryAfter: 30 })
  })

  it('sends the bearer token and stores the rotated token from every exec', async () => {
    const { api, store, calls } = setup((_, i) => json(200, { output: `out${i}`, prompt: '$ ', token: `t${i + 2}` }))
    store.set('t1')

    await api.exec('ls')
    await api.exec('pwd')

    expect(calls.map((c) => [c.auth, c.body])).toEqual([
      ['Bearer t1', { line: 'ls' }],
      ['Bearer t2', { line: 'pwd' }],
    ])
    expect(store.get()).toBe('t3')
  })

  it('sends Ctrl+C as an INT signal through exec and keeps the rotated token', async () => {
    const { api, store, calls } = setup(() => json(200, { output: '', prompt: '$ ', token: 't2', echo: true }))
    store.set('t1')

    await expect(api.interrupt()).resolves.toMatchObject({ prompt: '$ ', echo: true })
    expect(calls[0]).toMatchObject({ url: 'https://api.example.test/api/exec', auth: 'Bearer t1', body: { line: '', signal: 'INT' } })
    expect(store.get()).toBe('t2')
  })

  it('serializes concurrent calls so each one uses the latest token', async () => {
    const { api, store, calls } = setup(async (call, i) => {
      await new Promise((r) => setTimeout(r, i === 0 ? 20 : 0))
      if (call.url.endsWith('/api/gift')) return json(200, { trips: [] })
      return json(200, { output: '', prompt: '$ ', token: 'rotated' })
    })
    store.set('first')

    await Promise.all([api.exec('slow'), api.gift()])

    expect(calls.map((c) => c.auth)).toEqual(['Bearer first', 'Bearer rotated'])
  })

  it('clears the token when an authorized call returns 401', async () => {
    const { api, store } = setup(() => json(401, { error: 'expired' }))
    store.set('old')

    await expect(api.session()).rejects.toMatchObject({ kind: 'auth', message: 'expired' })
    expect(store.get()).toBeNull()
  })

  it('fails fast without a token and never calls the server', async () => {
    const { api, calls } = setup(() => json(200, {}))

    await expect(api.exec('ls')).rejects.toMatchObject({ kind: 'auth' })
    expect(calls).toHaveLength(0)
  })

  it('maps network failures and non-JSON responses to typed errors', async () => {
    const offline = setup(() => Promise.reject(new TypeError('Failed to fetch')))
    offline.store.set('t')
    await expect(offline.api.exec('ls')).rejects.toMatchObject({ kind: 'network', status: 0 })

    const broken = setup(() => new Response('<html>oops</html>', { status: 502, statusText: 'Bad Gateway' }))
    broken.store.set('t')
    await expect(broken.api.gift()).rejects.toMatchObject({ kind: 'server', status: 502, message: 'Bad Gateway' })
  })

  it('treats a missing choose endpoint as unsupported rather than an error', async () => {
    const { api, store } = setup(() => json(404, { error: 'not found' }))
    store.set('t')

    await expect(api.choose('trip-1')).resolves.toBe(false)
  })
})
