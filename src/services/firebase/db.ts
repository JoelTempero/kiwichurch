import {
  collection,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  increment,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
  type DocumentData,
  type QueryConstraint,
} from 'firebase/firestore'
import { auth, db } from './config'
import { makeSeriesId } from '@/utils/recurrence'
import type {
  User,
  EventRecurrence,
  MonthlyBy,
  UserPreferences,
  UserProfile,
  PrivacySettings,
  Event,
  EventQueryOptions,
  RSVP,
  RSVPAttendee,
  Gathering,
  GatheringMember,
  BoardPost,
  BoardComment,
  KetePost,
  KeteComment,
  KeteQueryOptions,
  Notification,
  Conversation,
  ConversationParticipant,
  DirectMessage,
  Report,
  ReportStatus,
  FamilyLink,
} from '@/types'
import { DEFAULT_PRIVACY, familyLinkId } from '@/types'
import type { BugReport, BugReportStatus } from '@/types/bugReport'
import type { BugReportDiagnostics } from '@/utils/errorBuffer'
import { GroupResource } from '../../types/groupResource'
import { COMMUNITY_GATHERING_ID, COMMUNITY_GATHERING_NAME, isCommunityGathering } from '@/utils/community'
import { compareEventsByDateTime, mergeEventQueryResults } from '@/utils/eventVisibility'

// Helper to convert Firestore doc to typed object
function docToObject<T>(doc: DocumentData): T {
  return { id: doc.id, ...doc.data() } as T
}

// Deep link for a board post, used by comment / mention notifications so the
// recipient lands on the exact post (the consuming page scrolls to it and
// auto-opens its comments via the ?post= param) instead of a generic board.
function boardPostLink(gatheringId: string, postId: string): string {
  const base = isCommunityGathering(gatheringId) ? '/home' : `/groups/${gatheringId}`
  return `${base}?post=${postId}`
}

// Server-side source of truth for Event.openToAllMembers (mirrors the client
// computation in EventForm and the read-side predicate in
// src/utils/eventVisibility.ts): no group is church-wide (open), a public
// group's events are open, a private group's events are closed by default.
function computeOpenToAllMembers(
  gatheringId: string | undefined,
  gatheringsById: Map<string, { isPublic: boolean }>,
): boolean {
  if (!gatheringId) return true
  return gatheringsById.get(gatheringId)?.isPublic === true
}

// Every event in a series. Firestore rules only allow a list query they can prove
// readable, so "seriesId == X" alone is rejected (even for admins). Siblings share one
// group and one openToAllMembers value, so we add whichever filter the rules accept for
// this series: openToAllMembers == true, or the series' group (member-readable).
async function getSeriesDocs(series: Pick<Event, 'seriesId' | 'openToAllMembers' | 'gatheringId'>) {
  const constraints = [where('seriesId', '==', series.seriesId)]
  if (series.openToAllMembers === false && series.gatheringId) {
    constraints.push(where('gatheringId', '==', series.gatheringId))
  } else {
    constraints.push(where('openToAllMembers', '==', true))
  }
  const snapshot = await getDocs(query(collection(db, 'events'), ...constraints))
  return snapshot.docs
}

export const dbService = {
  // ============================================
  // USERS
  // ============================================

  // Admin/host-only — reads /users which is gated to self + admin/host.
  // For everywhere else (directory, DM picker, search), use
  // `getAllPublicProfiles` which reads the privacy-filtered mirror.
  async getAllUsers(): Promise<User[]> {
    const q = query(collection(db, 'users'), orderBy('displayName'))
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<User>(doc))
  },

  // Public-readable mirror — driven by users' privacy toggles.
  async getAllPublicProfiles(): Promise<UserProfile[]> {
    const q = query(collection(db, 'userProfiles'), orderBy('displayName'))
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<UserProfile>(doc))
  },

  async getPublicProfile(userId: string): Promise<UserProfile | null> {
    const docSnap = await getDoc(doc(db, 'userProfiles', userId))
    return docSnap.exists() ? docToObject<UserProfile>(docSnap) : null
  },

  async getUser(userId: string): Promise<User | null> {
    const docRef = doc(db, 'users', userId)
    const docSnap = await getDoc(docRef)
    return docSnap.exists() ? docToObject<User>(docSnap) : null
  },

  async getUserByEmail(email: string): Promise<User | null> {
    const q = query(
      collection(db, 'users'),
      where('email', '==', email.toLowerCase()),
      limit(1)
    )
    const snapshot = await getDocs(q)
    return snapshot.empty ? null : docToObject<User>(snapshot.docs[0])
  },

  async getUserByUsername(username: string): Promise<User | null> {
    const usernameDoc = await getDoc(doc(db, 'usernames', username.toLowerCase()))
    if (!usernameDoc.exists()) return null
    const data = usernameDoc.data()
    return this.getUser(data.uid)
  },

  async createUser(userId: string, userData: {
    email: string
    displayName: string
    username?: string
    photoURL?: string
    role?: 'admin' | 'host' | 'member'
    status?: 'pending' | 'active' | 'deactivated'
    preferences?: UserPreferences
  }): Promise<User> {
    const timestamp = serverTimestamp()
    const user = {
      ...userData,
      email: userData.email.toLowerCase(),
      role: userData.role || 'member',
      status: userData.status || 'active',
      createdAt: timestamp,
      updatedAt: timestamp
    }
    await setDoc(doc(db, 'users', userId), user)

    // Create username mapping if provided
    if (userData.username) {
      await setDoc(doc(db, 'usernames', userData.username.toLowerCase()), {
        uid: userId,
        createdAt: timestamp
      })
    }

    // Initial public profile mirror — uses DEFAULT_PRIVACY (email visible,
    // phone visible, family hidden) since the new user has no privacy map yet.
    await this.writeUserProfileMirror({ id: userId, ...user } as User)

    return { id: userId, ...user } as User
  },

  async updateUser(userId: string, updates: Partial<User>): Promise<void> {
    const docRef = doc(db, 'users', userId)
    await updateDoc(docRef, {
      ...updates,
      updatedAt: serverTimestamp()
    })
    // Re-mirror the public profile if any mirrored field changed.
    // Fire-and-forget: the caller (e.g. a privacy toggle) doesn't need to
    // block on the mirror write. If the read-then-write races with a
    // second toggle, the later write wins via serverTimestamp ordering.
    const mirrorKeys: Array<keyof User> = [
      'displayName', 'photoURL', 'role', 'bio', 'phone', 'email',
      'interests', 'gallery', 'dependants', 'privacy',
    ]
    if (mirrorKeys.some((k) => k in updates)) {
      this.getUser(userId)
        .then((fresh) => fresh ? this.writeUserProfileMirror(fresh) : undefined)
        .catch((err) => console.error('[db] mirror write failed', err))
    }
  },

  // Admin-triggered soft delete. Marks the user deactivated, removes the
  // /userProfiles mirror so they vanish from directory/search/DM picker,
  // and clears their group memberships. Firebase Auth account remains —
  // hard deletion needs Admin SDK (scripts/delete-user.js). Login is
  // blocked at the useAuth level for deactivated accounts.
  async softDeleteUser(userId: string): Promise<void> {
    // 1) Status flip on /users.
    await updateDoc(doc(db, 'users', userId), {
      status: 'deactivated',
      updatedAt: serverTimestamp(),
    })

    // 2) Drop the public profile mirror.
    try {
      await deleteDoc(doc(db, 'userProfiles', userId))
    } catch (err) {
      // Already gone — fine.
      console.warn('[db] userProfiles delete skipped', err)
    }

    // 3) Remove the user from every gathering's members subcollection.
    const gatheringSnap = await getDocs(collection(db, 'gatherings'))
    await Promise.all(gatheringSnap.docs.map(async (g) => {
      const ref = doc(db, 'gatherings', g.id, 'members', userId)
      const m = await getDoc(ref)
      if (m.exists()) await deleteDoc(ref)
    }))
  },

  // Build and write the privacy-filtered public profile from a user record.
  // Called on user create, on update, and on first login as a migration step
  // for users that pre-date this mirror.
  async writeUserProfileMirror(user: User): Promise<void> {
    const privacy: PrivacySettings = { ...DEFAULT_PRIVACY, ...(user.privacy || {}) }
    const profile: Record<string, unknown> = {
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      role: user.role,
      // Master discoverability flag. Directory/search/DM-picker filter on this.
      // Defaults to false (opt-in), so existing members stay hidden until they
      // toggle "List me in the directory" in their privacy settings.
      listInDirectory: privacy.listInDirectory === true,
      updatedAt: serverTimestamp(),
    }
    if (privacy.showBio !== false && user.bio) profile.bio = user.bio
    if (privacy.showInterests !== false && user.interests && user.interests.length > 0) profile.interests = user.interests
    if (privacy.showGallery !== false && user.gallery && user.gallery.length > 0) profile.gallery = user.gallery
    if (privacy.showPhone !== false && user.phone) profile.publicPhone = user.phone
    if (privacy.showEmail !== false && user.email) profile.publicEmail = user.email
    if (privacy.showFamily === true) {
      const familyEntries: Array<{ name: string; isChild?: boolean }> = []
      // Non-account dependants — first name + isChild flag.
      if (user.dependants && user.dependants.length > 0) {
        for (const d of user.dependants) {
          const firstName = (d.name || '').trim().split(/\s+/)[0]
          if (firstName) familyEntries.push({ name: firstName, isChild: !!d.isChild })
        }
      }
      // Accepted linked accounts — first name of the other side. Best-effort;
      // if the read fails we just skip the linked half, dependants still show.
      try {
        const links = await this.getFamilyLinks(user.id)
        for (const link of links) {
          if (link.status !== 'accepted') continue
          const otherName = link.senderId === user.id ? link.recipientName : link.senderName
          if (!otherName) continue
          const firstName = otherName.trim().split(/\s+/)[0]
          if (firstName) familyEntries.push({ name: firstName })
        }
      } catch (err) {
        console.error('[db] mirror: family-links read failed', err)
      }
      if (familyEntries.length > 0) profile.publicFamily = familyEntries
    }
    await setDoc(doc(db, 'userProfiles', user.id), profile, { merge: false })
  },

  // Re-runs the profile mirror for the given user. Used after family-link
  // mutations so the linked-family half stays in sync without waiting for
  // the next user-doc write to trigger the mirror.
  async refreshProfileMirror(userId: string): Promise<void> {
    const fresh = await this.getUser(userId)
    if (fresh) await this.writeUserProfileMirror(fresh)
  },

  async checkUsernameAvailable(username: string): Promise<boolean> {
    const docSnap = await getDoc(doc(db, 'usernames', username.toLowerCase()))
    return !docSnap.exists()
  },

  async createUsername(username: string, userId: string): Promise<void> {
    await setDoc(doc(db, 'usernames', username.toLowerCase()), {
      uid: userId,
      createdAt: serverTimestamp()
    })
  },

  async deleteUsername(username: string): Promise<void> {
    await deleteDoc(doc(db, 'usernames', username.toLowerCase()))
  },

  // ============================================
  // FAMILY LINKS
  // ============================================

  async sendFamilyLink(
    senderId: string,
    senderName: string,
    recipientId: string,
    recipientName: string,
    senderLabel = '',
    recipientLabel = '',
  ): Promise<string> {
    if (senderId === recipientId) throw new Error('Cannot link to yourself')
    const id = familyLinkId(senderId, recipientId)
    const participants = [senderId, recipientId].sort() as [string, string]
    await setDoc(doc(db, 'familyLinks', id), {
      participants,
      senderId,
      recipientId,
      senderName,
      recipientName,
      senderLabel,
      recipientLabel,
      status: 'pending',
      createdAt: serverTimestamp(),
    })
    // Notify the recipient. Non-blocking from the caller's view — if it
    // fails (rate limit, rule shift) the link itself still exists.
    addDoc(collection(db, 'notifications'), {
      userId: recipientId,
      type: 'family_link' as const,
      title: `${senderName} wants to link as family`,
      message: 'Accept on your Profile to RSVP for each other.',
      link: '/profile',
      read: false,
      createdAt: serverTimestamp(),
    }).catch((err) => console.error('[db] family-link notify failed', err))
    return id
  },

  async acceptFamilyLink(linkId: string, recipientLabel?: string): Promise<void> {
    if (recipientLabel !== undefined) {
      await updateDoc(doc(db, 'familyLinks', linkId), {
        status: 'accepted',
        acceptedAt: serverTimestamp(),
        recipientLabel,
      })
    } else {
      await updateDoc(doc(db, 'familyLinks', linkId), {
        status: 'accepted',
        acceptedAt: serverTimestamp(),
      })
    }
  },

  // Update only the side the current user is on. The caller computes
  // which side they are; rules enforce sender-edits-senderLabel and
  // recipient-edits-recipientLabel separately.
  async updateMyFamilyLinkLabel(
    linkId: string,
    side: 'sender' | 'recipient',
    label: string,
  ): Promise<void> {
    const field = side === 'sender' ? 'senderLabel' : 'recipientLabel'
    await updateDoc(doc(db, 'familyLinks', linkId), { [field]: label })
  },

  async deleteFamilyLink(linkId: string): Promise<void> {
    await deleteDoc(doc(db, 'familyLinks', linkId))
  },

  // All links (pending + accepted) where this user is a participant.
  // The component layer splits them into incoming/outgoing/accepted.
  async getFamilyLinks(userId: string): Promise<FamilyLink[]> {
    const q = query(
      collection(db, 'familyLinks'),
      where('participants', 'array-contains', userId),
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map((d) => docToObject<FamilyLink>(d))
  },

  async updateUserRole(userId: string, role: User['role']): Promise<void> {
    const docRef = doc(db, 'users', userId)
    await updateDoc(docRef, {
      role,
      updatedAt: serverTimestamp()
    })
  },

  // ============================================
  // GATHERINGS
  // ============================================

  async getGatherings(): Promise<Gathering[]> {
    const q = query(collection(db, 'gatherings'), orderBy('name'))
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<Gathering>(doc))
  },

  async getGathering(gatheringId: string): Promise<Gathering | null> {
    const docSnap = await getDoc(doc(db, 'gatherings', gatheringId))
    return docSnap.exists() ? docToObject<Gathering>(docSnap) : null
  },

  async getGatheringMemberCounts(gatheringIds: string[]): Promise<Record<string, number>> {
    if (gatheringIds.length === 0) return {}
    const counts = await Promise.all(
      gatheringIds.map(id => getDocs(collection(db, 'gatherings', id, 'members')))
    )
    return Object.fromEntries(gatheringIds.map((id, i) => [id, counts[i].size]))
  },

  async getGatheringMembers(gatheringId: string): Promise<GatheringMember[]> {
    const membersRef = collection(db, 'gatherings', gatheringId, 'members')
    const snapshot = await getDocs(membersRef)
    return snapshot.docs.map(doc => docToObject<GatheringMember>(doc))
  },

  // Read names + photos from the public-readable mirror, not /users.
  // /users is locked to self + admin/host, so reading it for the whole
  // members list silently failed for regular members and displayed the
  // raw uid as the name. Mirror reads work for everyone.
  async getGatheringMembersWithProfiles(gatheringId: string): Promise<Array<{ id: string; displayName: string; photoURL?: string }>> {
    const members = await this.getGatheringMembers(gatheringId)
    const profiles = await Promise.all(
      members.map(async (member) => {
        const profileDoc = await getDoc(doc(db, 'userProfiles', member.id))
        if (profileDoc.exists()) {
          const data = profileDoc.data()
          return { id: member.id, displayName: data.displayName || member.id, photoURL: data.photoURL }
        }
        return { id: member.id, displayName: member.id }
      })
    )
    return profiles
  },

  async getUserGatheringIds(userId: string, gatheringIds: string[]): Promise<Set<string>> {
    if (gatheringIds.length === 0) return new Set()
    const memberChecks = await Promise.all(
      gatheringIds.map(id =>
        getDoc(doc(db, 'gatherings', id, 'members', userId))
      )
    )
    return new Set(gatheringIds.filter((_, i) => memberChecks[i].exists()))
  },

  async joinGathering(gatheringId: string, userId: string): Promise<void> {
    await setDoc(
      doc(db, 'gatherings', gatheringId, 'members', userId),
      { joinedAt: serverTimestamp() }
    )
  },

  // Make sure the user is a member of every gathering in `gatheringIds`.
  // Idempotent — re-running is fine. Used after admin assigns a host
  // their gatherings so the host shows up under "My Groups" too.
  // Emits a `group_invite` notification for each genuinely new membership
  // (i.e. the member doc didn't exist before), skipping the community gathering.
  async ensureMembershipsForUser(userId: string, gatheringIds: string[]): Promise<void> {
    if (gatheringIds.length === 0) return

    // Check which memberships are new before writing
    const memberRefs = gatheringIds.map(gid =>
      doc(db, 'gatherings', gid, 'members', userId)
    )
    const existingSnaps = await Promise.all(memberRefs.map(ref => getDoc(ref)))
    const newGatheringIds = gatheringIds.filter((_, i) => !existingSnaps[i].exists())

    // Batch-write all memberships (merge so existing joinedAt is preserved)
    const batch = writeBatch(db)
    for (const gid of gatheringIds) {
      batch.set(
        doc(db, 'gatherings', gid, 'members', userId),
        { joinedAt: serverTimestamp() },
        { merge: true },
      )
    }
    await batch.commit()

    // Notify for each truly new membership (skip the community gathering — it auto-joins everyone).
    // Parallelize getDoc calls via Promise.all
    const notifyTargets = newGatheringIds.filter(gid => gid !== COMMUNITY_GATHERING_ID)
    await Promise.all(notifyTargets.map(async gid => {
      const gSnap = await getDoc(doc(db, 'gatherings', gid))
      return addDoc(collection(db, 'notifications'), {
        userId,
        type: 'group_invite' as const,
        title: `You were added to ${gSnap.data()?.name || 'a group'}`,
        message: '',
        link: `/groups/${gid}`,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(err => console.error('[db] group-add notify failed', err))
    }))
  },

  async leaveGathering(gatheringId: string, userId: string): Promise<void> {
    await deleteDoc(doc(db, 'gatherings', gatheringId, 'members', userId))
  },

  // Admin or host-of-this-gathering adds many members at once. Chunked at
  // 225 user ids per batch (2 ops/user — member doc + notification = 450
  // ops/batch). Skips users who are already members (silent dedupe).
  async bulkAddGatheringMembers(
    gatheringId: string,
    gatheringName: string,
    userIds: string[]
  ): Promise<{ added: number; skipped: number }> {
    if (userIds.length === 0) return { added: 0, skipped: 0 }

    const memberRefs = userIds.map(uid => doc(db, 'gatherings', gatheringId, 'members', uid))
    const existingSnaps = await Promise.all(memberRefs.map(ref => getDoc(ref)))
    const newUserIds = userIds.filter((_, i) => !existingSnaps[i].exists())
    const skipped = userIds.length - newUserIds.length

    if (newUserIds.length === 0) return { added: 0, skipped }

    for (let i = 0; i < newUserIds.length; i += 225) {
      const chunk = newUserIds.slice(i, i + 225)
      const batch = writeBatch(db)
      const now = serverTimestamp()
      for (const uid of chunk) {
        batch.set(
          doc(db, 'gatherings', gatheringId, 'members', uid),
          { joinedAt: now },
        )
        batch.set(
          doc(collection(db, 'notifications')),
          {
            userId: uid,
            type: 'group_invite' as const,
            title: `You were added to ${gatheringName}`,
            message: '',
            link: `/groups/${gatheringId}`,
            read: false,
            createdAt: now,
          },
        )
      }
      await batch.commit()
    }
    return { added: newUserIds.length, skipped }
  },

  async createGathering(gatheringData: Omit<Gathering, 'id' | 'createdAt' | 'updatedAt'>): Promise<Gathering> {
    const timestamp = serverTimestamp()
    const docRef = await addDoc(collection(db, 'gatherings'), {
      ...gatheringData,
      createdAt: timestamp,
      updatedAt: timestamp
    })
    return { id: docRef.id, ...gatheringData } as Gathering
  },

  async updateGathering(gatheringId: string, updates: Partial<Gathering>): Promise<void> {
    await updateDoc(doc(db, 'gatherings', gatheringId), {
      ...updates,
      updatedAt: serverTimestamp()
    })

    // Re-stamp openToAllMembers on every event in this gathering when its
    // privacy flips. This is load-bearing, not cosmetic: a stale
    // openToAllMembers flag makes the strict member-read rules reject the
    // WHOLE events list query, not just this one event. Going private also
    // force-unpublishes each event's website flag (isPublic) to hold the
    // invariant — a private group can't leave a stray "public" event behind.
    // Going public leaves each event's own isPublic as-is; we don't
    // auto-publish an event to the website just because its group did.
    if (updates.isPublic !== undefined) {
      const newOpenToAllMembers = updates.isPublic === true
      const q = query(collection(db, 'events'), where('gatheringId', '==', gatheringId))
      const snapshot = await getDocs(q)
      const docs = snapshot.docs
      for (let i = 0; i < docs.length; i += 450) {
        const batch = writeBatch(db)
        for (const d of docs.slice(i, i + 450)) {
          const patch: Partial<Event> = { openToAllMembers: newOpenToAllMembers }
          if (updates.isPublic === false) patch.isPublic = false
          batch.update(d.ref, patch)
        }
        await batch.commit()
      }
    }
  },

  async deleteGathering(gatheringId: string): Promise<void> {
    await deleteDoc(doc(db, 'gatherings', gatheringId))
  },

  async ensureCommunityGathering(): Promise<void> {
    const docRef = doc(db, 'gatherings', COMMUNITY_GATHERING_ID)
    const docSnap = await getDoc(docRef)
    if (!docSnap.exists()) {
      await setDoc(docRef, {
        name: COMMUNITY_GATHERING_NAME,
        description: 'The main community board for all Kiwi Church members',
        isPublic: true,
        featured: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      })
    }
  },

  async ensureCommunityMembership(userId: string): Promise<void> {
    const memberRef = doc(db, 'gatherings', COMMUNITY_GATHERING_ID, 'members', userId)
    const memberSnap = await getDoc(memberRef)
    if (!memberSnap.exists()) {
      await setDoc(memberRef, { joinedAt: serverTimestamp() })
    }
  },

  // ============================================
  // EVENTS
  // ============================================

  // The strict member-read rule (Task 5) can only prove a query is safe via
  // its own constraints — an unconstrained `collection('events')` query gets
  // rejected outright, because Firestore can't prove every returned doc is
  // readable. So this can't just filter client-side; it has to issue queries
  // whose constraints are themselves provably readable, then merge.
  async getEvents(
    options: EventQueryOptions = {},
    viewer?: { myPrivateGroupIds: string[] }
  ): Promise<Event[]> {
    const dateConstraints: QueryConstraint[] = []
    if (options.startDate) {
      dateConstraints.push(where('date', '>=', options.startDate))
    }
    if (options.endDate) {
      dateConstraints.push(where('date', '<=', options.endDate))
    }

    // Single-group queries stay as one query — the rule already allows a
    // member (or anyone, for a public group) to read that one gathering's
    // events, so there's nothing to split.
    if (options.gatheringId) {
      const constraints: QueryConstraint[] = [
        ...dateConstraints,
        where('gatheringId', '==', options.gatheringId),
        orderBy('date', 'asc'),
      ]
      if (options.limit) constraints.push(limit(options.limit))
      const snapshot = await getDocs(query(collection(db, 'events'), ...constraints))
      return snapshot.docs.map(doc => docToObject<Event>(doc)).sort(compareEventsByDateTime)
    }

    // Query P: openToAllMembers events — church-wide events plus every
    // public group's events. Provable via the rule's
    // `openToAllMembers == true` branch. Runs for every caller, including
    // anonymous/no-viewer ones.
    const pConstraints = [
      ...dateConstraints,
      where('openToAllMembers', '==', true),
      orderBy('date', 'asc'),
    ]
    const pSnap = await getDocs(query(collection(db, 'events'), ...pConstraints))
    const publicEvents = pSnap.docs.map(doc => docToObject<Event>(doc))

    // Query M: only the PRIVATE groups the viewer actually belongs to
    // (public ones are already covered by Query P). Provable via the rule's
    // membership branch. Skipped entirely when there's no viewer or the
    // viewer belongs to no private groups — an empty `in` clause is invalid
    // Firestore anyway, and there'd be nothing more to fetch.
    const myPrivateGroupIds = viewer?.myPrivateGroupIds ?? []
    let privateEventSets: Event[][] = []
    if (myPrivateGroupIds.length > 0) {
      // Firestore's `in` operator caps at 30 values. A member belonging to
      // more than 30 private groups isn't realistic at church scale, but
      // chunk anyway so this can't silently truncate results if it ever is.
      const chunks: string[][] = []
      for (let i = 0; i < myPrivateGroupIds.length; i += 30) {
        chunks.push(myPrivateGroupIds.slice(i, i + 30))
      }
      privateEventSets = await Promise.all(
        chunks.map(async (chunk) => {
          const mConstraints = [
            ...dateConstraints,
            where('gatheringId', 'in', chunk),
            orderBy('date', 'asc'),
          ]
          const snap = await getDocs(query(collection(db, 'events'), ...mConstraints))
          return snap.docs.map(doc => docToObject<Event>(doc))
        })
      )
    }

    return mergeEventQueryResults([publicEvents, ...privateEventSets], options.limit)
  },

  async getEvent(eventId: string): Promise<Event | null> {
    const docSnap = await getDoc(doc(db, 'events', eventId))
    return docSnap.exists() ? docToObject<Event>(docSnap) : null
  },

  async createEvent(eventData: Omit<Event, 'id' | 'createdAt' | 'updatedAt'>): Promise<Event> {
    const timestamp = serverTimestamp()
    // Defensive stamping: a caller that forgot to compute openToAllMembers
    // (or one we haven't audited) can't create a leaky record — resolve the
    // gathering ourselves and enforce the isPublic invariant on the write.
    let data = eventData
    if (data.openToAllMembers === undefined) {
      const gatheringsById = new Map<string, { isPublic: boolean }>()
      if (data.gatheringId) {
        const gathering = await this.getGathering(data.gatheringId)
        if (gathering) gatheringsById.set(data.gatheringId, gathering)
      }
      const openToAllMembers = computeOpenToAllMembers(data.gatheringId, gatheringsById)
      data = {
        ...data,
        openToAllMembers,
      }
    }
    // Invariant, enforced unconditionally: openToAllMembers === false must
    // always force isPublic: false on the write. Not just inside the branch
    // above — a caller can pass {openToAllMembers: false, isPublic: true}
    // directly and skip that branch entirely, and that leaky pair must never
    // reach Firestore.
    if (data.openToAllMembers === false) {
      data = { ...data, isPublic: false }
    }
    const docRef = await addDoc(collection(db, 'events'), {
      ...data,
      createdAt: timestamp,
      updatedAt: timestamp
    })
    return { id: docRef.id, ...data } as Event
  },

  // Bulk-create siblings of a recurring series. Each sibling shares `seriesId`
  // and carries its own date + recurrenceIndex; recurrence/recurrenceCount are
  // stamped on every occurrence so the UI can render "1 of 6" etc.
  async createEventSeries(
    baseData: Omit<Event, 'id' | 'createdAt' | 'updatedAt' | 'date' | 'recurrenceIndex'>,
    dates: string[],
  ): Promise<Event[]> {
    const timestamp = serverTimestamp()
    // Defensive stamping, same as createEvent — every sibling in the series
    // shares one gatheringId, so this resolves once for the whole batch.
    let base = baseData
    if (base.openToAllMembers === undefined) {
      const gatheringsById = new Map<string, { isPublic: boolean }>()
      if (base.gatheringId) {
        const gathering = await this.getGathering(base.gatheringId)
        if (gathering) gatheringsById.set(base.gatheringId, gathering)
      }
      const openToAllMembers = computeOpenToAllMembers(base.gatheringId, gatheringsById)
      base = {
        ...base,
        openToAllMembers,
      }
    }
    // Invariant, enforced unconditionally — see createEvent for why this
    // can't live only inside the branch above.
    if (base.openToAllMembers === false) {
      base = { ...base, isPublic: false }
    }
    const batch = writeBatch(db)
    const created: Event[] = []
    for (let i = 0; i < dates.length; i++) {
      const ref = doc(collection(db, 'events'))
      const data = {
        ...base,
        date: dates[i],
        recurrenceIndex: i,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      batch.set(ref, data)
      created.push({ id: ref.id, ...data } as unknown as Event)
    }
    await batch.commit()
    return created
  },

  async updateEvent(eventId: string, updates: Partial<Event>): Promise<void> {
    const eventRef = doc(db, 'events', eventId)
    const before = (await getDoc(eventRef)).data() as Event | undefined
    // A group change moves the event under a different privacy regime —
    // recompute openToAllMembers server-side (don't just trust the caller)
    // and re-apply the isPublic invariant.
    let patch = updates
    if (before && updates.gatheringId !== undefined && updates.gatheringId !== before.gatheringId) {
      const gatheringsById = new Map<string, { isPublic: boolean }>()
      if (updates.gatheringId) {
        const gathering = await this.getGathering(updates.gatheringId)
        if (gathering) gatheringsById.set(updates.gatheringId, gathering)
      }
      const openToAllMembers = computeOpenToAllMembers(updates.gatheringId, gatheringsById)
      patch = {
        ...updates,
        openToAllMembers,
      }
    }
    // Invariant, enforced unconditionally: whatever openToAllMembers value
    // this write leaves in effect — just recomputed above, explicitly passed
    // by the caller, or (if neither) already sitting on the existing
    // document — false must always force isPublic: false. Closes the hole
    // where a caller passes {openToAllMembers: false, isPublic: true}
    // directly, or updates isPublic without touching the group at all.
    const resolvedOpenToAllMembers = patch.openToAllMembers !== undefined
      ? patch.openToAllMembers
      : before?.openToAllMembers
    if (resolvedOpenToAllMembers === false) {
      patch = { ...patch, isPublic: false }
    }
    await updateDoc(eventRef, {
      ...patch,
      updatedAt: serverTimestamp()
    })
    if (before && (
      (patch.time !== undefined && patch.time !== before.time) ||
      (patch.endTime !== undefined && patch.endTime !== before.endTime) ||
      (patch.location !== undefined && patch.location !== before.location)
    )) {
      const after = { ...before, ...patch } as Event
      this.notifyEventAttendees(eventId, after, 'updated').catch(
        (err) => console.error('[db] event update notify failed', err)
      )
    }
  },

  // Update every event in a series whose date is >= the pivot event's date.
  // Title/description/time/location are propagated; date/recurrenceIndex
  // stay intact, and gatheringId is stripped — changing the group of a
  // whole series with attached RSVPs needs to be an explicit choice on the
  // single event, not a silent bulk side-effect.
  async updateEventSeries(
    pivot: Event,
    updates: Partial<Event>,
  ): Promise<number> {
    const fromDate = pivot.date
    const docs = (await getSeriesDocs(pivot)).filter((d) => (d.data().date as string) >= fromDate)
    const snapshot = { docs, size: docs.length }
    const batch = writeBatch(db)
    const {
      date: _date,
      recurrenceIndex: _idx,
      gatheringId: _gid,
      gatheringName: _gname,
      rsvpYesCount: _rc,
      // Never trust the client's openToAllMembers here. The Group <select>
      // isn't locked during a "this and following" edit, so a client could
      // compute it against a group it reselected but never actually applied
      // (gatheringId is stripped above — it genuinely can't change here).
      // Recomputed below from the series' REAL, persisted group instead.
      openToAllMembers: _clientOpenToAllMembers,
      ...safe
    } = updates
    void _date; void _idx; void _gid; void _gname; void _rc; void _clientOpenToAllMembers

    // All siblings share one gatheringId (it can't drift within a series),
    // so resolve it once from an actual fetched doc rather than the update
    // payload, and stamp every sibling from that ground truth. This is what
    // stops a private-group series from being written openToAllMembers/
    // isPublic: true off a dropdown value that was never saved.
    const realGatheringId = snapshot.docs[0]?.data().gatheringId as string | undefined
    const gatheringsById = new Map<string, { isPublic: boolean }>()
    if (realGatheringId) {
      const gathering = await this.getGathering(realGatheringId)
      if (gathering) gatheringsById.set(realGatheringId, gathering)
    }
    const openToAllMembers = computeOpenToAllMembers(realGatheringId, gatheringsById)

    snapshot.docs.forEach((d) => {
      const before = d.data() as Event
      // Admin can still publish/unpublish the series to the website, but a
      // private-group series can never end up isPublic: true regardless of
      // what was requested.
      const isPublic = (safe.isPublic !== undefined ? safe.isPublic : before.isPublic) && openToAllMembers
      batch.update(d.ref, { ...safe, openToAllMembers, isPublic, updatedAt: serverTimestamp() })
    })
    await batch.commit()

    // Fan-out notifications per event that actually changed
    if (safe.time !== undefined || safe.endTime !== undefined || safe.location !== undefined) {
      for (const d of snapshot.docs) {
        const before = d.data() as Event
        if (
          safe.time === before.time &&
          safe.endTime === before.endTime &&
          safe.location === before.location
        ) continue
        const after = { ...before, ...safe, id: d.id } as Event
        this.notifyEventAttendees(d.id, after, 'updated').catch(
          (err) => console.error('[db] series event notify failed', err)
        )
      }
    }

    return snapshot.size
  },

  // Change how an event repeats, from `pivot` onwards. The pivot document is kept (its RSVPs stay)
  // and becomes the first of a fresh series built from `dates`; the later events of its old series
  // are deleted (their RSVPs go with them) and the new dates created. Earlier events of the old
  // series are left alone, with their count trimmed to what's left of it. One date = stop repeating.
  async reshapeEventSeries(
    pivot: Event,
    shared: Partial<Event>,
    dates: string[],
    rule: { recurrence: EventRecurrence; monthlyBy?: MonthlyBy },
  ): Promise<number> {
    const timestamp = serverTimestamp()
    // Never trust the client's group flags: recompute from the group actually chosen
    const gatheringId = shared.gatheringId ?? pivot.gatheringId
    const gatheringsById = new Map<string, { isPublic: boolean }>()
    if (gatheringId) {
      const gathering = await this.getGathering(gatheringId)
      if (gathering) gatheringsById.set(gatheringId, gathering)
    }
    const openToAllMembers = computeOpenToAllMembers(gatheringId, gatheringsById)
    const {
      id: _id, date: _date, seriesId: _sid, recurrenceIndex: _idx, recurrenceCount: _cnt,
      recurrence: _rec, monthlyBy: _mb, rsvpYesCount: _rc, createdAt: _ca, updatedAt: _ua,
      ...safe
    } = shared
    void _id; void _date; void _sid; void _idx; void _cnt; void _rec; void _mb; void _rc; void _ca; void _ua
    const base = {
      ...safe,
      openToAllMembers,
      isPublic: (safe.isPublic ?? pivot.isPublic) && openToAllMembers,
    }

    const batch = writeBatch(db)
    if (pivot.seriesId) {
      const siblings = await getSeriesDocs(pivot)
      const others = siblings.filter((d) => d.id !== pivot.id)
      const later = others.filter((d) => (d.data().date as string) >= pivot.date)
      const earlier = others.filter((d) => (d.data().date as string) < pivot.date)
      later.forEach((d) => batch.delete(d.ref))
      earlier.forEach((d) => batch.update(d.ref, { recurrenceCount: earlier.length, updatedAt: timestamp }))
    }

    const pivotRef = doc(db, 'events', pivot.id)
    if (dates.length < 2 || rule.recurrence === 'none') {
      batch.update(pivotRef, {
        ...base,
        date: dates[0] ?? pivot.date,
        recurrence: 'none',
        recurrenceCount: 1,
        seriesId: deleteField(),
        recurrenceIndex: deleteField(),
        monthlyBy: deleteField(),
        updatedAt: timestamp,
      })
    } else {
      const seriesId = makeSeriesId()
      const seriesRule = {
        seriesId,
        recurrence: rule.recurrence,
        recurrenceCount: dates.length,
        ...(rule.recurrence === 'monthly' ? { monthlyBy: rule.monthlyBy ?? 'date' } : {}),
      }
      batch.update(pivotRef, {
        ...base,
        ...seriesRule,
        ...(rule.recurrence === 'monthly' ? {} : { monthlyBy: deleteField() }),
        date: dates[0],
        recurrenceIndex: 0,
        updatedAt: timestamp,
      })
      for (let i = 1; i < dates.length; i++) {
        batch.set(doc(collection(db, 'events')), {
          ...base,
          ...seriesRule,
          createdBy: pivot.createdBy ?? safe.createdBy,
          date: dates[i],
          recurrenceIndex: i,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
      }
    }
    await batch.commit()
    return dates.length
  },

  async notifyEventAttendees(eventId: string, event: Event, kind: 'updated' | 'cancelled'): Promise<void> {
    const rsvps = await getDocs(query(
      collection(db, 'events', eventId, 'rsvps'),
      where('status', 'in', ['yes', 'maybe'])
    ))
    const me = auth.currentUser?.uid
    const targets = rsvps.docs.map(d => d.id).filter(uid => uid !== me)
    if (targets.length === 0) return
    const title = kind === 'cancelled' ? `${event.title} was cancelled` : `${event.title} was updated`
    const now = serverTimestamp()
    for (let i = 0; i < targets.length; i += 450) {
      const batch = writeBatch(db)
      targets.slice(i, i + 450).forEach(uid => {
        batch.set(doc(collection(db, 'notifications')), {
          userId: uid, type: 'event_update' as const,
          title, message: '', link: `/events/${eventId}`,
          read: false, createdAt: now,
        })
      })
      await batch.commit()
    }
  },

  async deleteEvent(eventId: string): Promise<void> {
    await deleteDoc(doc(db, 'events', eventId))
  },

  // Delete a whole series, or (fromDate) this event and every later one.
  async deleteEventSeries(pivot: Event, fromDate?: string): Promise<number> {
    const docs = (await getSeriesDocs(pivot)).filter((d) => !fromDate || (d.data().date as string) >= fromDate)
    const batch = writeBatch(db)
    docs.forEach((d) => batch.delete(d.ref))
    await batch.commit()
    return docs.length
  },

  // ============================================
  // RSVPS
  // ============================================

  async getRSVPs(eventId: string): Promise<RSVP[]> {
    const rsvpsRef = collection(db, 'events', eventId, 'rsvps')
    const snapshot = await getDocs(rsvpsRef)
    return snapshot.docs.map(doc => docToObject<RSVP>(doc))
  },

  async getUserRSVP(eventId: string, userId: string): Promise<RSVP | null> {
    const docSnap = await getDoc(doc(db, 'events', eventId, 'rsvps', userId))
    return docSnap.exists() ? docToObject<RSVP>(docSnap) : null
  },

  async setRSVP(
    eventId: string,
    userId: string,
    status: 'yes' | 'no' | 'maybe',
    notes = '',
    attendees: RSVPAttendee[] = [],
    guestCount = 0,
    selfAttending = true,
    userName = '',
    userPhotoURL = '',
  ): Promise<void> {
    const eventRef = doc(db, 'events', eventId)
    const rsvpRef = doc(db, 'events', eventId, 'rsvps', userId)
    let prevStatus: string | undefined
    await runTransaction(db, async (txn) => {
      const existing = await txn.get(rsvpRef)
      prevStatus = existing.exists() ? (existing.data().status as string | undefined) : undefined
      txn.set(rsvpRef, {
        userId,
        userName,
        userPhotoURL,
        status,
        notes,
        attendees,
        guestCount,
        selfAttending,
        updatedAt: serverTimestamp(),
      })
      const wasYes = prevStatus === 'yes'
      const isYes = status === 'yes'
      if (wasYes !== isYes) {
        txn.update(eventRef, {
          rsvpYesCount: increment(isYes ? 1 : -1),
        })
      }
    })
    // Notify event host when someone transitions TO yes/maybe (best-effort, non-blocking)
    const wasGoing = prevStatus === 'yes' || prevStatus === 'maybe'
    const isGoing = status === 'yes' || status === 'maybe'
    if (isGoing && !wasGoing) {
      getDoc(eventRef).then((eventSnap) => {
        const event = eventSnap.data() as Event | undefined
        if (event?.createdBy && event.createdBy !== userId) {
          addDoc(collection(db, 'notifications'), {
            userId: event.createdBy,
            type: 'event_update' as const,
            title: `${userName} RSVP'd to ${event.title}`,
            message: '',
            link: `/events/${eventId}`,
            read: false,
            createdAt: serverTimestamp(),
          }).catch((err) => console.error('[db] rsvp notify failed', err))
        }
      }).catch((err) => console.error('[db] rsvp notify event fetch failed', err))
    }
  },

  async removeRSVP(eventId: string, userId: string): Promise<void> {
    const eventRef = doc(db, 'events', eventId)
    const rsvpRef = doc(db, 'events', eventId, 'rsvps', userId)
    await runTransaction(db, async (txn) => {
      const existing = await txn.get(rsvpRef)
      const wasYes = existing.exists() && existing.data().status === 'yes'
      txn.delete(rsvpRef)
      if (wasYes) {
        txn.update(eventRef, {
          rsvpYesCount: increment(-1),
        })
      }
    })
  },

  // Legacy aggregate fallback for events that pre-date the denormalised
  // rsvpYesCount field. The Hosting page hydrates these on demand.
  async getEventGoingCount(eventId: string): Promise<number> {
    const q = query(collection(db, 'events', eventId, 'rsvps'), where('status', '==', 'yes'))
    const snap = await getCountFromServer(q)
    return snap.data().count
  },

  async getEventGoingCounts(eventIds: string[]): Promise<Record<string, number>> {
    const results = await Promise.all(
      eventIds.map(async (id) => [id, await this.getEventGoingCount(id)] as const),
    )
    return Object.fromEntries(results)
  },

  // ============================================
  // KETE (BLOG)
  // ============================================

  async getKetePosts(options: KeteQueryOptions = {}): Promise<KetePost[]> {
    const constraints = []
    if (options.published !== undefined) {
      constraints.push(where('published', '==', options.published))
    }
    constraints.push(orderBy('publishedAt', 'desc'))
    if (options.limit) {
      constraints.push(limit(options.limit))
    }

    const q = query(collection(db, 'kete'), ...constraints)
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<KetePost>(doc))
  },

  async getKetePost(postId: string): Promise<KetePost | null> {
    const docSnap = await getDoc(doc(db, 'kete', postId))
    return docSnap.exists() ? docToObject<KetePost>(docSnap) : null
  },

  async getMyKeteDrafts(userId: string): Promise<KetePost[]> {
    const q = query(
      collection(db, 'kete'),
      where('authorId', '==', userId),
      where('published', '==', false),
      orderBy('updatedAt', 'desc')
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<KetePost>(doc))
  },

  allocateKetePostRef(): { id: string } {
    const ref = doc(collection(db, 'kete'))
    return { id: ref.id }
  },

  async createKetePost(postData: Omit<KetePost, 'id' | 'createdAt' | 'updatedAt'>): Promise<KetePost> {
    const timestamp = serverTimestamp()
    const docRef = await addDoc(collection(db, 'kete'), {
      ...postData,
      published: postData.published || false,
      publishedAt: postData.published ? timestamp : null,
      createdAt: timestamp,
      updatedAt: timestamp
    })
    return { id: docRef.id, ...postData } as KetePost
  },

  async createKetePostWithId(
    postId: string,
    postData: Omit<KetePost, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<KetePost> {
    const timestamp = serverTimestamp()
    await setDoc(doc(db, 'kete', postId), {
      ...postData,
      published: postData.published || false,
      publishedAt: postData.published ? timestamp : null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    return { id: postId, ...postData } as KetePost
  },

  async updateKetePost(postId: string, updates: Partial<KetePost>): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: any = {
      ...updates,
      updatedAt: serverTimestamp()
    }
    if (updates.published && !updates.publishedAt) {
      updateData.publishedAt = serverTimestamp()
    }
    await updateDoc(doc(db, 'kete', postId), updateData)
  },

  async deleteKetePost(postId: string): Promise<void> {
    await deleteDoc(doc(db, 'kete', postId))
  },

  // One-shot backfill: any kete docs missing the `visibility` field get
  // it set to 'public' (matching their existing behaviour — they were
  // publicly readable before this field existed). Idempotent — safe to
  // call on every admin session.
  async migrateKeteVisibility(): Promise<number> {
    const snapshot = await getDocs(collection(db, 'kete'))
    const needsMigration = snapshot.docs.filter(d => {
      const data = d.data()
      return data.visibility !== 'public' && data.visibility !== 'members'
    })
    if (needsMigration.length === 0) return 0
    for (let i = 0; i < needsMigration.length; i += 450) {
      const chunk = needsMigration.slice(i, i + 450)
      const batch = writeBatch(db)
      for (const d of chunk) {
        batch.update(d.ref, { visibility: 'public' })
      }
      await batch.commit()
    }
    return needsMigration.length
  },

  async getKeteComments(postId: string): Promise<KeteComment[]> {
    const q = query(
      collection(db, 'kete', postId, 'comments'),
      orderBy('createdAt', 'asc')
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<KeteComment>(doc))
  },

  async addKeteComment(postId: string, commentData: Omit<KeteComment, 'id' | 'createdAt'>): Promise<KeteComment> {
    const docRef = await addDoc(collection(db, 'kete', postId, 'comments'), {
      ...commentData,
      createdAt: serverTimestamp()
    })
    return { id: docRef.id, ...commentData } as KeteComment
  },

  async deleteKeteComment(postId: string, commentId: string): Promise<void> {
    await deleteDoc(doc(db, 'kete', postId, 'comments', commentId))
  },

  // ============================================
  // MESSAGE BOARDS
  // ============================================

  async getBoardPosts(gatheringId: string, options: { limit?: number } = {}): Promise<BoardPost[]> {
    let q = query(
      collection(db, 'messageBoards', gatheringId, 'posts'),
      orderBy('createdAt', 'desc')
    )
    if (options.limit) {
      q = query(q, limit(options.limit))
    }
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<BoardPost>(doc))
  },

  async createBoardPost(gatheringId: string, postData: Omit<BoardPost, 'id' | 'createdAt' | 'updatedAt'>): Promise<BoardPost> {
    const timestamp = serverTimestamp()
    const docRef = await addDoc(collection(db, 'messageBoards', gatheringId, 'posts'), {
      ...postData,
      createdAt: timestamp,
      updatedAt: timestamp
    })
    return { id: docRef.id, ...postData } as BoardPost
  },

  async updateBoardPost(gatheringId: string, postId: string, updates: Partial<BoardPost>): Promise<void> {
    await updateDoc(doc(db, 'messageBoards', gatheringId, 'posts', postId), {
      ...updates,
      updatedAt: serverTimestamp()
    })
  },

  async deleteBoardPost(gatheringId: string, postId: string): Promise<void> {
    await deleteDoc(doc(db, 'messageBoards', gatheringId, 'posts', postId))
  },

  async pinPost(gatheringId: string, postId: string, userId: string): Promise<void> {
    const ref = doc(db, 'messageBoards', gatheringId, 'posts', postId)
    const snap = await getDoc(ref)
    if (!snap.exists() || snap.data().pinned === true) return
    const isCommunity = gatheringId === COMMUNITY_GATHERING_ID
    await updateDoc(ref, {
      pinned: true,
      pinnedAt: serverTimestamp(),
      pinnedBy: userId,
      ...(isCommunity ? { announcementBroadcastStatus: 'pending' } : {}),
    })
    if (isCommunity) {
      const postData = { ...snap.data(), pinnedBy: userId } as BoardPost
      this.runAnnouncementBroadcast(postId, postData)
        .catch(err => console.error('[db] announcement broadcast failed', err))
    }
  },

  async runAnnouncementBroadcast(postId: string, post: BoardPost): Promise<void> {
    const postRef = doc(db, 'messageBoards', COMMUNITY_GATHERING_ID, 'posts', postId)
    const members = await this.getGatheringMembers(COMMUNITY_GATHERING_ID)
    const targets = members.map(m => m.id).filter(uid => uid !== post.pinnedBy)
    if (targets.length === 0) {
      await updateDoc(postRef, {
        announcementBroadcastStatus: 'sent',
        broadcastCompletedAt: serverTimestamp(),
      })
      return
    }
    const title = `New announcement: ${(post.content || '').replace(/<[^>]+>/g, '').slice(0, 60)}`
    const now = serverTimestamp()

    for (let i = 0; i < targets.length; i += 450) {
      const batch = writeBatch(db)
      targets.slice(i, i + 450).forEach(uid => {
        batch.set(doc(db, 'notifications', `announce_${postId}_${uid}`), {
          userId: uid,
          type: 'announcement' as const,
          title,
          message: '',
          link: '/home',
          read: false,
          createdAt: now,
        })
      })
      await batch.commit()
    }

    await updateDoc(postRef, {
      announcementBroadcastStatus: 'sent',
      broadcastCompletedAt: serverTimestamp(),
    })
  },

  async resumePendingAnnouncements(): Promise<void> {
    const pending = await getDocs(query(
      collection(db, 'messageBoards', COMMUNITY_GATHERING_ID, 'posts'),
      where('pinned', '==', true),
      where('announcementBroadcastStatus', '==', 'pending')
    ))
    for (const s of pending.docs) {
      await this.runAnnouncementBroadcast(s.id, s.data() as BoardPost)
        .catch(err => console.error('[db] resume broadcast failed', s.id, err))
    }
  },

  async unpinPost(gatheringId: string, postId: string): Promise<void> {
    const ref = doc(db, 'messageBoards', gatheringId, 'posts', postId)
    await updateDoc(ref, { pinned: false, pinnedAt: null, pinnedBy: null })
  },

  async getPostComments(gatheringId: string, postId: string): Promise<BoardComment[]> {
    const q = query(
      collection(db, 'messageBoards', gatheringId, 'posts', postId, 'comments'),
      orderBy('createdAt', 'asc')
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<BoardComment>(doc))
  },

  // Cheap aggregate count so the collapsed comment button can show "N comments"
  // without loading every comment doc for every post on the feed.
  async getPostCommentCount(gatheringId: string, postId: string): Promise<number> {
    const snap = await getCountFromServer(
      collection(db, 'messageBoards', gatheringId, 'posts', postId, 'comments')
    )
    return snap.data().count
  },

  async addPostComment(gatheringId: string, postId: string, commentData: Omit<BoardComment, 'id' | 'createdAt'>): Promise<BoardComment> {
    const docRef = await addDoc(
      collection(db, 'messageBoards', gatheringId, 'posts', postId, 'comments'),
      {
        ...commentData,
        createdAt: serverTimestamp()
      }
    )
    return { id: docRef.id, ...commentData } as BoardComment
  },

  async deletePostComment(gatheringId: string, postId: string, commentId: string): Promise<void> {
    await deleteDoc(doc(db, 'messageBoards', gatheringId, 'posts', postId, 'comments', commentId))
  },

  async votePoll(gatheringId: string, postId: string, userId: string, optionIndex: number): Promise<void> {
    const postRef = doc(db, 'messageBoards', gatheringId, 'posts', postId)
    await updateDoc(postRef, {
      [`poll.votes.${userId}`]: optionIndex,
      updatedAt: serverTimestamp(),
    })
  },

  async addReaction(gatheringId: string, postId: string, emoji: string, userId: string): Promise<void> {
    const postRef = doc(db, 'messageBoards', gatheringId, 'posts', postId)
    const postSnap = await getDoc(postRef)
    if (!postSnap.exists()) return
    const data = postSnap.data()
    const reactions = data.reactions || {}
    const users: string[] = reactions[emoji] || []
    if (users.includes(userId)) {
      reactions[emoji] = users.filter((id: string) => id !== userId)
      if (reactions[emoji].length === 0) delete reactions[emoji]
    } else {
      reactions[emoji] = [...users, userId]
    }
    await updateDoc(postRef, { reactions, updatedAt: serverTimestamp() })
  },

  // ============================================
  // GROUP RESOURCES
  // ============================================

  async getGroupResources(gatheringId: string): Promise<GroupResource[]> {
    const resourcesRef = collection(db, 'gatherings', gatheringId, 'resources')
    const q = query(resourcesRef, orderBy('createdAt', 'desc'))
    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<GroupResource>(doc))
  },

  async addGroupResource(
    gatheringId: string,
    data: Omit<GroupResource, 'id' | 'createdAt'>
  ): Promise<GroupResource> {
    const resourcesRef = collection(db, 'gatherings', gatheringId, 'resources')
    const docRef = await addDoc(resourcesRef, {
      ...data,
      createdAt: serverTimestamp(),
    })
    return { ...data, id: docRef.id, createdAt: new Date() } as GroupResource
  },

  async updateGroupResource(
    gatheringId: string,
    resourceId: string,
    updates: Partial<Pick<GroupResource, 'title' | 'description' | 'tags'>>
  ): Promise<void> {
    const docRef = doc(db, 'gatherings', gatheringId, 'resources', resourceId)
    await updateDoc(docRef, updates)
  },

  async deleteGroupResource(gatheringId: string, resourceId: string): Promise<void> {
    const docRef = doc(db, 'gatherings', gatheringId, 'resources', resourceId)
    await deleteDoc(docRef)
  },

  subscribeToGroupResources(
    gatheringId: string,
    callback: (resources: GroupResource[]) => void
  ): Unsubscribe {
    const resourcesRef = collection(db, 'gatherings', gatheringId, 'resources')
    const q = query(resourcesRef, orderBy('createdAt', 'desc'))
    return onSnapshot(q, (snapshot) => {
      const resources = snapshot.docs.map(doc => docToObject<GroupResource>(doc))
      callback(resources)
    })
  },

  // ============================================
  // NOTIFICATIONS
  // ============================================

  async getUserNotifications(userId: string, options: { unreadOnly?: boolean; limit?: number } = {}): Promise<Notification[]> {
    let q = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc')
    )

    if (options.unreadOnly) {
      q = query(
        collection(db, 'notifications'),
        where('userId', '==', userId),
        where('read', '==', false),
        orderBy('createdAt', 'desc')
      )
    }

    if (options.limit) {
      q = query(q, limit(options.limit))
    }

    const snapshot = await getDocs(q)
    return snapshot.docs.map(doc => docToObject<Notification>(doc))
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      readAt: serverTimestamp()
    })
  },

  async markAllNotificationsRead(userId: string): Promise<void> {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      where('read', '==', false)
    )
    const snapshot = await getDocs(q)

    const batch = writeBatch(db)
    const timestamp = serverTimestamp()

    snapshot.docs.forEach(docSnap => {
      batch.update(docSnap.ref, { read: true, readAt: timestamp })
    })

    await batch.commit()
  },

  async createMentionNotifications(
    mentionedUserIds: string[],
    context: {
      authorId: string
      authorName: string
      gatheringId: string
      gatheringName: string
      postId: string
      commentId?: string
      snippet: string
    }
  ): Promise<void> {
    const batch = writeBatch(db)
    const timestamp = serverTimestamp()

    for (const userId of mentionedUserIds.slice(0, 50)) {
      if (userId === context.authorId) continue
      const notifRef = doc(collection(db, 'notifications'))
      batch.set(notifRef, {
        userId,
        type: 'mention' as const,
        title: `${context.authorName} mentioned you`,
        message: context.snippet.length > 80
          ? context.snippet.slice(0, 80) + '...'
          : context.snippet,
        link: boardPostLink(context.gatheringId, context.postId),
        read: false,
        createdAt: timestamp,
      })
    }

    await batch.commit()
  },

  async createGroupMentionNotifications(
    gatheringIds: string[],
    context: {
      authorId: string
      authorName: string
      sourceGatheringId: string
      sourceGatheringName: string
      postId: string
      commentId?: string
      snippet: string
    }
  ): Promise<void> {
    const allMemberIds = new Set<string>()
    for (const gId of gatheringIds.slice(0, 10)) {
      const members = await this.getGatheringMembers(gId)
      for (const m of members) {
        if (m.id !== context.authorId) allMemberIds.add(m.id)
      }
    }

    if (allMemberIds.size === 0) return

    const batch = writeBatch(db)
    const timestamp = serverTimestamp()
    let count = 0

    for (const userId of allMemberIds) {
      if (count >= 500) break
      const notifRef = doc(collection(db, 'notifications'))
      batch.set(notifRef, {
        userId,
        type: 'mention' as const,
        title: `${context.authorName} mentioned a group you're in`,
        message: context.snippet.length > 80
          ? context.snippet.slice(0, 80) + '...'
          : context.snippet,
        link: boardPostLink(context.sourceGatheringId, context.postId),
        read: false,
        createdAt: timestamp,
      })
      count++
    }

    await batch.commit()
  },

  createCommentNotification(context: {
    recipientId: string
    authorId: string
    authorName: string
    gatheringId: string
    postId: string
    isReply: boolean
    snippet: string
  }): void {
    if (context.recipientId === context.authorId) return
    const verb = context.isReply ? 'replied to your comment' : 'commented on your post'
    addDoc(collection(db, 'notifications'), {
      userId: context.recipientId,
      type: 'new_comment' as const,
      title: `${context.authorName} ${verb}`,
      message: context.snippet.length > 80
        ? context.snippet.slice(0, 80) + '...'
        : context.snippet,
      link: boardPostLink(context.gatheringId, context.postId),
      read: false,
      createdAt: serverTimestamp(),
    }).catch((err) => console.error('[db] comment notify failed', err))
  },

  // ============================================
  // REPORTS (Content Moderation)
  // ============================================

  async createReport(reportData: Omit<Report, 'id' | 'createdAt'>): Promise<Report> {
    const docRef = await addDoc(collection(db, 'reports'), {
      ...reportData,
      createdAt: serverTimestamp(),
    })
    return { id: docRef.id, ...reportData, createdAt: new Date() } as Report
  },

  async getReports(options?: { status?: ReportStatus }): Promise<Report[]> {
    const constraints: Parameters<typeof query>[1][] = [orderBy('createdAt', 'desc')]
    if (options?.status) {
      constraints.push(where('status', '==', options.status))
    }
    const q = query(collection(db, 'reports'), ...constraints)
    const snapshot = await getDocs(q)
    return snapshot.docs.map(d => docToObject<Report>(d))
  },

  async updateReportStatus(reportId: string, status: ReportStatus, reviewerId: string): Promise<void> {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      reviewedBy: reviewerId,
      reviewedAt: serverTimestamp(),
    })
  },

  // ============================================
  // BUG REPORTS
  // ============================================

  // Pre-allocate a doc id so photos can upload to a stable bugReports/{id}/ path
  // before the report doc's photoURLs/diagnostics are patched in (Kete pattern).
  createBugReportRef(): string {
    return doc(collection(db, 'bugReports')).id
  },

  async createBugReport(
    id: string,
    data: {
      reporterId: string
      reporterName: string
      reporterEmail: string
      description: string
    }
  ): Promise<void> {
    await setDoc(doc(db, 'bugReports', id), {
      ...data,
      photoURLs: [],
      status: 'new',
      diagnostics: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  },

  // Reporter's own follow-up write — limited to photoURLs + diagnostics by rules.
  async finalizeBugReport(
    id: string,
    photoURLs: string[],
    diagnostics: BugReportDiagnostics
  ): Promise<void> {
    await updateDoc(doc(db, 'bugReports', id), {
      photoURLs,
      diagnostics,
      updatedAt: serverTimestamp(),
    })
  },

  async getBugReports(status?: BugReportStatus): Promise<BugReport[]> {
    const constraints: Parameters<typeof query>[1][] = [orderBy('createdAt', 'desc')]
    if (status) {
      constraints.push(where('status', '==', status))
    }
    const q = query(collection(db, 'bugReports'), ...constraints)
    const snapshot = await getDocs(q)
    return snapshot.docs.map(d => docToObject<BugReport>(d))
  },

  async getNewBugReportCount(): Promise<number> {
    const q = query(collection(db, 'bugReports'), where('status', '==', 'new'))
    const snap = await getCountFromServer(q)
    return snap.data().count
  },

  async updateBugReport(
    id: string,
    updates: { status?: BugReportStatus; adminNotes?: string }
  ): Promise<void> {
    await updateDoc(doc(db, 'bugReports', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    })
  },

  // ============================================
  // REAL-TIME LISTENERS
  // ============================================

  // Not mounted anywhere in the app as of 2026-07-16 (no useEventsSubscription
  // callers), but scoped defensively so it can't leak private-group events if
  // someone wires it up later: constrained to openToAllMembers, mirroring
  // getEvents' Query P. Full membership-scoped real-time (the equivalent of
  // Query M, resubscribing as the viewer's private groups change) is
  // deferred until this is actually used.
  subscribeToEvents(callback: (events: Event[]) => void, options: EventQueryOptions = {}): Unsubscribe {
    const constraints = []
    if (options.startDate) {
      constraints.push(where('date', '>=', options.startDate))
    }
    if (options.gatheringId) {
      constraints.push(where('gatheringId', '==', options.gatheringId))
    } else {
      constraints.push(where('openToAllMembers', '==', true))
    }
    constraints.push(orderBy('date', 'asc'))

    const q = query(collection(db, 'events'), ...constraints)
    return onSnapshot(q, snapshot => {
      const events = snapshot.docs.map(doc => docToObject<Event>(doc))
      callback(events)
    })
  },

  subscribeToBoardPosts(gatheringId: string, callback: (posts: BoardPost[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'messageBoards', gatheringId, 'posts'),
      orderBy('createdAt', 'desc'),
      limit(50)
    )
    return onSnapshot(q, snapshot => {
      const posts = snapshot.docs.map(doc => docToObject<BoardPost>(doc))
      callback(posts)
    })
  },

  subscribeToPostComments(
    gatheringId: string,
    postId: string,
    callback: (comments: BoardComment[]) => void
  ): Unsubscribe {
    const q = query(
      collection(db, 'messageBoards', gatheringId, 'posts', postId, 'comments'),
      orderBy('createdAt', 'asc')
    )
    return onSnapshot(q, snapshot => {
      const comments = snapshot.docs.map(doc => docToObject<BoardComment>(doc))
      callback(comments)
    })
  },

  subscribeToNotifications(userId: string, callback: (notifications: Notification[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      where('read', '==', false),
      orderBy('createdAt', 'desc'),
      limit(20)
    )
    return onSnapshot(q, snapshot => {
      const notifications = snapshot.docs.map(doc => docToObject<Notification>(doc))
      callback(notifications)
    })
  },

  // ============================================
  // DIRECT MESSAGES
  // ============================================

  getConversationId(userIdA: string, userIdB: string): string {
    return [userIdA, userIdB].sort().join('_')
  },

  async getOrCreateConversation(
    currentUserId: string,
    currentUser: ConversationParticipant,
    otherUserId: string,
    otherUser: ConversationParticipant
  ): Promise<Conversation> {
    const conversationId = this.getConversationId(currentUserId, otherUserId)
    const docRef = doc(db, 'conversations', conversationId)

    // getDoc throws permission error on non-existent docs because the read
    // rule references resource.data which is null. Catch and treat as "create".
    try {
      const docSnap = await getDoc(docRef)
      if (docSnap.exists()) {
        return docToObject<Conversation>(docSnap)
      }
    } catch {
      // Permission denied = document doesn't exist yet, proceed to create
    }

    const timestamp = serverTimestamp()
    const conversationData = {
      participantIds: [currentUserId, otherUserId].sort(),
      participants: {
        [currentUserId]: currentUser,
        [otherUserId]: otherUser,
      },
      lastReadAt: {
        [currentUserId]: timestamp,
        [otherUserId]: timestamp,
      },
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    await setDoc(docRef, conversationData)
    return { id: conversationId, ...conversationData } as unknown as Conversation
  },

  async getConversation(conversationId: string): Promise<Conversation | null> {
    const docSnap = await getDoc(doc(db, 'conversations', conversationId))
    return docSnap.exists() ? docToObject<Conversation>(docSnap) : null
  },

  async getUserConversations(userId: string): Promise<Conversation[]> {
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', userId),
      orderBy('updatedAt', 'desc')
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map(d => docToObject<Conversation>(d))
  },

  async getMessages(conversationId: string, messageLimit = 50): Promise<DirectMessage[]> {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(messageLimit)
    )
    const snapshot = await getDocs(q)
    return snapshot.docs.map(d => docToObject<DirectMessage>(d))
  },

  async sendMessage(
    conversationId: string,
    messageData: Omit<DirectMessage, 'id' | 'conversationId' | 'createdAt'>
  ): Promise<DirectMessage> {
    const timestamp = serverTimestamp()
    const batch = writeBatch(db)

    const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'))
    batch.set(msgRef, {
      ...messageData,
      conversationId,
      createdAt: timestamp,
    })

    const convRef = doc(db, 'conversations', conversationId)
    batch.update(convRef, {
      lastMessage: {
        content: messageData.content,
        senderId: messageData.senderId,
        senderName: messageData.senderName,
        createdAt: timestamp,
      },
      updatedAt: timestamp,
    })

    await batch.commit()
    return { id: msgRef.id, ...messageData, conversationId } as DirectMessage
  },

  async markConversationRead(conversationId: string, userId: string): Promise<void> {
    await updateDoc(doc(db, 'conversations', conversationId), {
      [`lastReadAt.${userId}`]: serverTimestamp(),
    })
    // Reading the conversation also clears its DM notifications, so the bell and
    // the app-icon badge (both = unread notifications) drop in step with Messages.
    // Equality-only filters → served by single-field indexes, no composite needed.
    try {
      const unread = await getDocs(query(
        collection(db, 'notifications'),
        where('userId', '==', userId),
        where('type', '==', 'direct_message'),
        where('read', '==', false),
        where('link', '==', `/messages/${conversationId}`)
      ))
      if (unread.empty) return
      const batch = writeBatch(db)
      unread.docs.forEach((d) => batch.update(d.ref, { read: true, readAt: serverTimestamp() }))
      await batch.commit()
    } catch (err) {
      console.warn('[notifications] could not clear DM notifications', err)
    }
  },

  subscribeToConversations(userId: string, callback: (conversations: Conversation[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', userId),
      orderBy('updatedAt', 'desc')
    )
    return onSnapshot(q, snapshot => {
      const conversations = snapshot.docs.map(d => docToObject<Conversation>(d))
      callback(conversations)
    }, (error) => {
      console.error('Conversations subscription error:', error)
    })
  },

  subscribeToMessages(conversationId: string, callback: (messages: DirectMessage[]) => void): Unsubscribe {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc')
    )
    return onSnapshot(q, snapshot => {
      const messages = snapshot.docs.map(d => docToObject<DirectMessage>(d))
      callback(messages)
    }, (error) => {
      console.error('Messages subscription error:', error)
    })
  },

  async createDmNotification(
    recipientId: string,
    senderName: string,
    conversationId: string,
    snippet: string
  ): Promise<void> {
    await addDoc(collection(db, 'notifications'), {
      userId: recipientId,
      type: 'direct_message' as const,
      title: `${senderName} sent you a message`,
      message: snippet.length > 80 ? snippet.slice(0, 80) + '...' : snippet,
      link: `/messages/${conversationId}`,
      read: false,
      createdAt: serverTimestamp(),
    })
  }
}
