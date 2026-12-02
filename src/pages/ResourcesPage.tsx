import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Search, ArrowRight, Calendar, FileText, BookOpen, Clock, Bell, Video, Headphones, Download, ExternalLink, Settings2,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useSiteResources } from '@/hooks/useSiteResources'
import { EmptyState, Spinner } from '@/components/common'
import { cn } from '@/utils/cn'
import { SITE_RESOURCE_CATEGORIES, type SiteResource, type SiteResourceCategory } from '@/types/siteResource'

// Members-only resources (links, reading, prayer, media). Admins manage them on /website-resources.

const ICONS = {
  'arrow-right': ArrowRight, calendar: Calendar, document: FileText, book: BookOpen,
  clock: Clock, bell: Bell, video: Video, headphones: Headphones,
} as const

const CATEGORY_TINT: Record<SiteResourceCategory, string> = {
  links: 'bg-forest/10 text-forest',
  reading: 'bg-[#d4a574]/20 text-[#7a5326]',
  prayer: 'bg-[#7d9a87]/20 text-forest',
  media: 'bg-[#c17f59]/15 text-[#8a4c2c]',
}

// Only http(s) links or same-site paths are ever rendered as links
function safeHref(url?: string) {
  const u = (url || '').trim()
  if (!u || u === '#') return ''
  try {
    const parsed = new URL(u, window.location.origin)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}

function actionLabel(r: SiteResource) {
  if (r.type === 'download') return { text: 'Download', Icon: Download }
  if (r.type === 'video') return { text: 'Watch', Icon: Video }
  if (r.type === 'external') return { text: 'Visit', Icon: ExternalLink }
  if (r.type === 'book') return { text: 'Learn more', Icon: ArrowRight }
  return { text: 'Open', Icon: ArrowRight }
}

type Filter = 'all' | SiteResourceCategory

export function ResourcesPage() {
  const { isAdmin } = useAuth()
  const { data: resources = [], isLoading, isError, refetch } = useSiteResources()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return resources.filter((r) => {
      if (filter !== 'all' && r.category !== filter) return false
      if (!q) return true
      return [r.title, r.description, r.author || ''].join(' ').toLowerCase().includes(q)
    })
  }, [resources, filter, query])

  const filters: Array<{ value: Filter; label: string }> = [
    { value: 'all', label: 'All' },
    ...(Object.entries(SITE_RESOURCE_CATEGORIES) as Array<[SiteResourceCategory, string]>).map(([value, label]) => ({ value, label })),
  ]

  return (
    <div className="max-w-[800px] mx-auto p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-forest mb-1">Resources</h1>
          <p className="text-text-light m-0">Links, reading, prayer and media for the community</p>
        </div>
        {isAdmin && (
          <Link
            to="/website-resources"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#e0dbd2] text-sm text-forest hover:bg-cream/60 shrink-0"
          >
            <Settings2 size={16} aria-hidden="true" />
            Manage
          </Link>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 py-3 border border-[#e0dbd2] rounded-leaf bg-[#faf8f4] mb-3">
        <Search size={20} className="text-text-light shrink-0" aria-hidden="true" />
        <input
          type="text"
          className="w-full border-none p-0 bg-transparent font-body text-base outline-none"
          placeholder="Search resources..."
          aria-label="Search resources"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-1.5 mb-5" role="group" aria-label="Filter by section">
        {filters.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            aria-pressed={filter === f.value}
            className={cn(
              'pl-3 pr-5 py-1.5 rounded-leaf-sm text-sm transition-colors border',
              filter === f.value
                ? 'bg-forest text-cream border-forest'
                : 'bg-transparent text-text-primary border-[#e0dbd2] hover:bg-cream/60',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : isError ? (
        <EmptyState
          title="Couldn’t load resources"
          message="Check your connection and try again."
          action={<button type="button" className="text-forest underline" onClick={() => refetch()}>Try again</button>}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          title={resources.length === 0 ? 'No resources yet' : 'Nothing matches'}
          message={resources.length === 0
            ? (isAdmin ? 'Add the first one from Manage.' : 'Check back soon.')
            : 'Try a different search or section.'}
        />
      ) : (
        <ul className="space-y-3 list-none p-0 m-0">
          {shown.map((r) => {
            const Icon = (r.icon && ICONS[r.icon]) || FileText
            const href = safeHref(r.url)
            const isExternal = !!href && new URL(href).origin !== window.location.origin
            const { text, Icon: ActionIcon } = actionLabel(r)
            const body = (
              <>
                <span className={cn('w-11 h-11 rounded-lg flex items-center justify-center shrink-0', CATEGORY_TINT[r.category] || CATEGORY_TINT.links)}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-text-primary">{r.title}</span>
                  {r.description && <span className="block text-sm text-text-light mt-0.5">{r.description}</span>}
                  <span className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                    <span className="px-2 py-0.5 rounded-full bg-cream text-text-primary">{SITE_RESOURCE_CATEGORIES[r.category] || 'Resource'}</span>
                    {href && (
                      <span className="inline-flex items-center gap-1 font-medium text-forest">
                        {text} <ActionIcon size={13} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                </span>
              </>
            )
            return (
              <li key={r.id}>
                {href ? (
                  <a
                    href={href}
                    {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="flex gap-4 p-4 bg-white border border-[#e0dbd2] rounded-leaf hover:border-forest transition-colors no-underline"
                  >
                    {body}
                  </a>
                ) : (
                  <div className="flex gap-4 p-4 bg-white border border-[#e0dbd2] rounded-leaf">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
