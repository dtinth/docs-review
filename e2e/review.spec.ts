import { expect, type Page, test } from '@playwright/test'

// Start each test with no accounts in the Firebase Auth emulator.
test.beforeEach(async ({ request }) => {
  await request.delete('http://127.0.0.1:9099/emulator/v1/projects/demo-docs-review/accounts')
})

/** Selects `text` inside the element matching `selector`. */
async function selectText(page: Page, selector: string, text: string) {
  await page.evaluate(
    ([selector, text]) => {
      const el = document.querySelector(selector)!
      const node = [...el.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent!.includes(text))!
      const start = node.textContent!.indexOf(text)
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, start + text.length)
      const sel = document.getSelection()!
      sel.removeAllRanges()
      sel.addRange(range)
    },
    [selector, text] as const,
  )
}

async function signIn(page: Page, email: string) {
  const popupEvent = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  const popup = await popupEvent
  await expect(popup.getByText('localhost:4100')).toBeVisible()
  // Emulator builds of signin.html ask for the account with prompt() instead of opening Google's sign-in.
  popup.once('dialog', dialog => dialog.accept(email))
  await popup.getByRole('button', { name: 'Sign in with Google' }).click()
  return popup
}

test('sign in, comment, suggest, reply and resolve', async ({ page }) => {
  await page.goto('http://localhost:4100/')
  await page.getByRole('button', { name: /Review/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-docs-review', 'open')

  const popup = await signIn(page, 'reviewer@example.com')
  await expect.poll(() => popup.isClosed()).toBe(true)
  await expect(page.getByText('Signed in as reviewer@example.com')).toBeVisible()
  await expect(page.getByText('No comments on this page yet.')).toBeVisible()

  // Comment on a selection.
  await selectText(page, '#intro', 'custom widgets')
  await expect(page.getByRole('button', { name: '💬 Comment' })).toBeVisible()
  await page.screenshot({ path: 'test-results/popover.png' })
  await page.getByRole('button', { name: '💬 Comment' }).click()
  await page.getByPlaceholder('Add a comment…').fill('Link to the Grist docs here?')
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(page.locator('.card', { hasText: 'Link to the Grist docs here?' })).toBeVisible()

  // Suggest an edit: the replacement starts as the selected text.
  await selectText(page, '#install', 'You will need Node 18 or later.')
  await page.getByRole('button', { name: '✏️ Suggest edit' }).click()
  const replace = page.locator('.composer textarea').first()
  await expect(replace).toHaveValue('You will need Node 18 or later.')
  await replace.fill('You need Node 22 or later.')
  await page.getByRole('button', { name: 'Suggest', exact: true }).click()
  const suggestion = page.locator('.card', { has: page.locator('ins', { hasText: 'You need Node 22 or later.' }) })
  await expect(suggestion.locator('del')).toHaveText('You will need Node 18 or later.')

  // Reply and resolve.
  await suggestion.getByPlaceholder('Reply…').fill('Agreed, see https://nodejs.org/en/about/previous-releases')
  await suggestion.getByRole('button', { name: 'Reply' }).click()
  await expect(suggestion.getByRole('link', { name: /nodejs\.org/ })).toBeVisible()
  await page.screenshot({ path: 'test-results/suggestion.png' })
  await suggestion.getByRole('button', { name: 'Resolve' }).click()
  await expect(suggestion.getByText('Resolved')).toBeVisible()

  // After a reload, resolved threads are hidden until asked for, and the
  // remaining comment is still anchored to its text.
  await page.reload()
  await expect(page.locator('.card')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Show 1 resolved' })).toBeVisible()
  const highlighted = await page.evaluate(() =>
    [...CSS.highlights.values()].flatMap(h => [...h].map(r => r.toString())),
  )
  expect(highlighted).toEqual(['custom widgets'])

  // Clicking highlighted text opens its thread.
  const box = await page.evaluate(() => {
    const range = [...CSS.highlights.values()].flatMap(h => [...h])[0] as Range
    const r = range.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  await page.mouse.click(box.x, box.y)
  await expect(page.locator('.card.active')).toContainText('Link to the Grist docs here?')
  await page.setViewportSize({ width: 390, height: 760 })
  await page.waitForTimeout(400) // the demo site animates its margin
  await page.screenshot({ path: 'test-results/mobile.png' })
  await page.setViewportSize({ width: 1200, height: 800 })

  // On a build where the text was reworded, the thread is listed as orphaned.
  await page.goto('http://localhost:4100/changed.html')
  await expect(page.getByText('Text changed (1)')).toBeVisible()
  await expect(page.locator('.card.orphan')).toContainText('Link to the Grist docs here?')
})

test('people not on the list are turned away', async ({ page }) => {
  await page.goto('http://localhost:4100/')
  await page.getByRole('button', { name: /Review/ }).click()
  const popup = await signIn(page, 'stranger@example.com')
  await expect(popup.getByText('is not on the reviewer list')).toBeVisible()
  await expect(page.getByText('Signed in as')).toHaveCount(0)
})

// The widget's contract with the sites that embed it (see AGENTS.md): no globals, and no changes to the
// page's DOM beyond the <docs-review> element, one highlight <style>, and the open state on <html>.
test('leaves the host page alone', async ({ page }) => {
  await page.addInitScript(() => {
    const before = new Set(Object.getOwnPropertyNames(window))
    const changes = new Set<string>()
    let watching = false
    const label = (node: Node) =>
      node instanceof Element ? `<${node.localName}${node.id ? `#${node.id}` : ''}>` : node.nodeName
    const changesIn = (r: MutationRecord): string[] => {
      const target = label(r.target)
      if (r.type === 'attributes') return [`${target} @${r.attributeName}`]
      if (r.type === 'characterData') return [`${target} text`]
      return [
        ...[...r.addedNodes].map(n => `${target} + ${label(n)}`),
        ...[...r.removedNodes].map(n => `${target} - ${label(n)}`),
      ]
    }
    const record = (records: MutationRecord[]) => {
      if (watching) for (const r of records) for (const change of changesIn(r)) changes.add(change)
    }
    const observer = new MutationObserver(record)
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    // Ignore the parser building the page; watch everything after that.
    document.addEventListener('DOMContentLoaded', () => {
      observer.takeRecords()
      watching = true
    })
    Object.defineProperty(window, '__contract', {
      enumerable: false,
      value: () => {
        record(observer.takeRecords())
        return {
          changes: [...changes],
          globals: Object.getOwnPropertyNames(window).filter(k => !before.has(k) && k !== '__contract'),
        }
      },
    })
  })
  await page.goto('http://localhost:4100/')
  await page.getByRole('button', { name: /Review/ }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  await page.getByRole('button', { name: 'Close review panel' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-docs-review', 'closed')

  const contract = await page.evaluate(() => (window as unknown as { __contract: () => unknown }).__contract())
  expect(contract).toEqual({
    changes: [
      '<head> + <style#docs-review-highlights>',
      '<body> + <docs-review>',
      '<html> @data-docs-review',
      '<html> @style',
    ],
    globals: [],
  })
})
