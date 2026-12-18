import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// 同步根元素主题类与首屏底色，避免切换时闪白
function applyTheme(theme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.backgroundColor = theme === 'dark' ? '#0f0f14' : '#ffffff'
}

export const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: 'dark',
      toggleTheme: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark'
        set({ theme: next })
        applyTheme(next)
      },
      setTheme: (theme) => {
        set({ theme })
        applyTheme(theme)
      },
      initTheme: () => {
        applyTheme(get().theme)
      },
    }),
    { name: 'atoms-theme' }
  )
)
