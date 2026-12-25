import { expect, test, type Page } from '@playwright/test'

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
  await expect(page.getByTestId('stage')).toHaveText('ACCESS')

  await typeCommand(page, 'whoami')
  await expect(terminal(page)).toContainText('whoami')
  await expect(terminal(page)).toContainText(/^.*whoami\s*guest/s)

  await page.getByRole('button', { name: '? hint' }).click()
  await expect(terminal(page)).toContainText('hint: this is the mock server')

  // Entry stage: access granted, no gift card.
  await typeCommand(page, 'submit demo')
  await expect(page.getByRole('status').filter({ hasText: 'ACCESS GRANTED' })).toBeVisible()
  await expect(page.getByTestId('stage')).toHaveText('EXERCISE 1/3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(terminal(page)).toContainText('dev@mock')

  // Exercise 1 unlocks trip 1.
  await typeCommand(page, 'submit demo')
  const card = page.getByRole('dialog', { name: 'Sample Trip A: Meridian Loop' })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Trip 1 of 3 decrypted')
  await card.getByRole('button', { name: 'Open gift' }).click()

  const gift = page.getByTestId('gift-view')
  await expect(gift.getByRole('tab', { name: /Trip 1/ })).toHaveAttribute('aria-selected', 'true')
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
  await expect(gift.getByRole('heading', { name: 'Encrypted' })).toBeVisible()
  await gift.getByRole('button', { name: '← terminal' }).click()
  await expect(gift).toHaveCount(0)

  // Exercise 2, then exercise 3 in three parts.
  await typeCommand(page, 'submit demo')
  await page.getByRole('dialog', { name: 'Sample Trip B: The Long Weekend' }).getByRole('button', { name: 'Back to terminal' }).click()

  await typeCommand(page, 'submit demo')
  const part1 = page.getByRole('dialog', { name: 'Sample Trip C: Three-Part Crossing' })
  await expect(part1).toContainText('part 1 of 3 decrypted')
  await part1.getByRole('button', { name: 'Back to terminal' }).click()
  await expect(page.locator('.meter-marks [data-state="partial"]')).toHaveCount(1)

  await typeCommand(page, 'submit demo')
  await page.getByRole('dialog').getByRole('button', { name: 'Back to terminal' }).click()
  await typeCommand(page, 'submit demo')
  const last = page.getByRole('dialog', { name: 'Sample Trip C: Three-Part Crossing' })
  await expect(last).toContainText('part 3 of 3 decrypted')
  await expect(page.getByTestId('stage')).toHaveText('COMPLETE')

  await last.getByRole('button', { name: 'Choose your trip' }).click()
  const finale = page.getByTestId('finale')
  await expect(finale.getByRole('heading', { name: 'Choose your trip' })).toBeVisible()
  await expect(finale.getByRole('article')).toHaveCount(3)
  await finale.getByRole('button', { name: 'Choose this trip' }).nth(1).click()
  await page.getByRole('button', { name: 'Lock it in' }).click()
  await expect(finale.getByRole('heading', { name: 'Locked in' })).toBeVisible()
  await expect(finale).toContainText('Sample Trip B: The Long Weekend. Your pick has been sent.')
})

test('a reload resumes the session without the boot log', async ({ page }) => {
  await logIn(page)
  await expect(terminal(page)).toContainText('guest@mock', { timeout: 15_000 })
  await typeCommand(page, 'submit demo')
  await expect(page.getByTestId('stage')).toHaveText('EXERCISE 1/3')

  await page.reload()
  await expect(terminal(page)).toContainText('session restored')
  await expect(terminal(page)).not.toContainText('Mounted /home')
  await expect(page.getByTestId('stage')).toHaveText('EXERCISE 1/3')
})
