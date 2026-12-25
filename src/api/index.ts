import { createApiClient, storageTokenStore } from './client'

function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export const API_BASE: string = (import.meta.env.VITE_API_BASE ?? '').trim()

export const api = createApiClient({ base: API_BASE, store: storageTokenStore(safeLocalStorage()) })
