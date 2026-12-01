// Where each thread sits on this page.

import { locate, type TextIndex } from './anchor'
import type { Thread } from './api'

export type Located = { thread: Thread; range: Range | null }
export type Anchored = { thread: Thread; range: Range }

/** Tries this build's anchors first, newest first, then the rest. */
export function locateThread(index: TextIndex, thread: Thread, context: string): Range | null {
  const anchors = [...thread.anchors].reverse()
  const ordered = [...anchors.filter(a => a.context === context), ...anchors.filter(a => a.context !== context)]
  for (const anchor of ordered) {
    const range = locate(index, anchor)
    if (range) return range
  }
  return null
}

export function isAnchored(l: Located): l is Anchored {
  return l.range !== null
}

export function byPosition(a: Anchored, b: Anchored): number {
  return a.range.compareBoundaryPoints(Range.START_TO_START, b.range)
}

/** The quote to show for a thread: this build's anchor, else the newest. */
export function displayQuote(thread: Thread, context: string): string {
  return (thread.anchors.find(a => a.context === context) ?? thread.anchors.at(-1))?.quote ?? ''
}
