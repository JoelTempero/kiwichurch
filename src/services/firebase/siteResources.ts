import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './config'
import type { SiteResource, SiteResourceInput } from '@/types/siteResource'

// Public website resources (resources.html reads this collection anonymously, ordered by `order`).
const col = () => collection(db, 'resources')

// Firestore rejects undefined values, so optional fields are dropped rather than sent empty.
function clean(input: Partial<SiteResourceInput>) {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined))
}

export const siteResourcesService = {
  async list(): Promise<SiteResource[]> {
    const snap = await getDocs(query(col(), orderBy('order', 'asc')))
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as SiteResourceInput) }))
  },

  async create(input: SiteResourceInput): Promise<string> {
    const ref = await addDoc(col(), { ...clean(input), createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    return ref.id
  },

  async update(id: string, updates: Partial<SiteResourceInput>): Promise<void> {
    await updateDoc(doc(db, 'resources', id), { ...clean(updates), updatedAt: serverTimestamp() })
  },

  async remove(id: string): Promise<void> {
    await deleteDoc(doc(db, 'resources', id))
  },

  // Rewrites `order` to match the given id sequence (1, 2, 3, ...) in one batch.
  async reorder(ids: string[]): Promise<void> {
    const batch = writeBatch(db)
    ids.forEach((id, i) => batch.update(doc(db, 'resources', id), { order: i + 1, updatedAt: serverTimestamp() }))
    await batch.commit()
  },

  async importMany(items: SiteResourceInput[]): Promise<void> {
    const batch = writeBatch(db)
    items.forEach((item) => batch.set(doc(col()), { ...clean(item), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await batch.commit()
  },
}
