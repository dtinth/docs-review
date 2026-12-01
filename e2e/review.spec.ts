import { expect, test, type Page } from '@playwright/test'

// Start each test with no accounts in the Firebase Auth emulator.
test.beforeEach(async ({ request }) => {
  await request.delete('http://127.0.0.1:9099/emulator/v1/projects/demo-docs-review/accounts')
})

/** Selects `text` inside the element matching `selector`. */
async function selectText(page: Page, selector: string, text: string) {
  await page.evaluate(
    ([selector, text]) => {
      const el = document.querySelector(selector)!
      const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.includes(text))!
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
  const googleEvent = popup.waitForEvent('popup')
  await popup.getByRole('button', { name: 'Sign in with Google' }).click()
  const google = await googleEvent
  await google.waitForLoadState('load')
  // The emulator's account chooser wires up its buttons after load; retry
  // until the new-account form actually opens.
  await expect(async () => {
    await google.locator('#add-account-button').click({ timeout: 2000 })
    await expect(google.locator('#email-input')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
  await google.locator('#email-input').fill(email)
  await google.locator('#display-name-input').fill(email.split('@')[0])
  await google.locator('#sign-in').click()
  return popup
}

test('sign in, comment, suggest, reply and resolve', async ({ page }) => {
  await page.goto('http://localhost:4100/')
  await page.getByRole('button', { name: /Review/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-docs-review', 'open')

  const popup = await signIn(page, 'reviewer@example.com')
  await popup.waitForEvent('close')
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
  const highlighted = await page.evaluate(() => [...CSS.highlights.values()].flatMap((h) => [...h].map((r) => r.toString())))
  expect(highlighted).toEqual(['custom widgets'])

  // Clicking highlighted text opens its thread.
  const box = await page.evaluate(() => {
    const range = [...CSS.highlights.values()].flatMap((h) => [...h])[0] as Range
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
