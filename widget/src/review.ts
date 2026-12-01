// Entry point of review.js: the review toolbar and panel.

import htm from 'htm'
import { h, render } from 'preact'
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks'
import { describe, locate, TextIndex, type TextQuote } from './anchor'
import { Api, ApiError, loadSession, saveSession, signInWithPopup, type Session, type Thread } from './api'
import { readConfig, type Config } from './config'
import { caretAt, clearAll, HIGHLIGHTS, installPageStyles, paint } from './highlights'
import { CSS_TEXT, PANEL_WIDTH } from './styles'

const html = htm.bind(h)

type Draft = { mode: 'comment' | 'suggest'; anchor: TextQuote; range: Range; body: string; suggestion: string }
type Located = { thread: Thread; range: Range | null }

const OPEN_KEY = 'docs-review:open'

function storedOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

/** Tries this build's anchors first, newest first, then the rest. */
function locateThread(index: TextIndex, thread: Thread, context: string): Range | null {
  const anchors = [...thread.anchors].reverse()
  const ordered = [...anchors.filter((a) => a.context === context), ...anchors.filter((a) => a.context !== context)]
  for (const anchor of ordered) {
    const range = locate(index, anchor)
    if (range) return range
  }
  return null
}

function timeAgo(seconds: number): string {
  const diff = Date.now() / 1000 - seconds
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`
  return new Date(seconds * 1000).toLocaleDateString()
}

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g)
  return html`<div class="text">${parts.map((part, i) =>
    i % 2 ? html`<a href=${part} target="_blank" rel="noopener noreferrer">${part}</a>` : part,
  )}</div>`
}

function App({ config, host }: { config: Config; host: HTMLElement }) {
  const [open, setOpen] = useState(storedOpen)
  const [session, setSession] = useState<Session | null>(() => loadSession(config.api))
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [selection, setSelection] = useState<{ range: Range; rect: DOMRect } | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [replies, setReplies] = useState<Record<number, string>>({})
  const shadow = host.shadowRoot!
  const api = useMemo(() => (session ? new Api(config.api, config.project, session.token) : null), [session])

  const handleError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      saveSession(config.api, null)
      setSession(null)
      setError(null)
    } else {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  // Let the site make room for the panel.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.docsReview = open ? 'open' : 'closed'
    root.style.setProperty('--docs-review-width', open ? `${PANEL_WIDTH}px` : '0px')
    try {
      localStorage.setItem(OPEN_KEY, open ? '1' : '0')
    } catch {}
  }, [open])

  const refresh = useCallback(async () => {
    if (!api) return
    try {
      setThreads(await api.threads(config.page))
      setLoaded(true)
      setError(null)
    } catch (e) {
      handleError(e)
    }
  }, [api])

  useEffect(() => {
    if (open && api) refresh()
  }, [open, api])

  useEffect(() => {
    if (!open || !api) return
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [open, api, refresh])

  const located: Located[] = useMemo(() => {
    if (!threads.length) return []
    const index = new TextIndex(config.root, host)
    return threads.map((thread) => ({ thread, range: locateThread(index, thread, config.context) }))
  }, [threads])

  const visible = located.filter((l) => showResolved || l.thread.status === 'open' || l.thread.id === activeId)
  const anchored = visible
    .filter((l) => l.range)
    .sort((a, b) => a.range!.compareBoundaryPoints(Range.START_TO_START, b.range!))
  const orphaned = visible.filter((l) => !l.range)
  const openCount = located.filter((l) => l.thread.status === 'open').length
  const resolvedCount = located.length - located.filter((l) => l.thread.status === 'open').length

  useEffect(() => {
    if (!open) return clearAll()
    const active = anchored.find((l) => l.thread.id === activeId)
    const rest = anchored.filter((l) => l !== active)
    paint(HIGHLIGHTS.comment, rest.filter((l) => !l.thread.suggestion).map((l) => l.range!))
    paint(HIGHLIGHTS.suggestion, rest.filter((l) => l.thread.suggestion).map((l) => l.range!))
    paint(HIGHLIGHTS.active, active && !active.thread.suggestion ? [active.range!] : [])
    paint(HIGHLIGHTS.activeSuggestion, active?.thread.suggestion ? [active.range!] : [])
    paint(HIGHLIGHTS.draft, draft ? [draft.range] : [])
  }, [open, located, activeId, draft, showResolved])
  useEffect(() => () => clearAll(), [])

  // Show the Comment / Suggest popover for selections in the content area.
  useEffect(() => {
    if (!open || !api) return setSelection(null)
    let timer: ReturnType<typeof setTimeout>
    const onChange = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const sel = document.getSelection()
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return setSelection(null)
        const range = sel.getRangeAt(0)
        const container = range.commonAncestorContainer
        if (!config.root.contains(container) || host.contains(container) || !range.toString().trim()) {
          return setSelection(null)
        }
        setSelection({ range: range.cloneRange(), rect: range.getBoundingClientRect() })
      }, 150)
    }
    document.addEventListener('selectionchange', onChange)
    const onScroll = () => setSelection((s) => (s ? { range: s.range, rect: s.range.getBoundingClientRect() } : s))
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', onChange)
      window.removeEventListener('scroll', onScroll)
    }
  }, [open, api])

  // Clicking highlighted text opens its thread.
  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!document.getSelection()?.isCollapsed) return
      const pos = caretAt(event.clientX, event.clientY)
      if (!pos) return
      const hit = anchored.find((l) => l.range!.isPointInRange(pos.node, pos.offset))
      if (!hit) return
      setActiveId(hit.thread.id)
      requestAnimationFrame(() => shadow.querySelector(`[data-thread="${hit.thread.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
    }
    config.root.addEventListener('click', onClick as EventListener)
    return () => config.root.removeEventListener('click', onClick as EventListener)
  }, [open, anchored])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSelection(null)
      setDraft(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function signIn() {
    setError(null)
    try {
      const s = await signInWithPopup(config.signinUrl, config.api, config.project)
      saveSession(config.api, s)
      setSession(s)
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Sign-in was cancelled')) handleError(e)
    }
  }

  function signOut() {
    saveSession(config.api, null)
    setSession(null)
    setThreads([])
    setLoaded(false)
  }

  function startDraft(mode: Draft['mode']) {
    if (!selection) return
    const anchor = describe(new TextIndex(config.root, host), selection.range)
    if (!anchor) return
    setDraft({ mode, anchor, range: selection.range, body: '', suggestion: mode === 'suggest' ? anchor.quote : '' })
    setActiveId(null)
    setSelection(null)
    document.getSelection()?.removeAllRanges()
    requestAnimationFrame(() => shadow.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus())
  }

  async function run(action: () => Promise<Thread | null>) {
    if (!api) return
    setBusy(true)
    try {
      const thread = await action()
      setThreads((list) => {
        if (!thread) return list
        const i = list.findIndex((t) => t.id === thread.id)
        return i === -1 ? [...list, thread] : list.map((t) => (t.id === thread.id ? thread : t))
      })
      setError(null)
      return thread
    } catch (e) {
      handleError(e)
    } finally {
      setBusy(false)
    }
  }

  async function submitDraft() {
    if (!api || !draft) return
    const suggestion = draft.mode === 'suggest' ? draft.suggestion : null
    const thread = await run(() =>
      api.createThread({
        page: config.page,
        context: config.context,
        commit: config.commit,
        url: location.href,
        anchor: draft.anchor,
        suggestion,
        body: draft.body.trim(),
      }),
    )
    if (thread) {
      setDraft(null)
      setActiveId(thread.id)
    }
  }

  async function deleteMessage(thread: Thread, messageId: number) {
    if (!api) return
    setBusy(true)
    try {
      const updated = await api.deleteMessage(thread.id, messageId)
      setThreads((list) => (updated ? list.map((t) => (t.id === thread.id ? updated : t)) : list.filter((t) => t.id !== thread.id)))
    } catch (e) {
      handleError(e)
    } finally {
      setBusy(false)
    }
  }

  function focusThread(l: Located) {
    setActiveId(l.thread.id)
    l.range?.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  if (!open) {
    return html`<div class=${`root ${config.colorScheme ?? ''}`}>
      <button class="launcher" onClick=${() => setOpen(true)} title="Open the review panel">
        💬 Review${loaded && openCount ? html`<span class="badge">${openCount}</span>` : ''}
      </button>
    </div>`
  }

  const draftValid = draft && (draft.mode === 'suggest' ? draft.suggestion !== draft.anchor.quote || draft.body.trim() : draft.body.trim())

  return html`<div class=${`root ${config.colorScheme ?? ''}`}>
    <aside class="panel" aria-label="Review">
      <div class="header">
        <span class="title">💬 Review</span>
        <span class="project">${config.project}</span>
        <button class="close" onClick=${() => setOpen(false)} title="Close" aria-label="Close review panel">×</button>
      </div>
      <div class="body">
        ${error && html`<p class="error">${error}</p>`}
        ${!session
          ? html`<p class="hint">Sign in to see comments and leave your own.</p>
              <button class="btn primary" onClick=${signIn}>Sign in with Google</button>`
          : html`
              ${draft
                ? html`<div class="composer">
                    ${draft.mode === 'suggest'
                      ? html`<p class="quote">${draft.anchor.quote}</p>
                          <label>Replace with</label>
                          <textarea rows="3" value=${draft.suggestion} onInput=${(e: Event) => setDraft({ ...draft, suggestion: (e.target as HTMLTextAreaElement).value })}></textarea>
                          <label>Comment (optional)</label>`
                      : html`<p class="quote">${draft.anchor.quote}</p>`}
                    <textarea rows="3" placeholder=${draft.mode === 'suggest' ? 'Why?' : 'Add a comment…'} value=${draft.body}
                      onInput=${(e: Event) => setDraft({ ...draft, body: (e.target as HTMLTextAreaElement).value })}
                      onKeyDown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && draftValid && submitDraft()}></textarea>
                    <div class="actions">
                      <button class="btn primary" disabled=${busy || !draftValid} onClick=${submitDraft}>${draft.mode === 'suggest' ? 'Suggest' : 'Comment'}</button>
                      <button class="btn" onClick=${() => setDraft(null)}>Cancel</button>
                    </div>
                  </div>`
                : html`<p class="hint">Select text on the page to comment or suggest an edit.</p>`}
              ${loaded && !located.length && !draft ? html`<p class="empty">No comments on this page yet.</p>` : ''}
              ${anchored.map((l) => renderCard(l))}
              ${orphaned.length
                ? html`<div class="section">Text changed (${orphaned.length})</div>
                    ${orphaned.map((l) => renderCard(l))}`
                : ''}
              ${resolvedCount
                ? html`<button class="link" onClick=${() => setShowResolved(!showResolved)}>
                    ${showResolved ? 'Hide' : 'Show'} ${resolvedCount} resolved
                  </button>`
                : ''}
            `}
      </div>
      ${session &&
      html`<div class="footer">
        <span>Signed in as ${session.email}</span>·<button class="link" onClick=${signOut}>Sign out</button>
      </div>`}
    </aside>
    ${selection &&
    !draft &&
    html`<div class="popover" style=${popoverPosition(selection.rect)}>
      <button onMouseDown=${(e: Event) => e.preventDefault()} onClick=${() => startDraft('comment')}>💬 Comment</button>
      <button onMouseDown=${(e: Event) => e.preventDefault()} onClick=${() => startDraft('suggest')}>✏️ Suggest edit</button>
    </div>`}
  </div>`

  function renderCard(l: Located) {
    const t = l.thread
    const active = t.id === activeId
    const quote = (t.anchors.find((a) => a.context === config.context) ?? t.anchors[t.anchors.length - 1])?.quote ?? ''
    const reply = replies[t.id] ?? ''
    const setReply = (value: string) => setReplies((r) => ({ ...r, [t.id]: value }))
    const send = async () => {
      if (!reply.trim()) return
      if (await run(() => api!.reply(t.id, reply.trim()))) setReply('')
    }
    return html`<div key=${t.id} class=${`card${active ? ' active' : ''}${t.status === 'resolved' ? ' resolved' : ''}${l.range ? '' : ' orphan'}`}
      data-thread=${t.id} onClick=${() => !active && focusThread(l)}>
      ${t.suggestion !== null
        ? html`<div class="diff"><del>${quote}</del> <ins>${t.suggestion}</ins></div>`
        : html`<p class="quote">${quote}</p>`}
      ${t.messages.map(
        (m, i) => html`<div class="message" key=${m.id}>
          <div class="meta">
            <b>${m.authorName || m.author}</b><span>${timeAgo(m.createdAt)}</span>
            ${active && m.author === session?.email
              ? html`<button class="delete" title="Delete message" disabled=${busy} onClick=${() => deleteMessage(t, m.id)}>🗑</button>`
              : ''}
          </div>
          ${m.body ? html`<${Linkified} text=${m.body} />` : t.suggestion !== null && i === 0 ? html`<div class="muted">suggested an edit</div>` : ''}
        </div>`,
      )}
      ${active &&
      html`<textarea rows="2" placeholder="Reply…" value=${reply}
          onInput=${(e: Event) => setReply((e.target as HTMLTextAreaElement).value)}
          onKeyDown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && send()}></textarea>
        <div class="actions">
          <button class="btn primary" disabled=${busy || !reply.trim()} onClick=${send}>Reply</button>
          <button class="btn" disabled=${busy} onClick=${() => run(() => api!.setStatus(t.id, t.status === 'open' ? 'resolved' : 'open'))}>
            ${t.status === 'open' ? 'Resolve' : 'Reopen'}
          </button>
          ${t.status === 'resolved' ? html`<span class="status">Resolved</span>` : ''}
        </div>`}
    </div>`
  }
}

function popoverPosition(rect: DOMRect): string {
  const top = rect.bottom + 8 > window.innerHeight - 48 ? rect.top - 44 : rect.bottom + 8
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - 240)
  return `top:${Math.max(8, top)}px;left:${left}px`
}

function start(script: HTMLScriptElement) {
  const config = readConfig(script)
  installPageStyles()
  const host = document.createElement('docs-review')
  host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS_TEXT
  const mount = document.createElement('div')
  host.shadowRoot!.append(style, mount)
  document.body.append(host)
  render(html`<${App} config=${config} host=${host} />`, mount)
}

const script = document.currentScript as HTMLScriptElement | null
if (!script) {
  console.error('docs-review: load review.js with a classic <script> tag')
} else if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => start(script))
} else {
  start(script)
}
