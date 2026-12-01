// Talks to the docs-review API, and runs the sign-in popup handshake.

import type { TextQuote } from './anchor'

export type Session = { token: string; expiresAt: number; email: string; name: string }

export type Anchor = TextQuote & { context: string; commit: string; createdAt: number }
export type Message = { id: number; author: string; authorName: string; body: string; createdAt: number }
export type Thread = {
  id: number
  page: string
  context: string
  commit: string
  url: string
  status: 'open' | 'resolved'
  suggestion: string | null
  createdBy: string
  createdAt: number
  anchors: Anchor[]
  messages: Message[]
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

const storageKey = (api: string) => `docs-review:session:${api}`

export function loadSession(api: string): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(storageKey(api)) ?? 'null') as Session | null
    return session && session.expiresAt > Date.now() + 60_000 ? session : null
  } catch {
    return null
  }
}

export function saveSession(api: string, session: Session | null) {
  try {
    if (session) localStorage.setItem(storageKey(api), JSON.stringify(session))
    else localStorage.removeItem(storageKey(api))
  } catch {
    // Storage can be blocked; the reader then signs in once per page load.
  }
}

export class Api {
  constructor(
    private base: string,
    private project: string,
    private token: string,
  ) {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}/api/projects/${encodeURIComponent(this.project)}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) {
      throw new ApiError(res.status, String(data.error ?? 'error'), String(data.message ?? res.statusText))
    }
    return data as T
  }

  me() {
    return this.request<{ email: string; name: string }>('GET', '/me')
  }

  async threads(page: string) {
    return (await this.request<{ threads: Thread[] }>('GET', `/threads?page=${encodeURIComponent(page)}`)).threads
  }

  async createThread(input: {
    page: string
    context: string
    commit: string
    url: string
    anchor: TextQuote
    suggestion: string | null
    body: string
  }) {
    return (await this.request<{ thread: Thread }>('POST', '/threads', input)).thread
  }

  async reply(thread: number, body: string) {
    return (await this.request<{ thread: Thread }>('POST', `/threads/${thread}/messages`, { body })).thread
  }

  async setStatus(thread: number, status: 'open' | 'resolved') {
    return (await this.request<{ thread: Thread }>('PATCH', `/threads/${thread}`, { status })).thread
  }

  async deleteMessage(thread: number, message: number) {
    return (await this.request<{ thread: Thread | null }>('DELETE', `/threads/${thread}/messages/${message}`)).thread
  }
}

/**
 * Opens the sign-in popup on the widget's own site. The popup announces
 * itself, we answer so it learns (from the browser) which origin asked, and it
 * sends back a session token issued for this origin.
 */
export function signInWithPopup(signinUrl: string, api: string, project: string): Promise<Session> {
  const url = new URL(signinUrl)
  url.searchParams.set('api', api)
  url.searchParams.set('project', project)
  const popup = window.open(url.href, 'docs-review-signin', 'popup,width=480,height=640')
  if (!popup) return Promise.reject(new Error('The sign-in popup was blocked'))
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== popup || event.origin !== url.origin) return
      const data = event.data as { type?: string; session?: Session }
      if (data?.type === 'docs-review:ready') popup.postMessage({ type: 'docs-review:hello' }, url.origin)
      const session = data?.type === 'docs-review:session' ? data.session : undefined
      if (session) {
        popup.postMessage({ type: 'docs-review:received' }, url.origin)
        finish(() => resolve(session))
      }
    }
    const timer = setInterval(() => {
      if (popup.closed) finish(() => reject(new Error('Sign-in was cancelled')))
    }, 500)
    const finish = (then: () => void) => {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
      then()
    }
    window.addEventListener('message', onMessage)
  })
}
