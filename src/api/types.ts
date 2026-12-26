export interface Progress {
  /** 0 is the entry stage; 1..n each unlock a trip. */
  exercise: number
  part?: number
}

export interface LoginResponse {
  token: string
  motd: string
}

export interface SessionResponse {
  prompt: string
  progress: Progress
  motd: string
}

export interface SolvedEvent {
  type: 'solved'
  exercise: number
  part?: number
}

export type ExecEvent = SolvedEvent

export interface ExecResponse {
  output: string
  prompt: string
  token: string
  /** False while the server waits for a password: the next line must not be shown or saved. */
  echo?: boolean
  events?: ExecEvent[]
}

export interface CompleteResponse {
  candidates: string[]
  common: string
}

export interface Photo {
  url: string
  alt: string
  credit: string
  license?: string
  /** Page the photo came from, for attribution. */
  source?: string
}

export interface Stop {
  id: string
  name: string
  lat: number
  lng: number
  part?: number
  nights: number
  body: string
  photos: Photo[]
}

export interface LockedTrip {
  id: string
  unlocked: false
}

export interface UnlockedTrip {
  id: string
  unlocked?: true
  title: string
  summary: string
  season: string
  days: number
  route: [number, number][]
  stops: Stop[]
  /** Optional: present on trips that decrypt in several parts. */
  parts?: { unlocked: number; total: number }
}

export type Trip = LockedTrip | UnlockedTrip

export interface GiftResponse {
  trips: Trip[]
}

export function isUnlocked(trip: Trip): trip is UnlockedTrip {
  return trip.unlocked !== false && 'title' in trip
}

export function isComplete(trip: Trip): boolean {
  if (!isUnlocked(trip)) return false
  return !trip.parts || trip.parts.unlocked >= trip.parts.total
}
