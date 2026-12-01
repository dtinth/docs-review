// HTTP API for the review widget.
//
//   POST /api/session                         Firebase ID token → session token (called by the sign-in popup)
//   GET  /api/projects/:p/me                  who am I (checks membership)
//   GET  /api/projects/:p/threads?page=…      threads on a page, with anchors and messages
//   POST /api/projects/:p/threads             start a thread
//   POST /api/projects/:p/threads/:id/messages            reply
//   PATCH /api/projects/:p/threads/:id                    { status: "open" | "resolved" }
//   DELETE /api/projects/:p/threads/:id/messages/:mid     delete your own message

import { type Context, Hono } from 'hono'
import type { Identity, IdTokenVerifier, Sessions } from './auth'
import { isAllowedOrigin, normalizeOrigin } from './origins'
import type { GristStore, NewThread } from './store'

export type AppOptions = {
  store: GristStore
  sessions: Sessions
  verifyIdToken: IdTokenVerifier
  /** Origins that host the sign-in popup (the widget's own site). */
  widgetOrigins: string[]
}

const LIMITS = { body: 5000, quote: 2000, context: 200, page: 500, url: 2000, short: 100 }

class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404,
    public code: string,
    message = code,
  ) {
    super(message)
  }
}

function str(value: unknown, name: string, max: number, options: { required?: boolean } = {}): string {
  const text = value ?? ''
  if (typeof text !== 'string') throw new HttpError(400, 'invalid', `${name} must be a string`)
  if (text.length > max) throw new HttpError(400, 'invalid', `${name} is too long`)
  if (options.required && !text.trim()) throw new HttpError(400, 'invalid', `${name} is required`)
  return text
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

export function createApp(options: AppOptions) {
  const { store, sessions, verifyIdToken } = options
  const widgetOrigins = new Set(options.widgetOrigins.map(normalizeOrigin))
  const app = new Hono<{ Variables: { identity: Identity } }>()

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json({ error: error.code, message: error.message }, error.status)
    console.error(error)
    return c.json({ error: 'internal', message: 'Internal error' }, 500)
  })

  app.get('/', c => c.text('docs-review API\n'))
  app.get('/health', c => c.text('ok\n'))

  // Sign-in exchange. Only the widget's sign-in popup may call this, and it
  // states which docs origin asked; that origin must belong to the project.
  app.use('/api/session', async (c, next) => {
    const origin = c.req.header('Origin')
    if (!origin || !widgetOrigins.has(normalizeOrigin(origin))) {
      return c.json({ error: 'origin', message: 'Sign-in must come from the docs-review popup' }, 403)
    }
    if (c.req.method === 'OPTIONS') return c.body(null, 204, corsHeaders(origin))
    for (const [k, v] of Object.entries(corsHeaders(origin))) c.header(k, v)
    return next()
  })

  app.post('/api/session', async c => {
    const input = await json(c)
    const project = str(input.project, 'project', LIMITS.short, { required: true })
    const origin = normalizeOrigin(str(input.origin, 'origin', LIMITS.url, { required: true }))
    let identity: Identity
    try {
      identity = await verifyIdToken(str(input.idToken, 'idToken', 10_000, { required: true }))
    } catch {
      throw new HttpError(401, 'bad-token', 'Could not verify the sign-in')
    }
    const origins = await store.origins(project)
    if (!origins) throw new HttpError(404, 'no-project', `Unknown project ${project}`)
    if (!isAllowedOrigin(origins, origin)) throw new HttpError(403, 'origin', `${origin} is not allowed for ${project}`)
    if (!(await store.isMember(project, identity.email))) {
      return c.json(
        { error: 'not-member', message: `${identity.email} is not on the reviewer list`, email: identity.email },
        403,
      )
    }
    const session = await sessions.issue(identity)
    return c.json({ ...session, email: identity.email, name: identity.name })
  })

  // Project routes: CORS from the project's origins, session + membership required.
  async function authenticate(project: string, authorization: string | undefined): Promise<Identity> {
    const token = authorization?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new HttpError(401, 'signed-out', 'Sign in first')
    const identity = await sessions.verify(token).catch(() => {
      throw new HttpError(401, 'signed-out', 'Session expired; sign in again')
    })
    if (!(await store.isMember(project, identity.email))) {
      throw new HttpError(403, 'not-member', `${identity.email} is not on the reviewer list`)
    }
    return identity
  }

  app.use('/api/projects/:project/*', async (c, next) => {
    const project = c.req.param('project')
    const origins = await store.origins(project)
    const origin = c.req.header('Origin')
    const allowed = origin && origins && isAllowedOrigin(origins, origin) ? origin : null
    if (origin && !allowed) return c.json({ error: 'origin', message: 'Origin not allowed' }, 403)
    const cors = allowed ? corsHeaders(allowed) : {}
    if (c.req.method === 'OPTIONS') return c.body(null, 204, cors)
    for (const [k, v] of Object.entries(cors)) c.header(k, v)
    if (!origins) throw new HttpError(404, 'no-project', `Unknown project ${project}`)
    c.set('identity', await authenticate(project, c.req.header('Authorization')))
    return next()
  })

  app.get('/api/projects/:project/me', c => c.json(c.get('identity')))

  app.get('/api/projects/:project/threads', async c => {
    const page = str(c.req.query('page'), 'page', LIMITS.page, { required: true })
    return c.json({ threads: await store.threads(c.req.param('project'), page) })
  })

  app.post('/api/projects/:project/threads', async c => {
    const input = await json(c)
    const anchor = (input.anchor ?? {}) as Record<string, unknown>
    const suggestion = input.suggestion == null ? null : str(input.suggestion, 'suggestion', LIMITS.body)
    const thread: NewThread = {
      page: str(input.page, 'page', LIMITS.page, { required: true }),
      context: str(input.context, 'context', LIMITS.short),
      commit: str(input.commit, 'commit', LIMITS.short),
      url: str(input.url, 'url', LIMITS.url),
      anchor: {
        quote: str(anchor.quote, 'anchor.quote', LIMITS.quote, { required: true }),
        prefix: str(anchor.prefix, 'anchor.prefix', LIMITS.context),
        suffix: str(anchor.suffix, 'anchor.suffix', LIMITS.context),
      },
      suggestion,
      body: str(input.body, 'body', LIMITS.body, { required: suggestion === null }),
    }
    const id = await store.createThread(c.req.param('project'), c.get('identity'), thread)
    return c.json({ thread: await store.thread(c.req.param('project'), id) }, 201)
  })

  async function threadOr404(project: string, id: string) {
    const thread = await store.thread(project, Number(id))
    if (!thread) throw new HttpError(404, 'no-thread', 'Thread not found')
    return thread
  }

  app.post('/api/projects/:project/threads/:id/messages', async c => {
    const thread = await threadOr404(c.req.param('project'), c.req.param('id'))
    const input = await json(c)
    await store.addMessage(thread.id, c.get('identity'), str(input.body, 'body', LIMITS.body, { required: true }))
    return c.json({ thread: await store.thread(c.req.param('project'), thread.id) }, 201)
  })

  app.patch('/api/projects/:project/threads/:id', async c => {
    const thread = await threadOr404(c.req.param('project'), c.req.param('id'))
    const input = await json(c)
    if (input.status !== 'open' && input.status !== 'resolved') {
      throw new HttpError(400, 'invalid', 'status must be open or resolved')
    }
    await store.setStatus(thread.id, input.status)
    return c.json({ thread: await store.thread(c.req.param('project'), thread.id) })
  })

  app.delete('/api/projects/:project/threads/:id/messages/:messageId', async c => {
    const thread = await threadOr404(c.req.param('project'), c.req.param('id'))
    const message = thread.messages.find(m => m.id === Number(c.req.param('messageId')))
    if (!message) throw new HttpError(404, 'no-message', 'Message not found')
    if (message.author !== c.get('identity').email)
      throw new HttpError(403, 'not-yours', 'You can only delete your own messages')
    await store.deleteMessage(thread, message.id)
    return c.json({ thread: await store.thread(c.req.param('project'), thread.id) })
  })

  return app
}

async function json(c: Context): Promise<Record<string, unknown>> {
  try {
    const value = await c.req.json()
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    // Not JSON: same answer as JSON that isn't an object.
  }
  throw new HttpError(400, 'invalid', 'Expected a JSON object')
}
