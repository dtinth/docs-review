// The review toolbar and panel.

import { useCallback, useMemo, useState } from 'preact/hooks'
import { describe, TextIndex } from './anchor'
import { Composer, type Draft } from './composer'
import type { Config } from './config'
import {
  type Selection,
  useContentSelection,
  useEscape,
  useHighlightClicks,
  useHighlights,
  usePanelOpen,
} from './hooks'
import { type Anchored, byPosition, isAnchored, type Located, locateThread } from './located'
import { ThreadCard } from './thread-card'
import { useThreads } from './threads'
import { html } from './ui'

function popoverPosition(rect: DOMRect): string {
  const top = rect.bottom + 8 > window.innerHeight - 48 ? rect.top - 44 : rect.bottom + 8
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - 240)
  return `top:${Math.max(8, top)}px;left:${left}px`
}

function Popover({ selection, onStart }: { selection: Selection; onStart: (mode: Draft['mode']) => void }) {
  const keepSelection = (e: Event) => e.preventDefault()
  return html`<div class="popover" style=${popoverPosition(selection.rect)}>
    <button onMouseDown=${keepSelection} onClick=${() => onStart('comment')}>💬 Comment</button>
    <button onMouseDown=${keepSelection} onClick=${() => onStart('suggest')}>✏️ Suggest edit</button>
  </div>`
}

export function App({ config, host, shadow }: { config: Config; host: HTMLElement; shadow: ShadowRoot }) {
  const [open, setOpen] = usePanelOpen()
  const review = useThreads(config, open)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const [replies, setReplies] = useState<Record<number, string>>({})
  const [selection, setSelection] = useContentSelection(open && review.signedIn, config.root, host)

  const located: Located[] = useMemo(() => {
    if (!review.threads.length) return []
    const index = new TextIndex(config.root, host)
    return review.threads.map(thread => ({ thread, range: locateThread(index, thread, config.context) }))
  }, [review.threads, config.root, config.context, host])
  const visible = useMemo(
    () => located.filter(l => showResolved || l.thread.status === 'open' || l.thread.id === activeId),
    [located, showResolved, activeId],
  )
  const anchored = useMemo(() => visible.filter(isAnchored).sort(byPosition), [visible])
  const orphaned = visible.filter(l => !l.range)
  const openCount = located.filter(l => l.thread.status === 'open').length
  const resolvedCount = located.length - openCount

  useHighlights(open, anchored, activeId, draft)
  const showThread = useCallback(
    (hit: Anchored) => {
      setActiveId(hit.thread.id)
      requestAnimationFrame(() =>
        shadow
          .querySelector(`[data-thread="${hit.thread.id}"]`)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      )
    },
    [shadow],
  )
  useHighlightClicks(open, config.root, anchored, showThread)
  useEscape(
    useCallback(() => {
      setSelection(null)
      setDraft(null)
    }, [setSelection]),
  )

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

  async function submitDraft() {
    if (!draft) return
    const thread = await review.run(api =>
      api.createThread({
        page: config.page,
        context: config.context,
        commit: config.commit,
        url: location.href,
        anchor: draft.anchor,
        suggestion: draft.mode === 'suggest' ? draft.suggestion : null,
        body: draft.body.trim(),
      }),
    )
    if (thread) {
      setDraft(null)
      setActiveId(thread.id)
    }
  }

  function card(l: Located) {
    const t = l.thread
    const reply = replies[t.id] ?? ''
    const setReply = (value: string) => setReplies(r => ({ ...r, [t.id]: value }))
    return html`<${ThreadCard}
      key=${t.id}
      located=${l}
      context=${config.context}
      active=${t.id === activeId}
      busy=${review.busy}
      email=${review.session?.email}
      reply=${reply}
      onReply=${setReply}
      onSend=${async () => {
        if (reply.trim() && (await review.run(api => api.reply(t.id, reply.trim())))) setReply('')
      }}
      onToggleStatus=${() => review.run(api => api.setStatus(t.id, t.status === 'open' ? 'resolved' : 'open'))}
      onDelete=${(messageId: number) => review.run(api => api.deleteMessage(t.id, messageId), t.id)}
      onFocus=${() => {
        setActiveId(t.id)
        l.range?.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }}
    />`
  }

  const rootClass = `root ${config.colorScheme ?? ''}`
  if (!open) {
    return html`<div class=${rootClass}>
      <button class="launcher" onClick=${() => setOpen(true)} title="Open the review panel">
        💬 Review${review.loaded && openCount > 0 && html`<span class="badge">${openCount}</span>`}
      </button>
    </div>`
  }

  const threadList = html`
    ${
      draft
        ? html`<${Composer} draft=${draft} busy=${review.busy} onChange=${setDraft} onSubmit=${submitDraft} onCancel=${() => setDraft(null)} />`
        : html`<p class="hint">Select text on the page to comment or suggest an edit.</p>`
    }
    ${review.loaded && !located.length && !draft && html`<p class="empty">No comments on this page yet.</p>`}
    ${anchored.map(card)}
    ${orphaned.length > 0 && html`<div class="section">Text changed (${orphaned.length})</div>${orphaned.map(card)}`}
    ${
      resolvedCount > 0 &&
      html`<button class="link" onClick=${() => setShowResolved(!showResolved)}>
        ${showResolved ? 'Hide' : 'Show'} ${resolvedCount} resolved
      </button>`
    }`

  return html`<div class=${rootClass}>
    <aside class="panel" aria-label="Review">
      <div class="header">
        <span class="title">💬 Review</span>
        <span class="project">${config.project}</span>
        <button class="close" onClick=${() => setOpen(false)} title="Close" aria-label="Close review panel">×</button>
      </div>
      <div class="body">
        ${review.error && html`<p class="error">${review.error}</p>`}
        ${
          review.session
            ? threadList
            : html`<p class="hint">Sign in to see comments and leave your own.</p>
              <button class="btn primary" onClick=${review.signIn}>Sign in with Google</button>`
        }
      </div>
      ${
        review.session &&
        html`<div class="footer">
          <span>Signed in as ${review.session.email}</span>·<button class="link" onClick=${review.signOut}>Sign out</button>
        </div>`
      }
    </aside>
    ${selection && !draft && html`<${Popover} selection=${selection} onStart=${startDraft} />`}
  </div>`
}
