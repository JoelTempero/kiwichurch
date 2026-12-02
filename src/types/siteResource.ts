// Resources shown on the public website's Resources page (resources.html).
// Stored in the top-level `resources` collection: anyone may read, only admins may write.
// Not to be confused with GroupResource (files/links inside a group).

export const SITE_RESOURCE_CATEGORIES = {
  links: 'Quick Links',
  reading: 'Reading',
  prayer: 'Prayer & Practice',
  media: 'Media',
} as const
export type SiteResourceCategory = keyof typeof SITE_RESOURCE_CATEGORIES

// The type decides the button wording on the website (Download / Watch / Learn More / View)
export const SITE_RESOURCE_TYPES = {
  link: 'Link',
  external: 'External website',
  download: 'Download (file)',
  video: 'Video',
  book: 'Book',
} as const
export type SiteResourceType = keyof typeof SITE_RESOURCE_TYPES

// Must match the icon set drawn by resources.html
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
  // books: searched on the website, not shown
  author?: string
  // set when the file was uploaded through the portal (download type)
  storagePath?: string
  fileName?: string
}

export interface SiteResource extends SiteResourceInput {
  id: string
}
