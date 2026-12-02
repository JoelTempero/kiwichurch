import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import './styles/app.css'
import { installErrorBuffer } from './utils/errorBuffer'

// Capture runtime errors for bug reports (must run before render).
installErrorBuffer()

// Add app-mode class to body for styling
document.body.classList.add('app-mode')

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* v7_startTransition: navigating to a page that is still loading keeps the current
          page on screen instead of flashing the loading fallback */}
      <BrowserRouter future={{ v7_startTransition: true }}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
