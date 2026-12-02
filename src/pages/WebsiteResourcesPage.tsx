import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import {
  useSiteResources,
  useCreateSiteResource,
  useUpdateSiteResource,
  useDeleteSiteResource,
  useReorderSiteResources,
  useImportSiteResources,
} from '@/hooks/useSiteResources'
import { storageService } from '@/services/firebase/storage'
import { Button, EmptyState, Spinner, Modal } from '@/components/common'
import { useToast } from '@/components/common/Toast'
import { Library, ArrowUp, ArrowDown, Pencil, Trash2, ExternalLink, Plus, AlertTriangle } from 'lucide-react'
import {
  SITE_RESOURCE_CATEGORIES,
  SITE_RESOURCE_TYPES,
  SITE_RESOURCE_ICONS,
  type SiteResource,
  type SiteResourceInput,
  type SiteResourceCategory,
  type SiteResourceType,
  type SiteResourceIcon,
} from '@/types/siteResource'
import { STARTER_SITE_RESOURCES } from '@/utils/starterSiteResources'

const field = 'w-full px-3 py-2 border border-[#e0dbd2] rounded-md text-sm bg-white focus:outline-none focus:border-forest'
const label = 'block text-sm font-medium text-text-primary mb-1.5'

// A link the website will actually render: http(s) or a same-site path. Mirrors safeHref in resources.html.
function isUsableUrl(url: string) {
  const u = url.trim()
  if (!u || u === '#') return false
  try {
    const parsed = new URL(u, window.location.origin)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const DEFAULT_ICON: Record<SiteResourceType, SiteResourceIcon> = {
  link: 'arrow-right',
  external: 'arrow-right',
  download: 'document',
  video: 'video',
  book: 'book',
}

interface FormState {
  title: string
  description: string
  category: SiteResourceCategory
  type: SiteResourceType
  url: string
  icon: SiteResourceIcon | ''
  file: File | null
}

function toForm(r?: SiteResource): FormState {
  return {
    title: r?.title ?? '',
    description: r?.description ?? '',
    category: r?.category ?? 'links',
    type: r?.type ?? 'link',
    url: r?.url ?? '',
    icon: r?.icon ?? '',
    file: null,
  }
}

function ResourceForm({
  initial,
  nextOrder,
  onDone,
}: {
  initial?: SiteResource
  nextOrder: number
  onDone: () => void
}) {
  const { showToast } = useToast()
  const create = useCreateSiteResource()
  const update = useUpdateSiteResource()
  const [form, setForm] = useState<FormState>(() => toForm(initial))
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  const saving = create.isPending || update.isPending || progress !== null
  const needsFile = form.type === 'download' && !form.file && !form.url.trim()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!form.title.trim()) return setError('Give it a title.')
    if (needsFile) return setError('Choose a file to upload, or paste a link to it.')
    if (!form.file && form.url.trim() && !isUsableUrl(form.url)) {
      return setError('That link won\'t work on the website. Use a full address starting with https://')
    }
    try {
      let fileFields: Partial<SiteResourceInput> = {}
      if (form.file) {
        setProgress(0)
        const result = await storageService.uploadResource(form.file, (p) => setProgress(Math.round(p)))
        fileFields = { url: result.url, storagePath: result.path, fileName: form.file.name }
      }
      const data: SiteResourceInput = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        type: form.type,
        url: form.url.trim(),
        icon: form.icon || DEFAULT_ICON[form.type],
        order: initial?.order ?? nextOrder,
        ...fileFields,
      }
      if (initial) await update.mutateAsync({ id: initial.id, updates: data })
      else await create.mutateAsync(data)
      showToast(initial ? 'Resource updated' : 'Resource added', 'success')
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.')
    } finally {
      setProgress(null)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="res-title" className={label}>Title</label>
        <input id="res-title" className={field} value={form.title} maxLength={120} onChange={(e) => set('title', e.target.value)} />
      </div>
      <div>
        <label htmlFor="res-desc" className={label}>Short description</label>
        <textarea id="res-desc" className={field} rows={2} maxLength={300} value={form.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="res-cat" className={label}>Section</label>
          <select id="res-cat" className={field} value={form.category} onChange={(e) => set('category', e.target.value as SiteResourceCategory)}>
            {Object.entries(SITE_RESOURCE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="res-type" className={label}>Kind</label>
          <select id="res-type" className={field} value={form.type} onChange={(e) => set('type', e.target.value as SiteResourceType)}>
            {Object.entries(SITE_RESOURCE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>

      {form.type === 'download' && (
        <div>
          <label htmlFor="res-file" className={label}>File (PDF, Word or image, up to 50MB)</label>
          <input
            id="res-file"
            type="file"
            accept=".pdf,.doc,.docx,image/*"
            onChange={(e) => set('file', e.target.files?.[0] ?? null)}
            className="block w-full text-sm"
          />
          {initial?.fileName && !form.file && (
            <p className="text-xs text-text-light mt-1">Current file: {initial.fileName}. Choose a new one to replace it.</p>
          )}
        </div>
      )}

      {!(form.type === 'download' && form.file) && (
        <div>
          <label htmlFor="res-url" className={label}>{form.type === 'download' ? 'Or link to the file' : 'Link'}</label>
          <input id="res-url" className={field} value={form.url} placeholder="https://" onChange={(e) => set('url', e.target.value)} />
        </div>
      )}

      <div>
        <label htmlFor="res-icon" className={label}>Icon</label>
        <select id="res-icon" className={field} value={form.icon} onChange={(e) => set('icon', e.target.value as SiteResourceIcon | '')}>
          <option value="">Automatic</option>
          {Object.entries(SITE_RESOURCE_ICONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onDone} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="secondary" disabled={saving}>
          {progress !== null ? `Uploading ${progress}%` : saving ? 'Saving…' : initial ? 'Save changes' : 'Add resource'}
        </Button>
      </div>
    </form>
  )
}

export function WebsiteResourcesPage() {
  const { isAdmin } = useAuth()
  const { showToast } = useToast()
  const { data: resources = [], isLoading, isError } = useSiteResources()
  const reorder = useReorderSiteResources()
  const remove = useDeleteSiteResource()
  const importStarter = useImportSiteResources()
  const [editing, setEditing] = useState<SiteResource | 'new' | null>(null)
  const [deleting, setDeleting] = useState<SiteResource | null>(null)

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto p-4">
        <EmptyState icon="lock" title="Access Denied" message="You need admin permissions to access this page" />
      </div>
    )
  }

  const move = (index: number, dir: -1 | 1) => {
    const ids = resources.map((r) => r.id)
    const j = index + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[index], ids[j]] = [ids[j], ids[index]]
    reorder.mutate(ids, { onError: () => showToast('Could not reorder', 'error') })
  }

  const confirmDelete = () => {
    if (!deleting) return
    remove.mutate(deleting.id, {
      onSuccess: () => showToast('Resource removed', 'success'),
      onError: () => showToast('Could not remove', 'error'),
      onSettled: () => setDeleting(null),
    })
  }

  const nextOrder = resources.reduce((m, r) => Math.max(m, r.order || 0), 0) + 1

  return (
    <div className="max-w-[800px] mx-auto p-6">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-3">
          <Library size={24} className="text-forest" />
          <h1 className="text-2xl font-display text-forest">Website Resources</h1>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
          <Plus size={16} aria-hidden="true" /> Add
        </Button>
      </div>
      <p className="text-sm text-text-light mb-6">
        Everything here appears on the public{' '}
        <a href="/resources.html" target="_blank" rel="noopener noreferrer" className="underline">Resources page</a>, in this order.
      </p>

      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <EmptyState icon="search" title="Couldn't load resources" message="Check your connection and refresh." />
      ) : resources.length === 0 ? (
        <div className="bg-[#faf8f4] border border-[#e0dbd2] rounded-lg p-6 text-center space-y-3">
          <p className="text-text-dark font-medium">No resources yet</p>
          <p className="text-sm text-text-light">
            Until you add some, the website shows its built-in sample list. Start from that list so you can edit it, or add your own.
          </p>
          <div className="flex justify-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant="secondary"
              disabled={importStarter.isPending}
              onClick={() =>
                importStarter.mutate(STARTER_SITE_RESOURCES, {
                  onSuccess: () => showToast('Sample resources imported', 'success'),
                  onError: () => showToast('Import failed', 'error'),
                })
              }
            >
              {importStarter.isPending ? 'Importing…' : 'Start from the current 13'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing('new')}>Add one</Button>
          </div>
        </div>
      ) : (
        <ul className="bg-[#faf8f4] border border-[#e0dbd2] rounded-lg overflow-hidden divide-y divide-[#ebe6dc]">
          {resources.map((r, i) => {
            const broken = !isUsableUrl(r.url)
            return (
              <li key={r.id} className="flex items-start gap-3 p-4">
                <div className="flex flex-col">
                  <button type="button" aria-label={`Move ${r.title} up`} disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)} className="p-1 text-text-light hover:text-forest disabled:opacity-30">
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" aria-label={`Move ${r.title} down`} disabled={i === resources.length - 1 || reorder.isPending} onClick={() => move(i, 1)} className="p-1 text-text-light hover:text-forest disabled:opacity-30">
                    <ArrowDown size={16} />
                  </button>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-text-dark">{r.title}</p>
                  {r.description && <p className="text-sm text-text-light">{r.description}</p>}
                  <p className="text-xs text-text-light mt-1">
                    {SITE_RESOURCE_CATEGORIES[r.category] ?? r.category} · {SITE_RESOURCE_TYPES[r.type] ?? r.type}
                  </p>
                  {broken ? (
                    <p className="flex items-center gap-1 text-xs text-terracotta-dark mt-1">
                      <AlertTriangle size={13} aria-hidden="true" /> No working link: this shows on the website without a button.
                    </p>
                  ) : (
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-forest underline mt-1 max-w-full truncate">
                      <ExternalLink size={12} aria-hidden="true" /> {r.fileName || r.url}
                    </a>
                  )}
                </div>
                <div className="flex gap-1">
                  <button type="button" aria-label={`Edit ${r.title}`} onClick={() => setEditing(r)} className="p-2 rounded-md text-text-light hover:text-forest hover:bg-cream">
                    <Pencil size={16} />
                  </button>
                  <button type="button" aria-label={`Remove ${r.title}`} onClick={() => setDeleting(r)} className="p-2 rounded-md text-text-light hover:text-red-700 hover:bg-cream">
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a resource' : 'Edit resource'}>
        {editing !== null && (
          <ResourceForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? undefined : editing}
            nextOrder={nextOrder}
            onDone={() => setEditing(null)}
          />
        )}
      </Modal>

      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Remove this resource?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete} disabled={remove.isPending}>Remove</Button>
          </div>
        }
      >
        <p className="text-sm text-text-dark">“{deleting?.title}” will disappear from the website straight away.</p>
      </Modal>
    </div>
  )
}
