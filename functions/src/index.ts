import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { setGlobalOptions, logger } from 'firebase-functions/v2'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getAuth } from 'firebase-admin/auth'
import { shouldSend, computeBadge, deadTokens, buildPayload, type NotificationLike, type PushRecipient } from './pushLogic'
import { isAuthorisedAdmin, parseRequest, type CallerRecord } from './adminAccountLogic'

initializeApp()
// Firestore lives in nam5 (US multi-region) — the trigger must run alongside it.
setGlobalOptions({ region: 'us-central1', maxInstances: 10 })

/**
 * Every notification doc written anywhere in the app becomes a push to each
 * of the recipient's registered devices. Failures are logged, never thrown:
 * the notification doc (and the in-app bell) must not depend on push.
 */
export const onNotificationCreated = onDocumentCreated('notifications/{id}', async (event) => {
  const snap = event.data
  if (!snap) return
  const id = event.params.id
  const n = snap.data() as NotificationLike & { userId?: string }
  if (!n?.userId) return

  const db = getFirestore()
  const userRef = db.collection('users').doc(n.userId)
  const user = (await userRef.get()).data() as PushRecipient | undefined
  if (!shouldSend(user, n.type)) return

  const tokenSnap = await userRef.collection('pushTokens').get()
  const tokens = tokenSnap.docs.map((d) => d.id)
  if (tokens.length === 0) return

  const unread = await db
    .collection('notifications')
    .where('userId', '==', n.userId)
    .where('read', '==', false)
    .limit(200)
    .get()
  const badge = computeBadge(
    unread.docs.map((d) => d.get('type') as string),
    user?.mutedNotificationCategories ?? []
  )

  try {
    const result = await getMessaging().sendEachForMulticast({
      tokens,
      data: buildPayload(n, id, badge),
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    })
    const dead = deadTokens(tokens, result.responses.map((r) => ({ success: r.success, error: r.error ? { code: r.error.code } : undefined })))
    result.responses.forEach((r, i) => {
      if (!r.success && !dead.includes(tokens[i])) {
        logger.warn('push send failed', { userId: n.userId, code: r.error?.code })
      }
    })
    await Promise.all(dead.map((t) => userRef.collection('pushTokens').doc(t).delete()))
    logger.info('push sent', { notificationId: id, sent: result.successCount, failed: result.failureCount, removed: dead.length })
  } catch (err) {
    logger.error('push multicast failed', { notificationId: id, err: String(err) })
  }
})

/**
 * Admin-only: set a temporary password or change a member's sign-in email.
 * The client SDK can't touch another user's Auth record, so this runs here.
 */
export const adminManageAccount = onCall(async (request) => {
  const callerUid = request.auth?.uid
  if (!callerUid) throw new HttpsError('unauthenticated', 'Please sign in again.')

  const db = getFirestore()
  const caller = (await db.collection('users').doc(callerUid).get()).data() as CallerRecord | undefined
  if (!isAuthorisedAdmin(caller)) throw new HttpsError('permission-denied', 'Only admins can do this.')

  const parsed = parseRequest(request.data)
  if (typeof parsed === 'string') throw new HttpsError('invalid-argument', parsed)

  const auth = getAuth()
  const userRef = db.collection('users').doc(parsed.targetUid)

  try {
    if (parsed.action === 'setPassword') {
      await auth.updateUser(parsed.targetUid, { password: parsed.password })
      // Nudge them to choose their own via the existing home-page banner.
      await userRef.set({ mustChangePassword: true, updatedAt: new Date() }, { merge: true })
      logger.info('admin set temp password', { by: callerUid, target: parsed.targetUid })
      return { ok: true }
    }

    await auth.updateUser(parsed.targetUid, { email: parsed.email, emailVerified: false })
    await userRef.set({ email: parsed.email, updatedAt: new Date() }, { merge: true })
    // Keep the public mirror honest — only if they already show their email.
    const mirrorRef = db.collection('userProfiles').doc(parsed.targetUid)
    const mirror = await mirrorRef.get()
    if (mirror.exists && mirror.get('publicEmail')) {
      await mirrorRef.set({ publicEmail: parsed.email }, { merge: true })
    }
    logger.info('admin changed email', { by: callerUid, target: parsed.targetUid })
    return { ok: true }
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Another account already uses that email.')
    if (code === 'auth/user-not-found') throw new HttpsError('not-found', 'That sign-in account no longer exists.')
    if (code === 'auth/invalid-password') throw new HttpsError('invalid-argument', 'Password must be at least 6 characters.')
    logger.error('adminManageAccount failed', { action: parsed.action, target: parsed.targetUid, err: String(err) })
    throw new HttpsError('internal', 'Something went wrong. Please try again.')
  }
})
