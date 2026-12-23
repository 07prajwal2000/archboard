import { useEffect } from 'react'
import { useStore } from '../core/store'

export type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

const STORAGE_KEY = 'archboard-theme'

export function getSystemTheme(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function getStoredThemePreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'system'
}

export function resolveTheme(pref: ThemePreference): Theme {
  return pref === 'system' ? getSystemTheme() : pref
}

export function applyTheme(theme: Theme) {
  if (typeof document !== 'undefined') {
    const bg = theme === 'dark' ? '#121316' : '#fafafa'
    const root = document.documentElement
    root.dataset.theme = theme
    root.style.backgroundColor = bg
    root.style.colorScheme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', bg)
  }
  if (useStore.getState().theme !== theme) {
    useStore.setState({ theme })
  }
}

export function setThemePreference(pref: ThemePreference) {
  try {
    if (pref === 'system') {
      window.localStorage.removeItem(STORAGE_KEY)
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref)
    }
  } catch {
    // Ignore storage errors.
  }
  applyTheme(resolveTheme(pref))
}

export function initTheme() {
  applyTheme(resolveTheme(getStoredThemePreference()))
}

export function toggleTheme() {
  const next: Theme = useStore.getState().theme === 'dark' ? 'light' : 'dark'
  setThemePreference(next)
}

/** Tracks system theme changes while following system. Initial paint is handled by public/theme-init.js. */
export function useThemeSync() {
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (getStoredThemePreference() === 'system') {
        applyTheme(mq.matches ? 'dark' : 'light')
      }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
}

export function useTheme(): Theme {
  return useStore((s) => s.theme)
}
