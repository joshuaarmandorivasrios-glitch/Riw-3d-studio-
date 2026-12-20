import { expect, test } from '@playwright/test'

test('editor loads and creates a primitive from the create sheet', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('RIW', { exact: false }).first()).toBeVisible()
  await expect(page.getByText('3D VIEWPORT')).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  const viewportSize = await page.locator('canvas').boundingBox()
  expect(viewportSize?.width).toBeGreaterThan(100)
  expect(viewportSize?.height).toBeGreaterThan(100)
  await page.getByRole('button', { name: 'Create' }).tap()
  await expect(page.getByRole('heading', { name: 'Create object' })).toBeVisible()
  await page.getByRole('button', { name: /Cube/ }).click()
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
})

test('mesh editing controls remain reachable in the Android-sized layout', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('button', { name: 'Edit mesh' }).click()
  await expect(page.getByRole('button', { name: 'Vertex' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edge' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Face' })).toBeVisible()
  await page.getByRole('button', { name: 'Vertex' }).click()
  await expect(page.getByText('Tap vertices to select · Tap again to remove').last()).toBeVisible()
  await expect(page.getByRole('button', { name: 'X+' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Y−' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Z+' })).toBeVisible()
  await page.getByRole('button', { name: 'Edge' }).click()
  await expect(page.getByText('Tap an edge to select it').last()).toBeVisible()
})

test('exports a binary GLB model from the Android-sized editor', async ({ page }) => {
  await page.goto('/')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('riw-model.glb')
})
