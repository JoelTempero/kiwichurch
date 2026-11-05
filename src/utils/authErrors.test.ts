import { describe, it, expect } from 'vitest'
import { friendlyAuthMessage, toAuthError, AuthError, CREDENTIAL_ERROR_CODES } from './authErrors'

describe('friendlyAuthMessage', () => {
  it('maps wrong-credential codes to one clear line', () => {
    expect(friendlyAuthMessage('auth/invalid-credential')).toMatch(/don't match/)
    expect(friendlyAuthMessage('auth/wrong-password')).toBe(friendlyAuthMessage('auth/invalid-credential'))
  })
  it('falls back with the code for unknown errors', () => {
    expect(friendlyAuthMessage('auth/quota-exceeded')).toMatch(/\(quota-exceeded\)/)
  })
  it('handles no code at all', () => {
    expect(friendlyAuthMessage(undefined)).toMatch(/Something went wrong/)
  })
})

describe('toAuthError', () => {
  it('never leaks a raw Firebase message', () => {
    const raw = Object.assign(new Error('Firebase: Error (auth/invalid-credential).'), { code: 'auth/invalid-credential' })
    const e = toAuthError(raw)
    expect(e.message).not.toMatch(/Firebase:/)
    expect(e.code).toBe('auth/invalid-credential')
  })
  it('hides raw Firestore permission errors', () => {
    const raw = Object.assign(new Error('Firebase: Missing or insufficient permissions.'), { code: 'permission-denied' })
    expect(toAuthError(raw).message).not.toMatch(/insufficient/)
  })
  it('keeps our own friendly messages', () => {
    expect(toAuthError(new Error('Please sign in with your email address.')).message).toBe('Please sign in with your email address.')
  })
  it('passes AuthError through untouched', () => {
    const e = new AuthError('x', 'auth/user-disabled')
    expect(toAuthError(e)).toBe(e)
  })
  it('flags credential errors for the reset prompt', () => {
    expect(CREDENTIAL_ERROR_CODES.has('auth/invalid-credential')).toBe(true)
    expect(CREDENTIAL_ERROR_CODES.has('auth/network-request-failed')).toBe(false)
  })
})
