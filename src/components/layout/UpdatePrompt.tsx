import { useEffect } from 'react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** Asks before reloading into a new version, so nobody loses a half-filled form. */
export function UpdatePrompt() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  useEffect(() => {
    if (!needRefresh) return
    toast('A new version is ready', { id: 'update', duration: Infinity, action: { label: 'Update', onClick: () => void updateServiceWorker(true) } })
  }, [needRefresh, updateServiceWorker])
  return null
}
