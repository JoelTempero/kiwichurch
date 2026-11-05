import { describe, it, expect } from 'vitest'
import { isAuthorisedAdmin, parseRequest } from './adminAccountLogic'

describe('isAuthorisedAdmin', () => {
  it('allows an active admin', () => expect(isAuthorisedAdmin({ role: 'admin', status: 'active' })).toBe(true))
  it('allows a legacy admin with no status', () => expect(isAuthorisedAdmin({ role: 'admin' })).toBe(true))
  it('rejects hosts and members', () => {
    expect(isAuthorisedAdmin({ role: 'host', status: 'active' })).toBe(false)
    expect(isAuthorisedAdmin({ role: 'member', status: 'active' })).toBe(false)
  })
  it('rejects a deactivated or pending admin', () => {
    expect(isAuthorisedAdmin({ role: 'admin', status: 'deactivated' })).toBe(false)
    expect(isAuthorisedAdmin({ role: 'admin', status: 'pending' })).toBe(false)
  })
  it('rejects a missing caller doc', () => expect(isAuthorisedAdmin(undefined)).toBe(false))
})

describe('parseRequest', () => {
  it('rejects junk', () => {
    expect(typeof parseRequest(null)).toBe('string')
    expect(typeof parseRequest({ action: 'setPassword', password: 'abcdef' })).toBe('string')
    expect(typeof parseRequest({ action: 'nuke', targetUid: 'u1' })).toBe('string')
  })
  it('accepts a valid password', () => {
    expect(parseRequest({ action: 'setPassword', targetUid: ' u1 ', password: 'secret1' }))
      .toEqual({ action: 'setPassword', targetUid: 'u1', password: 'secret1' })
  })
  it('rejects a short password', () => {
    expect(parseRequest({ action: 'setPassword', targetUid: 'u1', password: '123' })).toMatch(/6 characters/)
  })
  it('normalises the email', () => {
    expect(parseRequest({ action: 'changeEmail', targetUid: 'u1', email: '  Foo@Bar.NZ ' }))
      .toEqual({ action: 'changeEmail', targetUid: 'u1', email: 'foo@bar.nz' })
  })
  it('rejects a bad email', () => {
    expect(parseRequest({ action: 'changeEmail', targetUid: 'u1', email: 'not-an-email' })).toMatch(/valid email/)
  })
})
