// Runs against a real Grist. Locally:
//   docker run -d -p 8484:8484 -e GRIST_IN_SERVICE=true gristlabs/grist
// GRIST_TEST_URL overrides the default http://localhost:8484.

import { beforeAll, beforeEach, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { firebaseVerifier, Sessions } from '../src/auth'
import { setupGrist } from '../src/setup-grist'
import { GristStore, type Thread } from '../src/store'

const GRIST = process.env.GRIST_TEST_URL ?? 'http://localhost:8484'
const FIREBASE_PROJECT = 'demo-docs-review'
const DOCS = 'https://docs.example.com'
const WIDGET = 'https://widget.example.com'

let docUrl: string
let clock: number

async function grist(path: string, init?: RequestInit) {
  const res = await fetch(`${docUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
  return res.json()
}

beforeAll(async () => {
  const res = await fetch(`${GRIST}/api/docs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentName: 'docs-review-test' }),
  })
  docUrl = `${GRIST}/api/docs/${await res.json()}`
  expect(await setupGrist(docUrl)).toEqual(['Projects', 'Members', 'Threads', 'Anchors', 'Messages'])
  expect(await setupGrist(docUrl)).toEqual([])
  await grist('/tables/Projects/records', {
    method: 'POST',
    body: JSON.stringify({
      records: [{ fields: { Project: 'grist-kit', Origins: `${DOCS}\nhttp://localhost:3000/` } }],
    }),
  })
  await grist('/tables/Members/records', {
    method: 'POST',
    body: JSON.stringify({
      records: [
        { fields: { Project: 'grist-kit', Email: 'Alice@Example.com' } },
        { fields: { Project: '*', Email: 'owner@example.com' } },
        { fields: { Project: 'other', Email: 'mallory@example.com' } },
      ],
    }),
  })
})

beforeEach(() => {
  clock = Date.now()
})

function setup() {
  const app = createApp({
    store: new GristStore({ docUrl, now: () => clock }),
    sessions: new Sessions('x'.repeat(32)),
    verifyIdToken: firebaseVerifier(FIREBASE_PROJECT, { emulator: true }),
    widgetOrigins: [WIDGET],
  })
  return (path: string, init: RequestInit & { json?: unknown } = {}) => {
    const headers = new Headers(init.headers)
    if (init.json !== undefined) headers.set('Content-Type', 'application/json')
    return app.request(path, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    })
  }
}

/** An unsigned token shaped like the Firebase Auth emulator's. */
function idToken(email: string, overrides: Record<string, unknown> = {}) {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    iss: `https://securetoken.google.com/${FIREBASE_PROJECT}`,
    aud: FIREBASE_PROJECT,
    iat: now,
    exp: now + 3600,
    email,
    email_verified: true,
    name: email.split('@')[0],
    ...overrides,
  })}.`
}

async function signIn(request: ReturnType<typeof setup>, email: string, project = 'grist-kit') {
  const res = await request('/api/session', {
    method: 'POST',
    headers: { Origin: WIDGET },
    json: { idToken: idToken(email), project, origin: DOCS },
  })
  expect(res.status).toBe(200)
  const body = (await res.json()) as { token: string }
  return { Authorization: `Bearer ${body.token}`, Origin: DOCS }
}

test('session exchange checks popup origin, docs origin, token and allowlist', async () => {
  const request = setup()
  const post = (headers: Record<string, string>, json: unknown) =>
    request('/api/session', { method: 'POST', headers, json })

  expect(
    (await post({ Origin: DOCS }, { idToken: idToken('alice@example.com'), project: 'grist-kit', origin: DOCS }))
      .status,
  ).toBe(403)
  expect(
    (
      await post(
        { Origin: WIDGET },
        { idToken: idToken('alice@example.com'), project: 'grist-kit', origin: 'https://evil.example' },
      )
    ).status,
  ).toBe(403)
  expect(
    (
      await post(
        { Origin: WIDGET },
        { idToken: idToken('alice@example.com', { aud: 'other' }), project: 'grist-kit', origin: DOCS },
      )
    ).status,
  ).toBe(401)
  expect(
    (
      await post(
        { Origin: WIDGET },
        { idToken: idToken('alice@example.com', { email_verified: false }), project: 'grist-kit', origin: DOCS },
      )
    ).status,
  ).toBe(401)
  expect(
    (await post({ Origin: WIDGET }, { idToken: idToken('alice@example.com'), project: 'nope', origin: DOCS })).status,
  ).toBe(404)

  const notMember = await post(
    { Origin: WIDGET },
    { idToken: idToken('mallory@example.com'), project: 'grist-kit', origin: DOCS },
  )
  expect(notMember.status).toBe(403)
  expect(await notMember.json()).toMatchObject({ error: 'not-member', email: 'mallory@example.com' })

  const ok = await post(
    { Origin: WIDGET },
    { idToken: idToken('ALICE@example.com'), project: 'grist-kit', origin: `${DOCS}/` },
  )
  expect(ok.status).toBe(200)
  expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(WIDGET)
  const session = (await ok.json()) as { email: string; expiresAt: number }
  expect(session.email).toBe('alice@example.com')
  expect(session.expiresAt - Date.now()).toBeGreaterThan(13.9 * 24 * 3600 * 1000)
})

test('project routes need an allowed origin, a session and membership', async () => {
  const request = setup()
  const alice = await signIn(request, 'alice@example.com')

  const preflight = await request('/api/projects/grist-kit/threads', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:3000' },
  })
  expect(preflight.status).toBe(204)
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:3000')

  expect(
    (await request('/api/projects/grist-kit/me', { headers: { ...alice, Origin: 'https://evil.example' } })).status,
  ).toBe(403)
  expect((await request('/api/projects/grist-kit/me', { headers: { Origin: DOCS } })).status).toBe(401)
  expect(
    (await request('/api/projects/grist-kit/me', { headers: { Origin: DOCS, Authorization: 'Bearer junk' } })).status,
  ).toBe(401)
  const me = await request('/api/projects/grist-kit/me', { headers: alice })
  expect(me.status).toBe(200)
  expect(me.headers.get('Access-Control-Allow-Origin')).toBe(DOCS)
  expect(await me.json()).toEqual({ email: 'alice@example.com', name: 'alice' })

  // A "*" member may review any project; a session for one project is not
  // a membership in another.
  const owner = await signIn(request, 'owner@example.com')
  expect((await request('/api/projects/grist-kit/me', { headers: owner })).status).toBe(200)
})

test('threads: create, reply, resolve, delete', async () => {
  const request = setup()
  const alice = await signIn(request, 'alice@example.com')
  const owner = await signIn(request, 'owner@example.com')
  const page = `getting-started-${Math.random()}`

  const created = await request('/api/projects/grist-kit/threads', {
    method: 'POST',
    headers: alice,
    json: {
      page,
      context: 'pr-8',
      commit: 'abc123',
      url: `${DOCS}/getting-started.html`,
      anchor: { quote: 'Node 18 or later', prefix: 'You will need ', suffix: '. Then import' },
      suggestion: 'Node 22 or later',
      body: 'Node 18 is EOL',
    },
  })
  expect(created.status).toBe(201)
  const { thread } = await body(created)
  expect(thread).toMatchObject({
    page,
    context: 'pr-8',
    status: 'open',
    suggestion: 'Node 22 or later',
    createdBy: 'alice@example.com',
    anchors: [{ context: 'pr-8', quote: 'Node 18 or later', prefix: 'You will need ', suffix: '. Then import' }],
    messages: [{ author: 'alice@example.com', authorName: 'alice', body: 'Node 18 is EOL' }],
  })

  const reply = await request(`/api/projects/grist-kit/threads/${thread.id}/messages`, {
    method: 'POST',
    headers: owner,
    json: { body: 'Agreed' },
  })
  const replied = (await body(reply)).thread
  expect(replied.messages.map(m => m.body)).toEqual(['Node 18 is EOL', 'Agreed'])

  const resolved = await request(`/api/projects/grist-kit/threads/${thread.id}`, {
    method: 'PATCH',
    headers: owner,
    json: { status: 'resolved' },
  })
  expect((await body(resolved)).thread.status).toBe('resolved')

  const list = await request(`/api/projects/grist-kit/threads?page=${encodeURIComponent(page)}`, { headers: alice })
  expect((await body(list)).threads).toHaveLength(1)

  // Only your own messages; deleting the last message deletes the thread.
  const ownerMessage = replied.messages[1]!.id
  const aliceMessage = thread.messages[0]!.id
  expect(
    (
      await request(`/api/projects/grist-kit/threads/${thread.id}/messages/${ownerMessage}`, {
        method: 'DELETE',
        headers: alice,
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await request(`/api/projects/grist-kit/threads/${thread.id}/messages/${ownerMessage}`, {
        method: 'DELETE',
        headers: owner,
      })
    ).status,
  ).toBe(200)
  expect(
    (
      await request(`/api/projects/grist-kit/threads/${thread.id}/messages/${aliceMessage}`, {
        method: 'DELETE',
        headers: alice,
      })
    ).status,
  ).toBe(200)
  const after = await request(`/api/projects/grist-kit/threads?page=${encodeURIComponent(page)}`, { headers: alice })
  expect((await body(after)).threads).toEqual([])
  const anchors = (await grist('/tables/Anchors/records')) as { records: { fields: { Quote: string } }[] }
  expect(anchors.records.some(r => r.fields.Quote === 'Node 18 or later')).toBe(false)
})

test('validates input', async () => {
  const request = setup()
  const alice = await signIn(request, 'alice@example.com')
  const post = (json: unknown) => request('/api/projects/grist-kit/threads', { method: 'POST', headers: alice, json })
  expect((await post({ page: 'p', anchor: { quote: '' }, body: 'hi' })).status).toBe(400)
  expect((await post({ page: 'p', anchor: { quote: 'q' }, body: '' })).status).toBe(400)
  expect((await post({ page: 'p', anchor: { quote: 'q' }, body: 'x'.repeat(5001) })).status).toBe(400)
  // A suggestion may come without a comment.
  expect((await post({ page: 'p', anchor: { quote: 'q' }, suggestion: 'r', body: '' })).status).toBe(201)
  expect(
    (
      await request('/api/projects/grist-kit/threads/99999/messages', {
        method: 'POST',
        headers: alice,
        json: { body: 'x' },
      })
    ).status,
  ).toBe(404)
})

function body(response: Response) {
  return response.json() as Promise<{ thread: Thread; threads: Thread[] }>
}
