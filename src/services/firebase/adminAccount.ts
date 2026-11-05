import { getFunctions, httpsCallable } from 'firebase/functions'
import { app } from './config'

// Functions run in us-central1 alongside the nam5 Firestore.
const functions = getFunctions(app, 'us-central1')
const call = httpsCallable<Record<string, string>, { ok: boolean }>(functions, 'adminManageAccount')

/** The callable throws HttpsError with a friendly message — surface it as-is. */
async function run(data: Record<string, string>): Promise<void> {
  try {
    await call(data)
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    // Unmapped server errors come back as the bare code ("internal") — replace those.
    throw new Error(message && message !== 'internal' ? message : 'Something went wrong. Please try again.')
  }
}

export const adminAccountService = {
  setTemporaryPassword: (targetUid: string, password: string) =>
    run({ action: 'setPassword', targetUid, password }),
  changeEmail: (targetUid: string, email: string) =>
    run({ action: 'changeEmail', targetUid, email }),
}
