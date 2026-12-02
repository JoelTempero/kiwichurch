import { Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { AppLayout } from '@/components/layout'
import { ProtectedRoute } from '@/components/auth'
import { ToastProvider, ScrollToTop, RouteErrorBoundary } from '@/components/common'
import { lazyWithRetry } from '@/utils/lazyWithRetry'
import { pageImports } from '@/routes/pageImports'

// Eager load critical pages
import { LoginPage } from '@/pages/LoginPage'
import { HomePage } from '@/pages/HomePage'

// Lazy load other pages — wrapped so a failed chunk load (the post-deploy
// stale-SW scenario) auto-reloads once instead of white-screening.
const EventsPage = lazyWithRetry(pageImports.EventsPage)
const GroupsPage = lazyWithRetry(pageImports.GroupsPage)
const GroupDetailPage = lazyWithRetry(pageImports.GroupDetailPage)
const KetePage = lazyWithRetry(pageImports.KetePage)
const KetePostPage = lazyWithRetry(pageImports.KetePostPage)
const KetePostEditor = lazyWithRetry(pageImports.KetePostEditor)
const ProfilePage = lazyWithRetry(pageImports.ProfilePage)
const HostingPage = lazyWithRetry(pageImports.HostingPage)
const SettingsPage = lazyWithRetry(pageImports.SettingsPage)
const DirectoryPage = lazyWithRetry(pageImports.DirectoryPage)
const DirectMessagesPage = lazyWithRetry(pageImports.DirectMessagesPage)
const ConversationPage = lazyWithRetry(pageImports.ConversationPage)
const ModerationPage = lazyWithRetry(pageImports.ModerationPage)
const BugReportsPage = lazyWithRetry(pageImports.BugReportsPage)
const ResourcesPage = lazyWithRetry(pageImports.ResourcesPage)
const WebsiteResourcesPage = lazyWithRetry(pageImports.WebsiteResourcesPage)

function PageLoader() {
  return (
    <div className="page-loader">
      <div className="loading-spinner" />
    </div>
  )
}

function App() {
  const { isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
      </div>
    )
  }

  return (
    <ToastProvider>
      <ScrollToTop />
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* Public auth routes */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected portal routes */}
          <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
            <Route index element={<Navigate to="/home" replace />} />
            <Route path="/home" element={<HomePage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/groups/:groupId" element={<GroupDetailPage />} />
            <Route path="/kete" element={<KetePage />} />
            <Route path="/kete/new" element={<KetePostEditor />} />
            <Route path="/kete/:postId" element={<KetePostPage />} />
            <Route path="/kete/:postId/edit" element={<KetePostEditor />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/giving" element={<Navigate to="/profile" replace />} />
            <Route path="/hosting" element={<HostingPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/users" element={<Navigate to="/settings" replace />} />
            <Route path="/directory" element={<DirectoryPage />} />
            <Route path="/messages" element={<DirectMessagesPage />} />
            <Route path="/messages/:conversationId" element={<ConversationPage />} />
            <Route path="/moderation" element={<ModerationPage />} />
            <Route path="/bug-reports" element={<BugReportsPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/website-resources" element={<WebsiteResourcesPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </ToastProvider>
  )
}

export default App
