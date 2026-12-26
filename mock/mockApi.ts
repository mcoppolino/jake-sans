// Dev/preview-server middleware that imitates the private API with fictional data.
// It runs inside the Vite server process only and is never part of the client bundle.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type { ExecEvent, Trip } from '../src/api/types.ts'
import { MOCK_TRIPS } from './data.ts'

interface State {
  /** Current stage: 0 is the entry stage, 1..n unlock trips, n + 1 is done. */
  e: number
  /** Parts already decrypted on the current multi-part trip. */
  p: number
  /** Set while `su` waits for a password. */
  w?: 1
}

const LATENCY_MS = 120
/** Placeholder dev-only credentials; the real ones only exist in the private API. */
export const MOCK_USERNAME = 'user'
export const MOCK_PASSWORD = 'mock'
const C = { green: '\x1b[1;32m', blue: '\x1b[1;34m', dim: '\x1b[2m', amber: '\x1b[33m', reset: '\x1b[0m' }

const encode = (state: State) => `mock.${Buffer.from(JSON.stringify(state)).toString('base64url')}`

function decode(header: string | undefined): State | null {
  const token = header?.match(/^Bearer (mock\..+)$/)?.[1]
  if (!token) return null
  try {
    const state = JSON.parse(Buffer.from(token.slice(5), 'base64url').toString()) as State
    return Number.isInteger(state.e) && Number.isInteger(state.p) ? state : null
  } catch {
    return null
  }
}

const user = (s: State) => (s.e === 0 ? 'guest' : 'dev')
const prompt = (s: State) => (s.w ? 'Password: ' : `${C.green}${user(s)}@mock${C.reset}:${C.blue}~${C.reset}$ `)

function motd(s: State): string {
  const stage = s.e === 0 ? 'entry' : s.e > MOCK_TRIPS.length ? 'complete' : `${s.e}/${MOCK_TRIPS.length}`
  return [
    `${C.amber}mock server${C.reset} ${C.dim}· development only · fictional content${C.reset}`,
    '',
    `Logged in as ${user(s)}. Stage: ${stage}.`,
    `Type ${C.green}help${C.reset} for commands.`,
    '',
  ].join('\n')
}

function solve(s: State): { next: State; events: ExecEvent[]; output: string } {
  if (s.e === 0) {
    const next = { e: 1, p: 0 }
    return { next, events: [{ type: 'solved', exercise: 0 }], output: `access granted\n\n${motd(next)}` }
  }
  const trip = MOCK_TRIPS[s.e - 1]
  if (!trip) return { next: s, events: [], output: 'nothing left to solve\n' }
  if (trip.parts) {
    const part = s.p + 1
    const next = part >= trip.parts.total ? { e: s.e + 1, p: 0 } : { e: s.e, p: part }
    return { next, events: [{ type: 'solved', exercise: s.e, part }], output: 'correct\n' }
  }
  return { next: { e: s.e + 1, p: 0 }, events: [{ type: 'solved', exercise: s.e }], output: 'correct\n' }
}

function exec(s: State, line: string): { output: string; next: State; events?: ExecEvent[] } {
  const [cmd = '', ...args] = line.trim().split(/\s+/)
  switch (cmd) {
    case '':
      return { output: '', next: s }
    case 'help':
      return { output: 'commands: help ls cat pwd whoami echo clear hint submit su\n', next: s }
    case 'su':
      return { output: '', next: { ...s, w: 1 } }
    case 'ls':
      return { output: 'README\n', next: s }
    case 'cat':
      return args[0] === 'README'
        ? { output: 'Mock server for local development.\nRun `submit demo` to simulate solving the current stage.\n', next: s }
        : { output: `cat: ${args[0] ?? ''}: No such file or directory\n`, next: s }
    case 'pwd':
      return { output: `/home/${user(s)}\n`, next: s }
    case 'whoami':
      return { output: `${user(s)}\n`, next: s }
    case 'echo':
      return { output: `${args.join(' ')}\n`, next: s }
    case 'clear':
      return { output: '\x1b[H\x1b[2J', next: s }
    case 'hint':
      return { output: `${C.amber}hint:${C.reset} this is the mock server; try \`submit demo\`.\n`, next: s }
    case 'submit':
      return args[0] === 'demo' ? solve(s) : { output: 'submit: incorrect\n', next: s }
    default:
      return { output: `${cmd}: command not found\n`, next: s }
  }
}

const COMMANDS = ['help', 'ls', 'cat', 'pwd', 'whoami', 'echo', 'clear', 'hint', 'submit', 'su']
const FILES = ['README']

function complete(line: string) {
  const token = /[^\s|;&<>]*$/.exec(line)?.[0] ?? ''
  const head = line.slice(0, line.length - token.length)
  const pool = /(^|[|;&])\s*$/.test(head) ? COMMANDS : FILES
  const candidates = pool.filter((c) => c.startsWith(token)).sort()
  let common = candidates[0] ?? ''
  for (const c of candidates) while (!c.startsWith(common)) common = common.slice(0, -1)
  return { candidates, common }
}

function gift(s: State): Trip[] {
  return MOCK_TRIPS.map((trip, i) => {
    const stage = i + 1
    if (s.e > stage) return trip
    if (s.e === stage && trip.parts && s.p > 0) {
      return {
        ...trip,
        route: trip.route.slice(0, s.p),
        stops: trip.stops.filter((stop) => (stop.part ?? 1) <= s.p),
        parts: { unlocked: s.p, total: trip.parts.total },
      }
    }
    return { id: trip.id, unlocked: false }
  })
}

function photo(seed: string): string {
  let hue = 0
  for (const ch of seed) hue = (hue * 31 + ch.charCodeAt(0)) % 360
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${hue} 45% 32%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360} 50% 14%)"/>
</linearGradient><pattern id="p" width="48" height="48" patternUnits="userSpaceOnUse">
<path d="M48 0H0V48" fill="none" stroke="rgb(255 255 255 / 0.07)"/></pattern></defs>
<rect width="960" height="600" fill="url(#g)"/><rect width="960" height="600" fill="url(#p)"/>
<text x="480" y="312" text-anchor="middle" font-family="monospace" font-size="34" fill="rgb(255 255 255 / 0.75)">placeholder ${seed}</text>
</svg>`
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://mock.local')
  const route = `${req.method} ${url.pathname}`

  const photoMatch = url.pathname.match(/^\/photos\/([\w-]+)\.svg$/)
  if (req.method === 'GET' && photoMatch) {
    res.setHeader('Content-Type', 'image/svg+xml')
    res.end(photo(photoMatch[1]))
    return
  }
  if (!url.pathname.startsWith('/api/')) return next()

  await new Promise((r) => setTimeout(r, LATENCY_MS))

  if (route === 'POST /api/login') {
    const body = await readJson(req)
    if (body.username !== MOCK_USERNAME || body.password !== MOCK_PASSWORD) return send(res, 401, { error: 'Login incorrect' })
    const state = { e: 0, p: 0 }
    return send(res, 200, { token: encode(state), motd: motd(state) })
  }

  const state = decode(req.headers.authorization)
  if (!state) return send(res, 401, { error: 'session expired' })

  switch (route) {
    case 'GET /api/session': {
      const trip = MOCK_TRIPS[state.e - 1]
      const progress = trip?.parts ? { exercise: state.e, part: state.p + 1 } : { exercise: state.e }
      return send(res, 200, { prompt: prompt(state), progress, motd: motd(state) })
    }
    case 'POST /api/exec': {
      const body = await readJson(req)
      const { w, ...idle } = state
      const result: { output: string; next: State; events?: ExecEvent[] } =
        body.signal === 'INT'
          ? { output: '', next: idle }
          : w
            ? { output: 'su: Authentication failure\n', next: idle }
            : exec(state, typeof body.line === 'string' ? body.line : '')
      return send(res, 200, {
        output: result.output,
        prompt: prompt(result.next),
        token: encode(result.next),
        echo: !result.next.w,
        ...(result.events?.length ? { events: result.events } : {}),
      })
    }
    case 'POST /api/complete': {
      const body = await readJson(req)
      return send(res, 200, complete(typeof body.line === 'string' ? body.line : ''))
    }
    case 'GET /api/gift':
      return send(res, 200, { trips: gift(state) })
    case 'POST /api/choose':
      return send(res, 200, { ok: true })
    default:
      return send(res, 404, { error: 'not found' })
  }
}

export function mockApi(): Plugin {
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__mock', (req, res, next) => void handle(req, res, next))
    },
    configurePreviewServer(server) {
      server.middlewares.use('/__mock', (req, res, next) => void handle(req, res, next))
    },
  }
}
