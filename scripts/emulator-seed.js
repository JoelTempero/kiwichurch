// Seeds the LOCAL Firebase emulators with a small, made-up church so the portal can be clicked
// through and screenshotted without touching production.
//
//   npx firebase emulators:start --only auth,firestore,storage --project kiwichurch-1ef0f
//   node scripts/emulator-seed.js
//   VITE_USE_EMULATORS=true npx vite --port 5318
//
// Test sign-ins (emulator only, never real accounts):
//   admin:  admin@test.kiwichurch.local  / emulator-only-1
//   member: member@test.kiwichurch.local / emulator-only-1
//
// Refuses to run unless the emulator hosts are set, so it can never write to production.
import { createRequire } from 'node:module'

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099'
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199'
if (!process.env.FIRESTORE_EMULATOR_HOST.includes('127.0.0.1') && !process.env.FIRESTORE_EMULATOR_HOST.includes('localhost')) {
  throw new Error('Emulator hosts only')
}

const require = createRequire(import.meta.url)
const admin = require('firebase-admin')
admin.initializeApp({ projectId: 'kiwichurch-1ef0f' })
const db = admin.firestore()
const auth = admin.auth()
const { Timestamp, FieldValue } = admin.firestore

const PASSWORD = 'emulator-only-1'
const now = Date.now()
const day = 86400000
const iso = (offsetDays) => new Date(now + offsetDays * day).toISOString().slice(0, 10)
const ts = (offsetDays) => Timestamp.fromMillis(now + offsetDays * day)

async function user(email, displayName, role, extra = {}) {
  let rec
  try { rec = await auth.getUserByEmail(email) } catch { rec = await auth.createUser({ email, password: PASSWORD, displayName }) }
  await db.doc(`users/${rec.uid}`).set({
    email, displayName, role, status: 'active', canPostKete: role === 'admin',
    privacy: { listInDirectory: true, showEmail: true, showBio: true, showGroups: true },
    bio: 'Here for the shared meals and honest questions.', interests: ['tramping', 'gardening'],
    createdAt: ts(-90), updatedAt: ts(-1), ...extra,
  })
  await db.doc(`userProfiles/${rec.uid}`).set({
    displayName, role, bio: 'Here for the shared meals and honest questions.', interests: ['tramping', 'gardening'],
    listInDirectory: true, publicEmail: email, createdAt: ts(-90), updatedAt: ts(-1),
  })
  return rec.uid
}

const adminId = await user('admin@test.kiwichurch.local', 'Aroha Test', 'admin')
const memberId = await user('member@test.kiwichurch.local', 'Sam Member', 'member')
const others = []
for (const [i, n] of ['Mere Walker', 'Tom Brown', 'Ana Lee', 'Hemi Clark', 'Grace Patel'].entries()) {
  others.push(await user(`person${i}@test.kiwichurch.local`, n, 'member'))
}
const everyone = [adminId, memberId, ...others]

const groups = [
  ['kiwi-church-community', 'Kiwi Church', 'Everyone in Kiwi Church.', true],
  ['thin-place', 'Thin Place', '2nd & 4th Sunday, 9.30am sung worship, 10am Thin Place.', true],
  ['prestons', 'Prestons', 'Our Prestons community, 1st Sunday of the month.', false],
  ['making-time', 'Making Time', 'A reflective space to create. 4th Saturday, 9am–12pm.', true],
]
for (const [id, name, description, isPublic] of groups) {
  await db.doc(`gatherings/${id}`).set({ name, description, isPublic, location: '75 Hansons Lane', createdAt: ts(-120), updatedAt: ts(-2) })
  for (const uid of everyone) await db.doc(`gatherings/${id}/members/${uid}`).set({ joinedAt: ts(-60) })
}
await db.doc(`users/${adminId}`).update({ hostedGatherings: ['thin-place', 'prestons'] })

const posts = [
  [adminId, 'Aroha Test', 'Morning tea roster for December is up on the fridge. Thanks to everyone who brought baking last week!', -1, true],
  [others[0], 'Mere Walker', 'Anyone keen for a walk up Bowenvale on Saturday morning? Meeting at the car park, 8am.', -2, false],
  [others[2], 'Ana Lee', 'Thank you all for the meals this week. It meant more than I can say.', -4, false],
]
for (const [authorId, authorName, content, d, pinned] of posts) {
  await db.collection('messageBoards/kiwi-church-community/posts').add({
    authorId, authorName, content, pinned, createdAt: ts(d), updatedAt: ts(d),
    reactions: { '❤️': [memberId, others[1]], '🙏': [others[3]] },
  })
}

const events = [
  ['Thin Place', 3, '10:00', '75 Hansons Lane', 'thin-place', 'Thin Place'],
  ['Online Prayer', 1, '12:15', 'Zoom', '', ''],
  ['Christmas Party', 10, '16:00', '75 Hansons Lane', '', ''],
  ['Making Time', 17, '09:00', '75 Hansons Lane', 'making-time', 'Making Time'],
  ['Prestons dinner', 5, '18:00', 'Prestons', 'prestons', 'Prestons'],
]
for (const [title, d, time, location, gatheringId, gatheringName] of events) {
  const open = gatheringId !== 'prestons'
  await db.collection('events').add({
    title, date: iso(d), time, endTime: '', location, gatheringId, gatheringName,
    description: 'All welcome. Bring a friend.', isPublic: open, openToAllMembers: open,
    recurrence: 'none', recurrenceCount: 1, createdBy: adminId, rsvpYesCount: 3, createdAt: ts(-5), updatedAt: ts(-5),
  })
}

const kete = [
  ['sooki', 'Sooki', 'I met a stunning human last summer, her name is Sooki.', 'reflection', -30],
  ['the-magic-formula', 'The “magic” formula', 'I can tell you exactly where I was when it happened.', 'teaching', -60],
]
for (const [id, title, excerpt, category, d] of kete) {
  await db.doc(`kete/${id}`).set({
    title, excerpt, content: `<p>${excerpt}</p><p>Test content for the emulator.</p>`, authorId: adminId, authorName: 'Aroha Test',
    published: true, visibility: 'public', publishedAt: ts(d), category, tags: [], createdAt: ts(d), updatedAt: ts(d),
  })
}

const resources = [
  ['Online Prayer Zoom', 'Join us on Wednesdays and Thursdays.', 'links', 'external', 'https://zoom.us', 'video'],
  ['Shared Documents', 'Rosters, readings and notes.', 'links', 'link', 'https://example.com/docs', 'document'],
  ['The Celtic Way of Evangelism', 'George G. Hunter III', 'reading', 'book', '', 'book'],
  ['Daily Prayer Office', 'A simple daily rhythm of prayer.', 'prayer', 'download', 'https://example.com/office.pdf', 'clock'],
  ['Podcasts We Love', 'A few favourites from the community.', 'media', 'external', 'https://example.com/pods', 'headphones'],
]
for (const [i, [title, description, category, type, url, icon]] of resources.entries()) {
  await db.doc(`resources/r${i + 1}`).set({ title, description, category, type, url, icon, order: i + 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
}

await db.collection('notifications').add({ userId: adminId, type: 'comment', title: 'Mere commented on your post', message: '', link: '/home', read: false, createdAt: ts(0) })
console.log('Seeded emulator. Admin:', adminId)
process.exit(0)
