import { expect, test, type Locator, type Page } from '@playwright/test'

// 1x1 transparent PNG so the suite never hits the public tile servers.
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

const isTouch = (page: Page) => page.evaluate(() => matchMedia('(pointer: coarse)').matches)

async function typeCommand(page: Page, line: string) {
  if (await isTouch(page)) {
    const input = page.getByRole('textbox', { name: 'Command' })
    await input.focus()
    await page.keyboard.type(line)
  } else {
    await page.locator('.term').click()
    await page.keyboard.type(line)
  }
  await page.keyboard.press('Enter')
}

const terminal = (page: Page) => page.locator('.term .xterm-rows')

/** Both controls are fully on screen and don't overlap each other. */
async function expectSideBySide(page: Page, a: Locator, b: Locator) {
  const [ra, rb] = [await a.boundingBox(), await b.boundingBox()]
  const width = page.viewportSize()?.width ?? 0
  expect(ra && rb).toBeTruthy()
  for (const r of [ra!, rb!]) expect(r.x >= 0 && r.x + r.width <= width).toBe(true)
  const apart = ra!.x + ra!.width <= rb!.x || rb!.x + rb!.width <= ra!.x || ra!.y + ra!.height <= rb!.y || rb!.y + rb!.height <= ra!.y
  expect(apart).toBe(true)
}

async function logIn(page: Page, password = 'mock', username = 'user') {
  await page.goto('./')
  await page.getByRole('textbox', { name: 'Login' }).fill(username)
  await page.keyboard.press('Enter')
  await page.getByLabel('Password').fill(password)
  await page.keyboard.press('Enter')
}

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE }),
  )
})

test('a wrong password or username is refused like a real tty', async ({ page }) => {
  await logIn(page, 'mock', 'nobody')
  await expect(page.getByText('Login incorrect')).toBeVisible()
  await page.getByRole('textbox', { name: 'Login' }).fill('user')
  await page.keyboard.press('Enter')
  await page.getByLabel('Password').fill('hunter2')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Login incorrect')).toHaveCount(2)
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeFocused()
  await expect(page.locator('.term')).toHaveCount(0)
})

test('login → command → solves → gift → finale', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  await expect(page.getByTestId('stage')).toHaveText('STAGE 0')

  await typeCommand(page, 'whoami')
  await expect(terminal(page)).toContainText('whoami')
  await expect(terminal(page)).toContainText(/^.*whoami\s*guest/s)

  if (await isTouch(page)) {
    // Touch users copy output through a native, selectable text sheet.
    await page.getByRole('button', { name: 'Copy' }).click()
    const sheet = page.getByRole('dialog', { name: /select text/ })
    await expect(sheet.locator('pre')).toContainText(/whoami\s+guest/)
    await sheet.getByRole('button', { name: 'Done' }).click()
    await expect(sheet).toHaveCount(0)
  }

  // Hints are typed, not clicked.
  await expect(page.getByRole('button', { name: /hint/i })).toHaveCount(0)
  await typeCommand(page, 'hint')
  await expect(terminal(page)).toContainText('hint: this is the mock server')

  // Entry stage: access granted, no gift card.
  await typeCommand(page, 'submit demo')
  await expect(page.getByRole('status').filter({ hasText: 'ACCESS GRANTED' })).toBeVisible()
  await expect(page.getByTestId('stage')).toHaveText('STAGE 1/3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(terminal(page)).toContainText('dev@mock')

  // Exercise 1 unlocks trip 1.
  await typeCommand(page, 'submit demo')
  const card = page.getByRole('dialog', { name: 'Sample Trip A: Meridian Loop' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Trip 1 of 3 unlocked')
  await card.getByRole('button', { name: 'See the trip' }).click()

  const gift = page.getByTestId('gift-view')
  await expect(gift.getByRole('tab', { name: 'Sample Trip A: Meridian Loop' })).toHaveAttribute('aria-selected', 'true')
  await expect(gift.getByRole('tab', { name: 'Trip 2 (locked)' })).toBeVisible()
  await expect(gift.getByRole('heading', { name: 'Sample Trip A: Meridian Loop' })).toBeVisible()
  await expect(gift.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  await expect(gift.locator('.pin')).toHaveCount(3)

  await gift.getByRole('button', { name: /Port Null/ }).click()
  const panel = page.getByTestId('stop-panel')
  await expect(panel.getByRole('heading', { name: 'Port Null' }).first()).toBeVisible()
  await expect(panel.getByRole('img', { name: 'Placeholder harbor at dawn' })).toBeVisible()
  await expect(panel).toContainText('Placeholder image · mock server')
  await expect(panel.getByRole('link', { name: 'example.com' })).toHaveAttribute('rel', 'noopener noreferrer')
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  await expect(panel.locator('.prose :is(img, script), [onerror]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Next photo' }).click()
  await expect(panel.getByText('2 / 3')).toBeVisible()

  await gift.locator('.pin').nth(1).click()
  await expect(panel.getByRole('heading', { name: 'Lantern Key' }).first()).toBeVisible()

  await gift.getByRole('tab', { name: /Trip 2/ }).click()
  await expect(gift.getByRole('heading', { name: 'Locked' })).toBeVisible()
  await gift.getByRole('button', { name: '← Terminal' }).click()
  await expect(gift).toHaveCount(0)

  // Exercise 2, then exercise 3 in three parts.
  await typeCommand(page, 'submit demo')
  await page.getByRole('dialog', { name: 'Sample Trip B: The Long Weekend' }).getByRole('button', { name: 'Back to terminal' }).click()

  await typeCommand(page, 'submit demo')
  const part1 = page.getByRole('dialog', { name: 'Sample Trip C: Three-Part Crossing' })
  await expect(part1).toContainText('Part 1 of 3 unlocked')
  await part1.getByRole('button', { name: 'Back to terminal' }).click()
  await expect(page.locator('.meter-marks [data-state="partial"]')).toHaveCount(1)

  await typeCommand(page, 'submit demo')
  await page.getByRole('dialog').getByRole('button', { name: 'Back to terminal' }).click()
  await typeCommand(page, 'submit demo')
  const last = page.getByRole('dialog', { name: 'Sample Trip C: Three-Part Crossing' })
  await expect(last).toContainText('Part 3 of 3 unlocked')
  await expect(page.getByTestId('stage')).toHaveText('COMPLETE')

  await last.getByRole('button', { name: 'Pick a trip' }).click()
  const finale = page.getByTestId('finale')
  await expect(finale.getByRole('heading', { name: 'Pick our trip' })).toBeVisible()
  await expect(finale.getByRole('article')).toHaveCount(3)
  await finale.getByRole('button', { name: "We'd do this one" }).nth(1).click()
  await page.getByRole('button', { name: 'Yes, this one' }).click()
  await expect(finale.getByRole('heading', { name: 'Our pick' })).toBeVisible()
  await expect(finale).toContainText("We're going with Sample Trip B: The Long Weekend.")
  const banner = finale.getByRole('status').filter({ hasText: 'MERRY CHRISTMAS JAKE SANS' })
  await expect(banner).toContainText('from mike')
  await expect(banner).toBeInViewport()

  // A finished session opens straight to the trips after a reload.
  await page.reload()
  await expect(page.getByTestId('gift-view')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('stage')).toHaveText('COMPLETE')
  const giftBar = page.locator('.gift-bar')
  await expectSideBySide(page, giftBar.getByRole('button', { name: 'Pick a trip' }), giftBar.locator('.reset'))

  // The terminal header offers the finale too, at every width.
  await page.getByRole('button', { name: '← Terminal' }).click()
  const pick = page.getByRole('banner', { name: 'Session status' }).getByRole('button', { name: 'Pick a trip' })
  await expect(pick).toBeInViewport()
  await expectSideBySide(page, pick, page.getByRole('banner', { name: 'Session status' }).locator('.reset'))
  await pick.click()
  await expect(page.getByTestId('finale')).toBeVisible()
})

test('Tab completes command and file names and lists choices', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  const touch = await isTouch(page)
  const tab = () =>
    touch
      ? page.getByRole('button', { name: 'Complete the command or file name' }).click()
      : page.keyboard.press('Tab')
  if (touch) await page.locator('.touch-input').focus()
  else await page.locator('.term').click()

  await page.keyboard.type('c')
  await tab()
  await expect(terminal(page)).toContainText(/cat\s+clear/)
  await page.keyboard.type('a')
  await tab()
  if (touch) await expect(page.locator('.touch-input')).toHaveValue('cat ')
  await page.keyboard.type('RE')
  await tab()
  await page.keyboard.press('Enter')
  await expect(terminal(page)).toContainText('Mock server for local development.')
})

test('Ctrl+C cancels a password prompt on the server', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  const touch = await isTouch(page)
  await typeCommand(page, 'su root')
  await expect(terminal(page)).toContainText('Password:')

  if (touch) {
    await page.locator('.touch-input').focus()
    await page.keyboard.type('hunt')
    await page.getByRole('button', { name: 'Cancel line' }).click()
  } else {
    await page.keyboard.type('hunt')
    await page.keyboard.press('Control+c')
  }
  await expect(terminal(page)).toContainText(/Password: \^C\s*guest@mock:~\$/)

  // Back at the shell: this runs as a command rather than being taken as a password.
  await typeCommand(page, 'whoami')
  await expect(terminal(page)).toContainText(/\$ whoami\s*guest\s*guest@mock/)
  await expect(terminal(page)).not.toContainText('Authentication failure')
  await expect(terminal(page)).not.toContainText('hunt')
})

test('reset needs a second tap, then clears saved progress and logs out', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  await typeCommand(page, 'whoami')
  await expect(terminal(page)).toContainText(/whoami\s*guest/)
  const saved = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tty.')).sort())
  expect(await saved()).toEqual(['tty.history', 'tty.session'])

  const reset = page.getByRole('banner', { name: 'Session status' }).locator('.reset')
  await expect(reset).toHaveText('reset')
  await reset.click()
  await expect(reset).toHaveText('sure?')
  expect(await saved()).toHaveLength(2)

  await reset.click()
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeVisible({ timeout: 15_000 })
  expect(await saved()).toEqual([])
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Login' })).toBeVisible()
})

test('a reload resumes the session without the boot log', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  await typeCommand(page, 'submit demo')
  await expect(page.getByTestId('stage')).toHaveText('STAGE 1/3')

  await page.reload()
  await expect(terminal(page)).toContainText('Welcome back')
  await expect(terminal(page)).not.toContainText('Mounted /home')
  await expect(page.getByTestId('stage')).toHaveText('STAGE 1/3')
})
