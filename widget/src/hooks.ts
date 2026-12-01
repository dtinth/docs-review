// Effects that connect the panel to the docs page.

import { useEffect, useState } from 'preact/hooks'
import type { Draft } from './composer'
import { caretAt, clearAll, HIGHLIGHTS, paint } from './highlights'
import type { Anchored } from './located'
import { PANEL_WIDTH } from './styles'

const OPEN_KEY = 'docs-review:open'

function storedOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

/** Whether the panel is open, remembered per site, and announced to the page so it can make room. */
export function usePanelOpen() {
  const [open, setOpen] = useState(storedOpen)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.docsReview = open ? 'open' : 'closed'
    root.style.setProperty('--docs-review-width', open ? `${PANEL_WIDTH}px` : '0px')
    try {
      localStorage.setItem(OPEN_KEY, open ? '1' : '0')
    } catch {
      // Storage can be blocked; the panel just won't stay open across pages.
    }
  }, [open])
  return [open, setOpen] as const
}

export type Selection = { range: Range; rect: DOMRect }

/** The reader's current text selection inside the content area, for the Comment / Suggest popover. */
export function useContentSelection(enabled: boolean, root: Element, host: Element) {
  const [selection, setSelection] = useState<Selection | null>(null)
  useEffect(() => {
    if (!enabled) {
      setSelection(null)
      return
    }
    let timer: ReturnType<typeof setTimeout>
    const read = () => {
      const sel = document.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
      const range = sel.getRangeAt(0)
      const container = range.commonAncestorContainer
      if (!root.contains(container) || host.contains(container) || !range.toString().trim()) return null
      return { range: range.cloneRange(), rect: range.getBoundingClientRect() }
    }
    const onChange = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setSelection(read()), 150)
    }
    const onScroll = () => setSelection(s => (s ? { range: s.range, rect: s.range.getBoundingClientRect() } : s))
    document.addEventListener('selectionchange', onChange)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', onChange)
      window.removeEventListener('scroll', onScroll)
    }
  }, [enabled, root, host])
  return [selection, setSelection] as const
}

/** Paints the threads' ranges on the page while the panel is open. */
export function useHighlights(open: boolean, anchored: Anchored[], activeId: number | null, draft: Draft | null) {
  useEffect(() => {
    if (!open) return clearAll()
    const active = anchored.find(l => l.thread.id === activeId)
    const rest = anchored.filter(l => l !== active)
    const ranges = (list: Anchored[]) => list.map(l => l.range)
    paint(HIGHLIGHTS.comment, ranges(rest.filter(l => !l.thread.suggestion)))
    paint(HIGHLIGHTS.suggestion, ranges(rest.filter(l => l.thread.suggestion)))
    paint(HIGHLIGHTS.active, active && !active.thread.suggestion ? [active.range] : [])
    paint(HIGHLIGHTS.activeSuggestion, active?.thread.suggestion ? [active.range] : [])
    paint(HIGHLIGHTS.draft, draft ? [draft.range] : [])
  }, [open, anchored, activeId, draft])
  useEffect(() => () => clearAll(), [])
}

/** Clicking highlighted text calls onHit with its thread. */
export function useHighlightClicks(
  enabled: boolean,
  root: Element,
  anchored: Anchored[],
  onHit: (hit: Anchored) => void,
) {
  useEffect(() => {
    if (!enabled) return
    const onClick = (event: Event) => {
      if (!(event instanceof MouseEvent) || !document.getSelection()?.isCollapsed) return
      const pos = caretAt(event.clientX, event.clientY)
      const hit = pos && anchored.find(l => l.range.isPointInRange(pos.node, pos.offset))
      if (hit) onHit(hit)
    }
    root.addEventListener('click', onClick)
    return () => root.removeEventListener('click', onClick)
  }, [enabled, root, anchored, onHit])
}

export function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onEscape()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onEscape])
}
