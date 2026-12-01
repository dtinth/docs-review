// One comment thread in the panel.

import type { Message } from './api'
import { displayQuote, type Located } from './located'
import { html, inputValue, isSubmitKey, Linkified, timeAgo } from './ui'

export type ThreadCardProps = {
  located: Located
  context: string
  active: boolean
  busy: boolean
  email: string | undefined
  reply: string
  onReply: (value: string) => void
  onSend: () => void
  onToggleStatus: () => void
  onDelete: (messageId: number) => void
  onFocus: () => void
}

function cardClass({ located, active }: ThreadCardProps): string {
  const classes = ['card']
  if (active) classes.push('active')
  if (located.thread.status === 'resolved') classes.push('resolved')
  if (!located.range) classes.push('orphan')
  return classes.join(' ')
}

function MessageView({ props, message, first }: { props: ThreadCardProps; message: Message; first: boolean }) {
  const { thread } = props.located
  const canDelete = props.active && message.author === props.email
  let body: unknown = ''
  if (message.body) body = html`<${Linkified} text=${message.body} />`
  else if (thread.suggestion !== null && first) body = html`<div class="muted">suggested an edit</div>`
  return html`<div class="message">
    <div class="meta">
      <b>${message.authorName || message.author}</b><span>${timeAgo(message.createdAt)}</span>
      ${
        canDelete &&
        html`<button class="delete" title="Delete message" disabled=${props.busy} onClick=${() => props.onDelete(message.id)}>🗑</button>`
      }
    </div>
    ${body}
  </div>`
}

function ReplyBox(props: ThreadCardProps) {
  const { status } = props.located.thread
  return html`<textarea rows="2" placeholder="Reply…" value=${props.reply}
      onInput=${(e: Event) => props.onReply(inputValue(e))}
      onKeyDown=${(e: KeyboardEvent) => isSubmitKey(e) && props.onSend()}></textarea>
    <div class="actions">
      <button class="btn primary" disabled=${props.busy || !props.reply.trim()} onClick=${props.onSend}>Reply</button>
      <button class="btn" disabled=${props.busy} onClick=${props.onToggleStatus}>
        ${status === 'open' ? 'Resolve' : 'Reopen'}
      </button>
      ${status === 'resolved' && html`<span class="status">Resolved</span>`}
    </div>`
}

export function ThreadCard(props: ThreadCardProps) {
  const { thread } = props.located
  const quote = displayQuote(thread, props.context)
  return html`<div class=${cardClass(props)} data-thread=${thread.id} onClick=${() => !props.active && props.onFocus()}>
    ${
      thread.suggestion !== null
        ? html`<div class="diff"><del>${quote}</del> <ins>${thread.suggestion}</ins></div>`
        : html`<p class="quote">${quote}</p>`
    }
    ${thread.messages.map((m, i) => html`<${MessageView} key=${m.id} props=${props} message=${m} first=${i === 0} />`)}
    ${props.active && html`<${ReplyBox} ...${props} />`}
  </div>`
}
