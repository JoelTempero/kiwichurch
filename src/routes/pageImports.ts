// One place for the portal's code-split pages. App.tsx turns these into lazy routes;
// prefetchPages() fetches them all in the background after sign-in so moving between
// pages never waits on a download.
export const pageImports = {
  EventsPage: () => import('@/pages/EventsPage').then((m) => ({ default: m.EventsPage })),
  GroupsPage: () => import('@/pages/GroupsPage').then((m) => ({ default: m.GroupsPage })),
  GroupDetailPage: () => import('@/pages/GroupDetailPage').then((m) => ({ default: m.GroupDetailPage })),
  KetePage: () => import('@/pages/KetePage').then((m) => ({ default: m.KetePage })),
  KetePostPage: () => import('@/pages/KetePostPage').then((m) => ({ default: m.KetePostPage })),
  KetePostEditor: () => import('@/pages/KetePostEditor').then((m) => ({ default: m.KetePostEditor })),
  ProfilePage: () => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
  HostingPage: () => import('@/pages/HostingPage').then((m) => ({ default: m.HostingPage })),
  SettingsPage: () => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
  DirectoryPage: () => import('@/pages/DirectoryPage').then((m) => ({ default: m.DirectoryPage })),
  DirectMessagesPage: () => import('@/pages/DirectMessagesPage').then((m) => ({ default: m.DirectMessagesPage })),
  ConversationPage: () => import('@/pages/ConversationPage').then((m) => ({ default: m.ConversationPage })),
  ModerationPage: () => import('@/pages/ModerationPage').then((m) => ({ default: m.ModerationPage })),
  BugReportsPage: () => import('@/pages/BugReportsPage').then((m) => ({ default: m.BugReportsPage })),
  ResourcesPage: () => import('@/pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })),
  WebsiteResourcesPage: () => import('@/pages/WebsiteResourcesPage').then((m) => ({ default: m.WebsiteResourcesPage })),
}

let prefetched = false

// Fetch every page's code once the browser is idle. Failures are ignored: the route's own
// lazyWithRetry still loads (and recovers) on demand.
export function prefetchPages() {
  if (prefetched) return
  prefetched = true
  const run = () => {
    for (const load of Object.values(pageImports)) load().catch(() => {})
  }
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  if (idle) idle(run, { timeout: 4000 })
  else setTimeout(run, 1500)
}
