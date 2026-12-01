// Text-quote anchoring (after the W3C TextQuoteSelector): a selection is
// stored as its text plus some text before and after it, and found again by
// searching the page text. Whitespace is collapsed on both sides so that
// re-wrapped HTML still matches.

export type TextQuote = { quote: string; prefix: string; suffix: string }

const CONTEXT_CHARS = 32
const SKIP = 'script, style, noscript, template, textarea'

/** The page text with collapsed whitespace, mapped back to DOM positions. */
export class TextIndex {
  readonly text: string
  private nodes: Text[] = []
  private nodeOf: Int32Array
  private offsetOf: Int32Array

  constructor(root: Node, exclude?: Node) {
    const chars: string[] = []
    const nodeOf: number[] = []
    const offsetOf: number[] = []
    const walker = (root.ownerDocument ?? document).createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let lastWasSpace = true
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const parent = node.parentElement
      if (!parent || parent.closest(SKIP) || exclude?.contains(node)) continue
      const value = node.data
      const nodeIndex = this.nodes.push(node) - 1
      for (let i = 0; i < value.length; i++) {
        const char = value.charAt(i)
        const space = /\s/.test(char)
        if (space && lastWasSpace) continue
        chars.push(space ? ' ' : char)
        nodeOf.push(nodeIndex)
        offsetOf.push(i)
        lastWasSpace = space
      }
    }
    this.text = chars.join('')
    this.nodeOf = Int32Array.from(nodeOf)
    this.offsetOf = Int32Array.from(offsetOf)
  }

  private node(i: number): Text {
    const node = this.nodes[this.nodeOf[i] ?? -1]
    if (!node) throw new RangeError(`No text at index ${i}`)
    return node
  }

  private offset(i: number): number {
    const offset = this.offsetOf[i]
    if (offset === undefined) throw new RangeError(`No text at index ${i}`)
    return offset
  }

  /** First index in [0, length] for which `pred` holds (pred must be monotonic). */
  private search(pred: (i: number) => boolean): number {
    let lo = 0
    let hi = this.text.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (pred(mid)) hi = mid
      else lo = mid + 1
    }
    return lo
  }

  /** Character offsets [start, end) covered by `range`, trimmed of spaces. */
  offsetsOf(range: Range): [number, number] | null {
    let start = this.search(i => range.comparePoint(this.node(i), this.offset(i)) >= 0)
    let end = this.search(i => range.comparePoint(this.node(i), this.offset(i) + 1) > 0)
    while (start < end && this.text[start] === ' ') start++
    while (end > start && this.text[end - 1] === ' ') end--
    return start < end ? [start, end] : null
  }

  rangeOf(start: number, end: number): Range {
    const range = this.node(start).ownerDocument.createRange()
    range.setStart(this.node(start), this.offset(start))
    range.setEnd(this.node(end - 1), this.offset(end - 1) + 1)
    return range
  }
}

export function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function describe(index: TextIndex, range: Range): TextQuote | null {
  const offsets = index.offsetsOf(range)
  if (!offsets) return null
  const [start, end] = offsets
  return {
    quote: index.text.slice(start, end),
    prefix: index.text.slice(Math.max(0, start - CONTEXT_CHARS), start),
    suffix: index.text.slice(end, end + CONTEXT_CHARS),
  }
}

/**
 * Finds the occurrence of the quote whose surroundings best match the stored
 * prefix and suffix. Returns null when the quote no longer appears.
 */
export function locate(index: TextIndex, selector: TextQuote): Range | null {
  const quote = normalize(selector.quote)
  if (!quote) return null
  const prefix = selector.prefix.replace(/\s+/g, ' ')
  const suffix = selector.suffix.replace(/\s+/g, ' ')
  const text = index.text
  let best = -1
  let bestScore = -1
  for (let i = text.indexOf(quote), n = 0; i !== -1 && n < 1000; i = text.indexOf(quote, i + 1), n++) {
    const score =
      commonSuffix(text.slice(Math.max(0, i - prefix.length), i), prefix) +
      commonPrefix(text.slice(i + quote.length, i + quote.length + suffix.length), suffix)
    if (score > bestScore) {
      best = i
      bestScore = score
    }
  }
  return best === -1 ? null : index.rangeOf(best, best + quote.length)
}

function commonPrefix(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}

function commonSuffix(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}
