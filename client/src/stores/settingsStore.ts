import { create } from 'zustand'

interface SettingsState {
  settings: Record<string, unknown>
  loaded: boolean
  setSettings: (settings: Record<string, unknown>) => void
  setSetting: (key: string, value: unknown) => void
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: {},
  loaded: false,
  setSettings: (settings) => set({ settings, loaded: true }),
  setSetting: (key, value) =>
    set((s) => ({ settings: { ...s.settings, [key]: value } })),
}))
