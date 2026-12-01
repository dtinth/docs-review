// Paints thread ranges with the CSS Custom Highlight API, which styles text
// without touching the page's DOM. Browsers without it still get the panel.

const supported = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'

export const HIGHLIGHTS = {
  comment: 'docs-review-comment',
  suggestion: 'docs-review-suggestion',
  active: 'docs-review-active',
  activeSuggestion: 'docs-review-active-suggestion',
  draft: 'docs-review-draft',
} as const

const PAGE_CSS = `
::highlight(${HIGHLIGHTS.comment}) { background-color: rgba(250, 204, 21, 0.3); }
::highlight(${HIGHLIGHTS.suggestion}) { background-color: rgba(74, 222, 128, 0.3); }
::highlight(${HIGHLIGHTS.active}) { background-color: rgba(250, 204, 21, 0.65); }
::highlight(${HIGHLIGHTS.activeSuggestion}) { background-color: rgba(74, 222, 128, 0.6); }
::highlight(${HIGHLIGHTS.draft}) { background-color: rgba(56, 139, 253, 0.4); }
`

/** ::highlight() rules must live in the page's stylesheet, not the shadow root. */
export function installPageStyles() {
  if (document.getElementById('docs-review-highlights')) return
  const style = document.createElement('style')
  style.id = 'docs-review-highlights'
  style.textContent = PAGE_CSS
  document.head.append(style)
}

export function paint(name: string, ranges: Range[]) {
  if (!supported) return
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges))
  else CSS.highlights.delete(name)
}

export function clearAll() {
  for (const name of Object.values(HIGHLIGHTS)) paint(name, [])
}

/** The DOM position under a viewport point, if the browser can tell. */
export function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y)
    return pos ? { node: pos.offsetNode, offset: pos.offset } : null
  }
  const range = document.caretRangeFromPoint?.(x, y)
  return range ? { node: range.startContainer, offset: range.startOffset } : null
}
