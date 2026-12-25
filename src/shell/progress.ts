import { isComplete, isUnlocked, type SolvedEvent, type Trip, type UnlockedTrip } from '../api/types'

export type TripState = 'locked' | 'partial' | 'complete'

export function tripState(trip: Trip): TripState {
  if (!isUnlocked(trip)) return 'locked'
  return isComplete(trip) ? 'complete' : 'partial'
}

export function allComplete(trips: readonly Trip[] | null): boolean {
  return !!trips?.length && trips.every(isComplete)
}

export interface UnlockInfo {
  index: number
  trip: UnlockedTrip
  newStopIds: string[]
  part?: number
}

/** Works out which trip (or which part of it) a solve just revealed by diffing gift snapshots. */
export function findUnlock(before: readonly Trip[] | null, after: readonly Trip[], event: SolvedEvent): UnlockInfo | null {
  if (before) {
    for (let index = 0; index < after.length; index += 1) {
      const trip = after[index]
      if (!isUnlocked(trip)) continue
      const prev = before.find((t) => t.id === trip.id)
      const known = prev && isUnlocked(prev) ? new Set(prev.stops.map((s) => s.id)) : null
      const fresh = trip.stops.filter((s) => !known?.has(s.id))
      if (!known || fresh.length) {
        return { index, trip, newStopIds: fresh.map((s) => s.id), part: event.part ?? trip.parts?.unlocked }
      }
    }
  }
  const index = event.exercise - 1
  const trip = after[index]
  if (!trip || !isUnlocked(trip)) return null
  return { index, trip, newStopIds: trip.stops.map((s) => s.id), part: event.part ?? trip.parts?.unlocked }
}
