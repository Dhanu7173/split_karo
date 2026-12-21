import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'sonner'
import { UpdatePrompt } from '@/components/layout/UpdatePrompt'
import { AuthProvider } from '@/contexts/AuthContext'
import { listenForInstallPrompt } from '@/hooks/useInstall'
import { persistOptions, queryClient } from '@/lib/queryClient'
import { router } from '@/routes'
import './index.css'

listenForInstallPrompt()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Stored data shows at once, then is refetched: it may have changed while the app was closed. */}
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={() => queryClient.invalidateQueries()}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toaster position="top-center" theme="light" toastOptions={{ style: { fontFamily: "'Figtree Variable', sans-serif", borderRadius: 14 } }} />
        <UpdatePrompt />
      </AuthProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
)
