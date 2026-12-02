// Resources shown on the members-only Resources page in the portal (/resources).
// Stored in the top-level `resources` collection: signed-in members read, only admins write.
// Not to be confused with GroupResource (files/links inside a group).

export const SITE_RESOURCE_CATEGORIES = {
  links: 'Quick Links',
  reading: 'Reading',
  prayer: 'Prayer & Practice',
  media: 'Media',
} as const
export type SiteResourceCategory = keyof typeof SITE_RESOURCE_CATEGORIES

// The type decides the button wording (Download / Watch / Visit / Learn more / Open)
export const SITE_RESOURCE_TYPES = {
  link: 'Link',
  external: 'External website',
  download: 'Download (file)',
  video: 'Video',
  book: 'Book',
} as const
export type SiteResourceType = keyof typeof SITE_RESOURCE_TYPES

// Must match the ICONS map in ResourcesPage
export const SITE_RESOURCE_ICONS = {
  'arrow-right': 'Arrow',
  calendar: 'Calendar',
  document: 'Document',
  book: 'Book',
  clock: 'Clock',
  bell: 'Bell',
  video: 'Video',
  headphones: 'Headphones',
} as const
export type SiteResourceIcon = keyof typeof SITE_RESOURCE_ICONS

export interface SiteResourceInput {
  title: string
  description: string
  category: SiteResourceCategory
  type: SiteResourceType
  url: string
  icon?: SiteResourceIcon
  order: number
  // books: searchable, not shown
  author?: string
  // set when the file was uploaded through the portal (download type)
  storagePath?: string
  fileName?: string
}

export interface SiteResource extends SiteResourceInput {
  id: string
}
