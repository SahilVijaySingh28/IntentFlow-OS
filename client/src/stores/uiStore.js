import { create } from 'zustand'

function getInitialTheme() {
  try {
    return localStorage.getItem('intentflow.theme') || 'light'
  } catch {
    return 'light'
  }
}

export const useUiStore = create((set) => ({
  theme: getInitialTheme(),
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  intentPaletteOpen: false,

  toggleTheme: () => set((state) => {
    const theme = state.theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem('intentflow.theme', theme) } catch {}
    document.documentElement.dataset.theme = theme
    return { theme }
  }),
  setTheme: (theme) => {
    try { localStorage.setItem('intentflow.theme', theme) } catch {}
    document.documentElement.dataset.theme = theme
    set({ theme })
  },
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
  setIntentPaletteOpen: (intentPaletteOpen) => set({ intentPaletteOpen }),
}))
