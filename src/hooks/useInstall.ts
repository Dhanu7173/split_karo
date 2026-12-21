import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt: () => Promise<void> }
let deferred: InstallEvent | null = null
const listeners = new Set<() => void>()
const set = (event: InstallEvent | null) => {
  deferred = event
  listeners.forEach((l) => l())
}

/** Called at startup: browsers fire this event once, often before React renders. */
export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    set(e as InstallEvent)
  })
  window.addEventListener('appinstalled', () => set(null))
}

export function useInstall() {
  const event = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => deferred)
  return {
    install: event ? async () => { await event.prompt(); set(null) } : null,
    installed: window.matchMedia('(display-mode: standalone)').matches,
    isIos: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  }
}
