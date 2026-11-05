import { useState } from 'react'
import { KeyRound, Mail, Send } from 'lucide-react'
import { Button, useToast } from '@/components/common'
import { authService } from '@/services/firebase'
import { adminAccountService } from '@/services/firebase/adminAccount'
import type { User } from '@/types'

const inputBase = 'w-full px-3 py-2 border border-sage-light rounded-md text-base focus:outline-none focus:border-forest'

type Panel = null | 'password' | 'email'

interface Props {
  target: User
  /** Called after the email changes so the parent can refresh its user list. */
  onEmailChanged: (newEmail: string) => void
}

/**
 * Admin-only sign-in help for a member: send a reset email, set a temporary
 * password, or change their sign-in email. Lives inside the Edit User modal.
 */
export function AdminAccountActions({ target, onEmailChanged }: Props) {
  const { showToast } = useToast()
  const [panel, setPanel] = useState<Panel>(null)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  const open = (p: Panel) => {
    setPanel(panel === p ? null : p)
    setError('')
    setPassword('')
    setEmail(p === 'email' ? target.email : '')
  }

  const sendReset = async () => {
    setBusy(true)
    try {
      await authService.sendPasswordResetEmail(target.email)
      showToast(`Reset email sent to ${target.email}`, 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send reset email', 'error')
    } finally {
      setBusy(false)
    }
  }

  const savePassword = async () => {
    setError('')
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    setBusy(true)
    try {
      await adminAccountService.setTemporaryPassword(target.id, password)
      showToast(`Temporary password set. Tell ${target.displayName} — they'll be asked to change it.`, 'success')
      setPanel(null)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set password.')
    } finally {
      setBusy(false)
    }
  }

  const saveEmail = async () => {
    setError('')
    const next = email.trim().toLowerCase()
    if (!next.includes('@')) { setError('Please enter a valid email address.'); return }
    if (next === target.email.toLowerCase()) { setError('That is already their email.'); return }
    setBusy(true)
    try {
      await adminAccountService.changeEmail(target.id, next)
      showToast(`Sign-in email changed to ${next}`, 'success')
      onEmailChanged(next)
      setPanel(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change email.')
    } finally {
      setBusy(false)
    }
  }

  const actionBtn = 'flex items-center gap-2 text-sm text-forest hover:text-forest-light transition-colors disabled:opacity-50'

  return (
    <div className="pt-4 mt-4 border-t border-cream space-y-3">
      <p className="text-sm font-medium">Sign-in help</p>

      <div className="flex flex-col gap-2">
        <button type="button" className={actionBtn} onClick={sendReset} disabled={busy}>
          <Send size={16} aria-hidden /> Send password reset email
        </button>
        <button type="button" className={actionBtn} onClick={() => open('password')} disabled={busy} aria-expanded={panel === 'password'}>
          <KeyRound size={16} aria-hidden /> Set a temporary password
        </button>
        <button type="button" className={actionBtn} onClick={() => open('email')} disabled={busy} aria-expanded={panel === 'email'}>
          <Mail size={16} aria-hidden /> Change sign-in email
        </button>
      </div>

      {panel === 'password' && (
        <div className="space-y-2 bg-cream/40 rounded-md p-3">
          <label htmlFor="admin-temp-password" className="block text-sm">
            New temporary password for {target.displayName}
          </label>
          <input
            id="admin-temp-password"
            type="text"
            autoComplete="off"
            className={inputBase}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
          />
          <p className="text-xs text-text-light">
            Takes effect immediately. Pass it on to them yourself — they'll see a banner asking them to choose their own.
          </p>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <Button type="button" size="sm" onClick={savePassword} disabled={busy}>
            {busy ? 'Saving...' : 'Set password'}
          </Button>
        </div>
      )}

      {panel === 'email' && (
        <div className="space-y-2 bg-cream/40 rounded-md p-3">
          <label htmlFor="admin-new-email" className="block text-sm">New sign-in email</label>
          <input
            id="admin-new-email"
            type="email"
            autoComplete="off"
            className={inputBase}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="text-xs text-text-light">
            They'll sign in with this address from now on. Their password doesn't change.
          </p>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <Button type="button" size="sm" onClick={saveEmail} disabled={busy}>
            {busy ? 'Saving...' : 'Change email'}
          </Button>
        </div>
      )}
    </div>
  )
}
