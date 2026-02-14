import { create } from 'zustand'
import { api } from '@/services/api'

export interface WatchlistRow {
  id: number
  name: string
  sortOrder: number
  createdAt: string
}

export interface WatchlistItemRow {
  id: number
  watchlistId: number
  instrumentToken: number
  exchange: string
  tradingsymbol: string
  sortOrder: number
}

interface WatchlistState {
  watchlists: WatchlistRow[]
  items: Record<number, WatchlistItemRow[]>
  loading: boolean

  fetchAll: () => Promise<void>
  fetchItems: (watchlistId: number) => Promise<void>
  create: (name: string) => Promise<WatchlistRow | null>
  remove: (id: number) => Promise<void>
  addItem: (watchlistId: number, item: { instrumentToken: number; exchange: string; tradingsymbol: string }) => Promise<void>
  removeItem: (watchlistId: number, itemId: number) => Promise<void>
}

export const useWatchlistStore = create<WatchlistState>((set) => ({
  watchlists: [],
  items: {},
  loading: false,

  fetchAll: async () => {
    set({ loading: true })
    try {
      const res = await api.get<WatchlistRow[]>('/watchlists')
      set({ watchlists: res.data ?? [], loading: false })
    } catch { set({ loading: false }) }
  },

  fetchItems: async (watchlistId) => {
    const res = await api.get<WatchlistItemRow[]>(`/watchlists/${watchlistId}/items`)
    if (res.data) {
      set((s) => ({ items: { ...s.items, [watchlistId]: res.data! } }))
    }
  },

  create: async (name) => {
    const res = await api.post<WatchlistRow>('/watchlists', { name })
    if (res.data) {
      set((s) => ({ watchlists: [...s.watchlists, res.data!] }))
      return res.data
    }
    return null
  },

  remove: async (id) => {
    await api.delete(`/watchlists/${id}`)
    set((s) => ({ watchlists: s.watchlists.filter((w) => w.id !== id) }))
  },

  addItem: async (watchlistId, item) => {
    const res = await api.post<WatchlistItemRow>(`/watchlists/${watchlistId}/items`, item)
    if (res.data) {
      set((s) => ({
        items: { ...s.items, [watchlistId]: [...(s.items[watchlistId] ?? []), res.data!] },
      }))
    }
  },

  removeItem: async (watchlistId, itemId) => {
    await api.delete(`/watchlists/${watchlistId}/items/${itemId}`)
    set((s) => ({
      items: { ...s.items, [watchlistId]: (s.items[watchlistId] ?? []).filter((i) => i.id !== itemId) },
    }))
  },
}))
