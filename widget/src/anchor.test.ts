import { afterAll, beforeAll, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

beforeAll(() => GlobalRegistrator.register())
afterAll(() => GlobalRegistrator.unregister())

const { TextIndex, describe, locate } = await import('./anchor')

function page(html: string) {
  document.body.innerHTML = html
  return document.body
}

function select(node: Node, start: number, end: number, endNode: Node = node) {
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(endNode, end)
  return range
}

test('describes a selection with collapsed whitespace and context', () => {
  const root = page('<main><p>You  will\n need <b>Node 18</b> or later.</p><script>var x</script></main>')
  const index = new TextIndex(root)
  expect(index.text).toBe('You will need Node 18 or later.')
  const bold = root.querySelector('b')!.firstChild!
  const selector = describe(index, select(bold, 0, 7))
  expect(selector).toEqual({ quote: 'Node 18', prefix: 'You will need ', suffix: ' or later.' })
})

test('round-trips a selection spanning elements', () => {
  const root = page('<p>Install it.</p><p>Then <code>connect()</code> once.</p>')
  const index = new TextIndex(root)
  const [p1, p2] = root.querySelectorAll('p')
  const range = select(p1!.firstChild!, 8, 2, p2!.querySelector('code')!.firstChild!)
  const selector = describe(index, range)!
  expect(selector.quote).toBe('it.Then co')
  const found = locate(new TextIndex(root), selector)!
  expect(found.toString()).toBe('it.Then co')
})

test('picks the occurrence whose context matches best', () => {
  const root = page('<p>Run setup. Then run setup again to finish setup.</p>')
  const index = new TextIndex(root)
  const found = locate(index, { quote: 'setup', prefix: 'Then run ', suffix: ' again' })!
  expect(found.startOffset).toBe('Run setup. Then run '.length)
})

test('survives re-wrapped markup but orphans changed text', () => {
  const root = page('<p>You will need Node 18 or later.</p>')
  const selector = describe(new TextIndex(root), select(root.querySelector('p')!.firstChild!, 14, 21))!
  page('<div><p>You will\n   need <em>Node</em> 18 or later.</p></div>')
  expect(locate(new TextIndex(document.body), selector)?.toString()).toBe('Node 18')
  page('<p>You need Node 22 or later.</p>')
  expect(locate(new TextIndex(document.body), selector)).toBeNull()
})

test('skips excluded subtrees', () => {
  const root = page('<p>Hello</p><div id="host"><p>Widget text</p></div>')
  expect(new TextIndex(root, root.querySelector('#host')!).text).toBe('Hello')
})
