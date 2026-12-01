// Reads and writes review data in Grist. The service keeps no state of its
// own; project and member lists are cached briefly to save round trips.

import { gristDoc, type Read } from 'grist-kit'
import type { Schema } from './schema'

export type AnchorInput = { quote: string; prefix: string; suffix: string }

export type Anchor = AnchorInput & { context: string; commit: string; createdAt: number }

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

export type NewThread = {
  page: string
  context: string
  commit: string
  url: string
  anchor: AnchorInput
  suggestion: string | null
  body: string
}

const CACHE_MS = 10_000

export class GristStore {
  private doc
  private projectCache?: { at: number; value: Promise<Map<string, string[]>> }
  private memberCache?: { at: number; value: Promise<{ project: string; email: string }[]> }

  private now: () => number

  constructor(options: { docUrl: string; apiKey?: string; now?: () => number }) {
    this.doc = gristDoc<Schema>({ baseDocUrl: options.docUrl, apiKey: options.apiKey })
    this.now = options.now ?? Date.now
  }

  private seconds(): number {
    return this.now() / 1000
  }

  /** Allowed origins for a project, or null if the project does not exist. */
  async origins(project: string): Promise<string[] | null> {
    if (!this.projectCache || this.now() - this.projectCache.at > CACHE_MS) {
      const value = this.doc.table('Projects').list().then(projectOrigins)
      value.catch(() => (this.projectCache = undefined))
      this.projectCache = { at: this.now(), value }
    }
    return (await this.projectCache.value).get(project) ?? null
  }

  async isMember(project: string, email: string): Promise<boolean> {
    if (!this.memberCache || this.now() - this.memberCache.at > CACHE_MS) {
      const value = this.doc
        .table('Members')
        .list()
        .then(rows =>
          rows.map(r => ({ project: (r.Project ?? '').trim(), email: (r.Email ?? '').trim().toLowerCase() })),
        )
      value.catch(() => (this.memberCache = undefined))
      this.memberCache = { at: this.now(), value }
    }
    const members = await this.memberCache.value
    const needle = email.toLowerCase()
    return members.some(m => m.email === needle && (m.project === project || m.project === '*'))
  }

  async threads(project: string, page: string): Promise<Thread[]> {
    const rows = await this.doc.table('Threads').list({ filter: { Project: [project], Page: [page] } })
    return this.hydrate(rows)
  }

  async thread(project: string, id: number): Promise<Thread | null> {
    const rows = await this.doc.table('Threads').list({ filter: { Project: [project] } })
    const row = rows.find(r => r.id === id)
    return row ? ((await this.hydrate([row]))[0] ?? null) : null
  }

  private async hydrate(rows: Read<Schema['Threads']>[]): Promise<Thread[]> {
    if (rows.length === 0) return []
    const ids = rows.map(r => r.id)
    const [anchors, messages] = await Promise.all([
      this.doc.table('Anchors').list({ filter: { Thread: ids } }),
      this.doc.table('Messages').list({ filter: { Thread: ids } }),
    ])
    return rows
      .map(r => ({
        id: r.id,
        page: r.Page ?? '',
        context: r.Context ?? '',
        commit: r.Commit ?? '',
        url: r.Url ?? '',
        status: r.Status === 'resolved' ? ('resolved' as const) : ('open' as const),
        suggestion: r.Suggestion || null,
        createdBy: r.CreatedBy ?? '',
        createdAt: r.CreatedAt ?? 0,
        anchors: anchors
          .filter(a => a.Thread === r.id)
          .sort((a, b) => a.id - b.id)
          .map(a => ({
            context: a.Context ?? '',
            commit: a.Commit ?? '',
            quote: a.Quote ?? '',
            prefix: a.Prefix ?? '',
            suffix: a.Suffix ?? '',
            createdAt: a.CreatedAt ?? 0,
          })),
        messages: messages
          .filter(m => m.Thread === r.id)
          .sort((a, b) => a.id - b.id)
          .map(m => ({
            id: m.id,
            author: m.Author ?? '',
            authorName: m.AuthorName ?? m.Author ?? '',
            body: m.Body ?? '',
            createdAt: m.CreatedAt ?? 0,
          })),
      }))
      .sort((a, b) => a.createdAt - b.createdAt || a.id - b.id)
  }

  async createThread(project: string, author: { email: string; name: string }, input: NewThread): Promise<number> {
    const now = this.seconds()
    const id = onlyId(
      await this.doc.table('Threads').insert([
        {
          Project: project,
          Page: input.page,
          Context: input.context,
          Commit: input.commit,
          Url: input.url,
          Status: 'open',
          Suggestion: input.suggestion,
          CreatedBy: author.email,
          CreatedAt: now,
        },
      ]),
    )
    await Promise.all([
      this.doc.table('Anchors').insert([
        {
          Thread: id,
          Context: input.context,
          Commit: input.commit,
          Quote: input.anchor.quote,
          Prefix: input.anchor.prefix,
          Suffix: input.anchor.suffix,
          CreatedBy: author.email,
          CreatedAt: now,
        },
      ]),
      this.addMessage(id, author, input.body),
    ])
    return id
  }

  async addMessage(thread: number, author: { email: string; name: string }, body: string): Promise<number> {
    const ids = await this.doc
      .table('Messages')
      .insert([
        { Thread: thread, Author: author.email, AuthorName: author.name, Body: body, CreatedAt: this.seconds() },
      ])
    return onlyId(ids)
  }

  async setStatus(thread: number, status: 'open' | 'resolved'): Promise<void> {
    await this.doc.table('Threads').update([{ id: thread, Status: status }])
  }

  /** Deletes a message; deleting a thread's last message deletes the thread. */
  async deleteMessage(thread: Thread, messageId: number): Promise<void> {
    await this.doc.table('Messages').delete([messageId])
    if (thread.messages.every(m => m.id === messageId)) {
      const anchors = await this.doc.table('Anchors').list({ filter: { Thread: [thread.id] } })
      if (anchors.length) await this.doc.table('Anchors').delete(anchors.map(a => a.id))
      await this.doc.table('Threads').delete([thread.id])
    }
  }
}

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '')
}

/** Project id → allowed origins (one per line or space-separated in the Origins cell). */
function projectOrigins(rows: { Project?: string | null; Origins?: string | null }[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const row of rows) {
    if (!row.Project) continue
    map.set(row.Project.trim(), (row.Origins ?? '').split(/\s+/).map(normalizeOrigin).filter(Boolean))
  }
  return map
}

function onlyId(ids: number[]): number {
  const [id] = ids
  if (id === undefined) throw new Error('Grist did not return the new row id')
  return id
}
