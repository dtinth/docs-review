// The form for a new comment or suggested edit.

import type { TextQuote } from './anchor'
import { html, inputValue, isSubmitKey } from './ui'

export type Draft = { mode: 'comment' | 'suggest'; anchor: TextQuote; range: Range; body: string; suggestion: string }

export function isDraftValid(draft: Draft): boolean {
  if (draft.mode === 'suggest') return draft.suggestion !== draft.anchor.quote || Boolean(draft.body.trim())
  return Boolean(draft.body.trim())
}

export function Composer({
  draft,
  busy,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: Draft
  busy: boolean
  onChange: (draft: Draft) => void
  onSubmit: () => void
  onCancel: () => void
}) {
  const valid = isDraftValid(draft)
  const suggest = draft.mode === 'suggest'
  return html`<div class="composer">
    <p class="quote">${draft.anchor.quote}</p>
    ${
      suggest &&
      html`<label>Replace with</label>
        <textarea rows="3" value=${draft.suggestion} onInput=${(e: Event) => onChange({ ...draft, suggestion: inputValue(e) })}></textarea>
        <label>Comment (optional)</label>`
    }
    <textarea rows="3" placeholder=${suggest ? 'Why?' : 'Add a comment…'} value=${draft.body}
      onInput=${(e: Event) => onChange({ ...draft, body: inputValue(e) })}
      onKeyDown=${(e: KeyboardEvent) => isSubmitKey(e) && valid && onSubmit()}></textarea>
    <div class="actions">
      <button class="btn primary" disabled=${busy || !valid} onClick=${onSubmit}>${suggest ? 'Suggest' : 'Comment'}</button>
      <button class="btn" onClick=${onCancel}>Cancel</button>
    </div>
  </div>`
}
