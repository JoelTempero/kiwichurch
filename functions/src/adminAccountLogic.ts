/**
 * Pure validation for the adminManageAccount callable. Kept free of
 * firebase-admin so it can be unit-tested directly.
 */

export type AdminAccountAction = 'setPassword' | 'changeEmail'

export interface AdminAccountRequest {
  action: AdminAccountAction
  targetUid: string
  password?: string
  email?: string
}

export interface CallerRecord {
  role?: string
  status?: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Only an active admin may manage other people's sign-in details. */
export function isAuthorisedAdmin(caller: CallerRecord | undefined): boolean {
  if (!caller) return false
  if (caller.role !== 'admin') return false
  // Legacy users without a status field are treated as active.
  return caller.status === undefined || caller.status === 'active'
}

/** Returns a clean request, or a human-readable error string. */
export function parseRequest(raw: unknown): AdminAccountRequest | string {
  if (!raw || typeof raw !== 'object') return 'Missing request data.'
  const r = raw as Record<string, unknown>
  const targetUid = typeof r.targetUid === 'string' ? r.targetUid.trim() : ''
  if (!targetUid) return 'No user selected.'

  if (r.action === 'setPassword') {
    const password = typeof r.password === 'string' ? r.password : ''
    if (password.length < 6) return 'Password must be at least 6 characters.'
    if (password.length > 128) return 'Password is too long.'
    return { action: 'setPassword', targetUid, password }
  }

  if (r.action === 'changeEmail') {
    const email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : ''
    if (!EMAIL_RE.test(email) || email.length > 254) return 'Please enter a valid email address.'
    return { action: 'changeEmail', targetUid, email }
  }

  return 'Unknown action.'
}
