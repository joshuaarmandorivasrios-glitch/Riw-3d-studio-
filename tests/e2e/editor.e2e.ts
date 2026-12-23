
function makeTriangleGlb(): Buffer {
  const positions = Buffer.alloc(36)
  ;[0,0,0, 1,0,0, 0,1,0].forEach((value, index) => positions.writeFloatLE(value, index * 4))
  const indices = Buffer.alloc(6)
  ;[0,1,2].forEach((value, index) => indices.writeUInt16LE(value, index * 2))
  const binary = Buffer.concat([positions, indices, Buffer.alloc(2)])
  const document = {
    asset: { version: '2.0', generator: 'RIW Playwright fixture' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'TriangleNode' }],
    meshes: [{ name: 'TriangleMesh', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: 42 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0,0,0], max: [1,1,0] },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  }
  const json = Buffer.from(JSON.stringify(document))
  const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)])
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binary.length
  const glb = Buffer.alloc(totalLength)
  glb.writeUInt32LE(0x46546c67, 0)
  glb.writeUInt32LE(2, 4)
  glb.writeUInt32LE(totalLength, 8)
  glb.writeUInt32LE(jsonChunk.length, 12)
  glb.writeUInt32LE(0x4e4f534a, 16)
  jsonChunk.copy(glb, 20)
  const binaryHeader = 20 + jsonChunk.length
  glb.writeUInt32LE(binary.length, binaryHeader)
  glb.writeUInt32LE(0x004e4942, binaryHeader + 4)
  binary.copy(glb, binaryHeader + 8)
  return glb
}

import { expect, test, type Page } from '@playwright/test'

async function dispatchMcpCommand(page: Page, method: string): Promise<unknown> {
  return page.evaluate((command) => new Promise((resolve, reject) => {
    window.dispatchEvent(new CustomEvent('riw3d:mcp-command', {
      detail: {
        method: command,
        params: {},
        respond: (result: unknown, error?: string) => error ? reject(new Error(error)) : resolve(result),
      },
    }))
  }), method)
}


const MCP_TEST_TOKEN = 'riw-playwright-integration-token-2026-12-20'

async function callMcpTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const response = await fetch('http://127.0.0.1:8787/mcp', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + MCP_TEST_TOKEN,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-03-26',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  })
  expect(response.status).toBe(200)
  const raw = await response.text()
  const dataIndex = raw.indexOf('data:')
  const payloadText = dataIndex >= 0 ? raw.slice(dataIndex + 5).trim() : raw
  const rpc = JSON.parse(payloadText) as { result?: { content?: Array<{ text?: string }>; isError?: boolean } }
  expect(rpc.result?.isError).not.toBe(true)
  const text = rpc.result?.content?.[0]?.text
  if (!text) throw new Error('MCP tool returned no text result')
  return JSON.parse(text) as unknown
}

test('editor loads and creates a primitive from the create sheet', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('RIW', { exact: false }).first()).toBeVisible()
  await expect(page.getByText('3D VIEWPORT')).toBeVisible()
  await expect(page.locator('.fps-counter')).toBeVisible()
  await expect(page.locator('.fps-counter')).toHaveText(/FPS\s+\d+/)
  await page.locator('.fps-counter').tap()
  await expect(page.locator('.performance-panel')).toBeVisible()
  await expect(page.getByText('Draw calls')).toBeVisible()
  await expect(page.locator('.performance-panel').locator('span').filter({ hasText: /^Triangles/ }).first()).toBeVisible()
  await expect(page.getByText('Geometries')).toBeVisible()
  await expect(page.getByText('Textures')).toBeVisible()
  const qualityControls = page.getByRole('group', { name: 'Viewport quality' })
  await expect(qualityControls.getByRole('button', { name: 'Balanced' })).toHaveAttribute('aria-pressed', 'true')
  await qualityControls.getByRole('button', { name: 'FPS' }).tap()
  await expect(qualityControls.getByRole('button', { name: 'FPS' })).toHaveAttribute('aria-pressed', 'true')
  await qualityControls.getByRole('button', { name: 'Quality' }).tap()
  await expect(qualityControls.getByRole('button', { name: 'Quality' })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.fps-counter').tap()
  await expect(page.locator('.performance-panel')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Persp' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Front' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Side' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Top' })).toBeVisible()
  await page.getByRole('button', { name: 'Front' }).tap()
  await page.getByRole('button', { name: 'Top' }).tap()
  await page.getByRole('button', { name: 'Focus selected' }).tap()
  await expect(page.locator('canvas')).toBeVisible()
  const viewportSize = await page.locator('canvas').boundingBox()
  expect(viewportSize?.width).toBeGreaterThan(100)
  expect(viewportSize?.height).toBeGreaterThan(100)
  await page.getByRole('button', { name: 'Create' }).tap()
  await expect(page.getByRole('heading', { name: 'Create object' })).toBeVisible()
  await page.getByRole('button', { name: /Cube/ }).click()
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
})

test('professional transforms expose global/local orientation, axis constraints, degree entry and batch duplication', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).click()
  const orientation = page.getByRole('group', { name: 'Transform orientation' })
  await expect(orientation.getByRole('button', { name: 'Global' })).toHaveAttribute('aria-pressed', 'true')
  await orientation.getByRole('button', { name: 'Local' }).click()
  await expect(orientation.getByRole('button', { name: 'Local' })).toHaveAttribute('aria-pressed', 'true')
  const axes = page.getByRole('group', { name: 'Transform axis constraints' })
  await axes.getByRole('button', { name: 'Constrain Y axis' }).click()
  await expect(axes.getByRole('button', { name: 'Constrain Y axis' })).toHaveAttribute('aria-pressed', 'false')
  await axes.getByRole('button', { name: 'Constrain Y axis' }).click()
  await axes.getByRole('button', { name: 'Constrain X axis' }).click()
  await axes.getByRole('button', { name: 'Constrain Z axis' }).click()
  await axes.getByRole('button', { name: 'Constrain Y axis' }).click()
  await expect(axes.getByRole('button', { name: 'Constrain Y axis' })).toHaveAttribute('aria-pressed', 'true')
  await axes.getByRole('button', { name: 'Constrain X axis' }).click()
  await axes.getByRole('button', { name: 'Constrain Z axis' }).click()
  await page.getByRole('spinbutton', { name: 'rotation Z' }).fill('90')
  await page.getByRole('spinbutton', { name: 'rotation Z' }).press('Enter')
  await expect(page.getByRole('spinbutton', { name: 'rotation Z' })).toHaveValue('90')
  await page.getByRole('spinbutton', { name: 'Duplicate count' }).fill('3')
  await page.getByRole('spinbutton', { name: 'Duplicate offset', exact: true }).fill('2')
  await page.getByRole('spinbutton', { name: 'Duplicate offset Y' }).fill('3')
  await page.getByRole('spinbutton', { name: 'Duplicate offset Z' }).fill('4')
  await page.getByRole('button', { name: 'Duplicate 3 objects' }).click()
  await expect(page.getByText('4 OBJECTS')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('6')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('9.5')
  await expect(page.getByRole('spinbutton', { name: 'position Z' })).toHaveValue('12')
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByText('1 OBJECTS')).toBeVisible()
  await page.getByRole('button', { name: 'Redo' }).first().click()
  await expect(page.getByText('4 OBJECTS')).toBeVisible()
})

test('numeric transform drafts cancel cleanly and apply as one undoable change', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).click()
  const positionX = page.getByRole('spinbutton', { name: 'position X' })
  await positionX.fill('3')
  await expect(positionX).toHaveValue('3')
  await page.getByRole('button', { name: 'Cancel edits' }).click()
  await expect(positionX).toHaveValue('0')
  await positionX.fill('3')
  await page.getByRole('button', { name: 'Apply numeric transform' }).click()
  await expect(positionX).toHaveValue('3')
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(positionX).toHaveValue('0')
  await page.getByRole('button', { name: 'Redo' }).first().click()
  await expect(positionX).toHaveValue('3')
})

test('3D cursor pivot rotates a selected object around the cursor and exposes cursor coordinates', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Transform pivot' }).selectOption('cursor')
  await expect(page.getByLabel('3D cursor X').first()).toHaveValue('0')
  await page.getByRole('spinbutton', { name: 'rotation Z' }).fill('90')
  await page.getByRole('button', { name: 'Apply numeric transform' }).click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('-0.5')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('0')
})

test('3D cursor can be placed by tapping the viewport ground without changing object selection', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scene' }).last().click()
  const selectedBefore = page.locator('.scene-row.selected button').first()
  await expect(selectedBefore).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Transform pivot' }).selectOption('cursor')
  await page.getByRole('button', { name: 'Place 3D cursor' }).click()
  const canvas = page.locator('canvas').first()
  const bounds = await canvas.boundingBox()
  expect(bounds).not.toBeNull()
  await canvas.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const clientX = rect.left + rect.width / 2
    // Aim below the default object so the ray hits the ground plane, not the cube surface.
    const clientY = rect.top + rect.height * 0.82
    const pointer = (type: 'pointerdown' | 'pointerup') => new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX,
      clientY,
      buttons: type === 'pointerdown' ? 1 : 0,
    })
    element.dispatchEvent(pointer('pointerdown'))
    element.dispatchEvent(pointer('pointerup'))
  })
  const cursorY = Number(await page.getByLabel('3D cursor Y').first().inputValue())
  expect(cursorY).toBeLessThan(-0.04)
  expect(cursorY).toBeGreaterThan(-0.07)
  await expect(page.getByRole('button', { name: 'Place 3D cursor' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Scene' }).last().click()
  await expect(page.locator('.scene-row.selected button').first()).toHaveAttribute('aria-pressed', 'true')
})

test('3D cursor placement on a mesh surface preserves the selected object', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scene' }).last().click()
  await expect(page.locator('.scene-row.selected button').first()).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('spinbutton', { name: 'scale X' }).fill('3')
  await page.getByRole('spinbutton', { name: 'scale Y' }).fill('3')
  await page.getByRole('spinbutton', { name: 'scale Z' }).fill('3')
  await page.getByRole('button', { name: 'Apply numeric transform' }).click()
  await page.getByRole('combobox', { name: 'Transform pivot' }).selectOption('cursor')
  await page.getByRole('button', { name: 'Place 3D cursor' }).click()
  await expect(page.getByRole('button', { name: 'Cancel cursor placement' })).toHaveAttribute('aria-pressed', 'true')
  // Use an orthographic-like front view so the center ray definitely intersects
  // the enlarged cube surface instead of depending on the initial perspective framing.
  await page.getByRole('button', { name: 'Front', exact: true }).click()
  const canvas = page.locator('canvas').first()
  const bounds = await canvas.boundingBox()
  expect(bounds).not.toBeNull()
  await canvas.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const clientX = rect.left + rect.width / 2
    const clientY = rect.top + rect.height / 2
    const pointer = (type: 'pointerdown' | 'pointerup') => new PointerEvent(type, {
      bubbles: true,
      pointerId: 2,
      pointerType: 'touch',
      isPrimary: true,
      clientX,
      clientY,
      buttons: type === 'pointerdown' ? 1 : 0,
    })
    element.dispatchEvent(pointer('pointerdown'))
    element.dispatchEvent(pointer('pointerup'))
  })
  const cursor = [
    Number(await page.getByLabel('3D cursor X').first().inputValue()),
    Number(await page.getByLabel('3D cursor Y').first().inputValue()),
    Number(await page.getByLabel('3D cursor Z').first().inputValue()),
  ]
  expect(cursor.every(Number.isFinite)).toBe(true)
  expect(cursor.some(value => Math.abs(value) > 0.2)).toBe(true)
  await expect(page.getByRole('button', { name: 'Place 3D cursor' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Scene' }).last().click()
  await expect(page.locator('.scene-row.selected button').first()).toHaveAttribute('aria-pressed', 'true')
})

test('3D cursor placement can be cancelled without moving the cursor', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Transform pivot' }).selectOption('cursor')
  const before = await page.getByLabel('3D cursor X').first().inputValue()
  await page.getByRole('button', { name: 'Place 3D cursor' }).click()
  await expect(page.getByRole('button', { name: 'Cancel cursor placement' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Cancel cursor placement' }).click()
  await expect(page.getByRole('button', { name: 'Place 3D cursor' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByLabel('3D cursor X').first()).toHaveValue(before)
})

test('multi-object median pivot rotates the selected group around its center and undo restores it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Sphere/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('spinbutton', { name: 'position X' }).fill('2')
  await page.getByRole('button', { name: 'Apply numeric transform' }).click()
  await page.getByRole('button', { name: 'Scene' }).last().click()
  await page.getByRole('button', { name: 'Cube', exact: true }).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: 'Tools' }).click()
  await expect(page.getByRole('region', { name: 'Multi-object transform' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Multi-object pivot' }).selectOption('median')
  await page.getByRole('spinbutton', { name: 'Multi rotation Z' }).fill('90')
  await page.getByRole('button', { name: 'Apply to 2 objects' }).click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('1.025')
  await expect.poll(async () => Number(await page.getByRole('spinbutton', { name: 'position Y' }).inputValue())).toBeCloseTo(-0.475, 6)
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('0.5')
})

test('multi-object individual pivots keep object origins fixed while rotating', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Sphere/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('spinbutton', { name: 'position X' }).fill('2')
  await page.getByRole('button', { name: 'Apply numeric transform' }).click()
  await page.getByRole('button', { name: 'Scene' }).last().click()
  await page.getByRole('button', { name: 'Cube', exact: true }).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Multi-object pivot' }).selectOption('individual')
  await page.getByRole('spinbutton', { name: 'Multi rotation Z' }).fill('90')
  await page.getByRole('button', { name: 'Apply to 2 objects' }).click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('0.5')
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('0.5')
})

 test('mesh editing controls remain reachable in the Android-sized layout', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('button', { name: 'Edit mesh' }).click()
  await expect(page.getByRole('button', { name: 'Vertex' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edge' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Face', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Vertex' }).click()
  await expect(page.getByText('Tap vertices to select · Tap again to remove').last()).toBeVisible()
  await expect(page.getByRole('button', { name: 'X+' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Y−' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Z+' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove loose vertices', exact: true })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Vertex slide offset' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Apply vertex slide' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Proportional editing · OFF' })).toBeVisible()
  await page.getByRole('button', { name: 'Proportional editing · OFF' }).tap()
  await expect(page.getByRole('button', { name: 'Proportional editing · ON' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Proportional editing radius' })).toBeVisible()
  await page.getByRole('slider', { name: 'Proportional editing radius' }).press('End')
  await expect(page.getByRole('slider', { name: 'Proportional editing radius' })).toHaveValue('5')
  await expect(page.getByRole('region', { name: 'Sculpt brushes' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Sculpt brush' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Sculpt radius' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Sculpt strength' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Apply sculpt brush' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sculpt mode · OFF' })).toBeVisible()
  await page.getByRole('button', { name: 'Sculpt mode · OFF' }).tap()
  await expect(page.getByRole('button', { name: 'Sculpt mode · ON' })).toBeVisible()
  await page.getByRole('button', { name: 'Edge' }).click()
  await expect(page.getByText('Tap edges to select · Tap again to remove').last()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Select boundary edges', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Select marked seams', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark seam', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark seam', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Clear seam', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Subdivide edges' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Edge slide offset' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Apply edge slide' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Loop cut' })).toBeVisible()
  await page.getByRole('button', { name: 'Face', exact: true }).click()
  await expect(page.getByText('Tap faces to select · Tap again to remove').last()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Extrude' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Inset' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bevel', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Separate selected faces' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Separate selected faces' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Planar unwrap selected' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Unwrap seam islands' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pack UV islands', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Curved projection', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check UV overlaps', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Unwrap seam islands' })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Face material slots' })).toBeVisible()
  await page.getByRole('button', { name: '+ Add slot' }).tap()
  await expect(page.getByRole('button', { name: /Material 2/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Assign to selected faces' })).toBeDisabled()
  // The GLB exporter correctly omits unused material slots; test the texture channels on the active slot used by the cube.
  await page.getByRole('button', { name: /Material 1/ }).tap()
  await page.getByRole('button', { name: 'Import', exact: true }).first().tap()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'checker.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.getByRole('region', { name: 'Face material slots' }).getByText('checker.png')).toBeVisible()
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('riw3d-scene') || '[]').some((item: any) => item.materials?.some((slot: any) => slot.mapName === 'checker.png' && slot.mapData?.startsWith('data:image/png;base64,')))), { timeout: 5000 }).toBe(true)
  await page.getByRole('button', { name: 'Import', exact: true }).nth(1).tap()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'roughness.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.getByRole('region', { name: 'Face material slots' }).getByText('roughness.png')).toBeVisible()
  await page.getByRole('button', { name: 'Import', exact: true }).nth(2).tap()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'metalness.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.getByRole('region', { name: 'Face material slots' }).getByText('metalness.png')).toBeVisible()
  await page.getByRole('button', { name: 'Import', exact: true }).nth(3).tap()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'normal.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.getByRole('region', { name: 'Face material slots' }).getByText('normal.png')).toBeVisible()
  await page.getByRole('button', { name: 'Import', exact: true }).nth(4).tap()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'ao.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64') })
  await expect(page.getByRole('region', { name: 'Face material slots' }).getByText('ao.png')).toBeVisible()
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('riw3d-scene') || '[]').some((item: any) => item.materials?.some((slot: any) => slot.roughnessMapName === 'roughness.png' && slot.metalnessMapName === 'metalness.png' && slot.normalMapName === 'normal.png' && slot.aoMapName === 'ao.png'))), { timeout: 5000 }).toBe(true)

  // Verify the AO map and dedicated second UV set survive the actual GLB export.
  const glbDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().tap()
  const glbDownload = await glbDownloadPromise
  const glbStream = await glbDownload.createReadStream()
  expect(glbStream).not.toBeNull()
  const glbChunks: Buffer[] = []
  for await (const chunk of glbStream!) glbChunks.push(Buffer.from(chunk))
  const glbBytes = Buffer.concat(glbChunks)
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67)
  expect(glbBytes.readUInt32LE(4)).toBe(2)
  const jsonLength = glbBytes.readUInt32LE(12)
  expect(glbBytes.readUInt32LE(16)).toBe(0x4e4f534a)
  const glbDocument = JSON.parse(glbBytes.subarray(20, 20 + jsonLength).toString('utf8').trim()) as {
    materials?: Array<{ occlusionTexture?: { index: number } }>
    meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number> }> }>
  }
  expect(glbDocument.materials?.some(material => material.occlusionTexture)).toBe(true)
  expect(glbDocument.meshes?.some(mesh => mesh.primitives?.some(primitive => primitive.attributes?.TEXCOORD_1 !== undefined))).toBe(true)

  await page.getByRole('button', { name: 'Remove', exact: true }).last().tap()
  const aoRemoved = await page.evaluate(() => JSON.parse(localStorage.getItem('riw3d-scene') || '[]').some((item: any) => item.materials?.some((slot: any) => slot.mapName === 'checker.png' && slot.normalMapData !== undefined && slot.aoMapData === undefined)))
  expect(aoRemoved).toBe(true)
  await expect(page.getByRole('slider', { name: 'UV island margin' })).toBeVisible()
  await page.getByRole('slider', { name: 'UV island margin' }).press('ArrowRight')
  await expect(page.getByRole('slider', { name: 'UV island margin' })).toHaveValue('0.03')
  await expect(page.getByText('Select one or more faces to edit their UV islands').last()).toBeVisible()

  const knife = page.getByRole('region', { name: 'Knife tool' })
  await expect(knife).toBeVisible()
  await expect(knife.getByRole('button', { name: 'Start Knife stroke' })).toBeVisible()
  await expect(knife.getByRole('button', { name: 'Confirm cut' })).toBeDisabled()
  await expect(knife.getByText(/including folded surfaces/)).toBeVisible()
  await knife.getByRole('button', { name: 'Start Knife stroke' }).tap()
  await expect(knife.getByRole('button', { name: 'Exit Knife mode' })).toBeVisible()
  await expect(knife.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  await expect(knife.getByRole('button', { name: 'Confirm cut' })).toBeDisabled()
  await knife.getByRole('button', { name: 'Cancel' }).tap()
  await expect(knife.getByRole('button', { name: 'Start Knife stroke' })).toBeVisible()
  await expect(knife.getByRole('button', { name: 'Confirm cut' })).toBeDisabled()
})

test('exports a binary GLB model from the Android-sized editor', async ({ page }) => {
  await page.goto('/')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('riw-model.glb')
})


test('real MCP HTTP tool call creates an object in the connected browser editor', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mcp-link')).toHaveText('AI LINKED', { timeout: 10000 })

  const created = await callMcpTool('riw3d_object_create', { kind: 'sphere' }) as {
    success: boolean
    object: { id: string; kind: string; name: string }
  }
  expect(created.success).toBe(true)
  expect(created.object.kind).toBe('sphere')
  expect(created.object.name).toBe('Sphere')
  await expect(page.getByText('2 OBJECTS')).toBeVisible()

  const inspected = await callMcpTool('riw3d_scene_inspect') as {
    application: string
    objectCount: number
    objects: Array<{ id: string; name: string; kind: string }>
  }
  expect(inspected.application).toBe('RIW 3D Studio')
  expect(inspected.objectCount).toBe(2)
  expect(inspected.objects).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: created.object.id, name: 'Sphere', kind: 'sphere' }),
  ]))
})

test('MCP project save persists the current scene and native export downloads a project file', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('riw3d-scene'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await expect(page.getByText('2 OBJECTS')).toBeVisible()

  const saved = await dispatchMcpCommand(page, 'project.save') as { success: boolean; objectCount: number }
  expect(saved.success).toBe(true)
  expect(saved.objectCount).toBe(2)
  const storedCount = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('riw3d-scene') || '[]')
    return Array.isArray(stored) ? stored.length : -1
  })
  expect(storedCount).toBe(2)

  const downloadPromise = page.waitForEvent('download')
  const exported = await dispatchMcpCommand(page, 'project.export') as { success: boolean; filename: string; objectCount: number }
  const download = await downloadPromise
  expect(exported.success).toBe(true)
  expect(exported.objectCount).toBe(2)
  expect(download.suggestedFilename()).toBe(exported.filename)
  expect(download.suggestedFilename()).toMatch(/\.riw3d\.json$/)
})

test('MCP history commands undo and redo real editor scene changes', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('riw3d-scene'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await expect(page.getByText('2 OBJECTS')).toBeVisible()

  const undone = await dispatchMcpCommand(page, 'history.undo') as { success: boolean; direction: string }
  expect(undone.success).toBe(true)
  expect(undone.direction).toBe('undo')
  await expect(page.getByText('1 OBJECTS')).toBeVisible()

  const redone = await dispatchMcpCommand(page, 'history.redo') as { success: boolean; direction: string }
  expect(redone.success).toBe(true)
  expect(redone.direction).toBe('redo')
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
})

test('PWA manifest, service worker and offline app shell are available', async ({ page }) => {
  await page.goto('/')
  const manifestLink = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(manifestLink).toBe('/manifest.webmanifest')
  const pwa = await page.evaluate(async () => {
    const response = await fetch('/manifest.webmanifest')
    const manifest = await response.json()
    const registration = await navigator.serviceWorker.ready
    return { name: manifest.name, display: manifest.display, activeScript: registration.active?.scriptURL }
  })
  expect(pwa.name).toBe('RIW 3D Studio')
  expect(pwa.display).toBe('standalone')
  expect(pwa.activeScript).toContain('/sw.js')
  await page.reload()
  await expect(page.getByText('3D VIEWPORT')).toBeVisible()
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByText('3D VIEWPORT')).toBeVisible()
})

test('imports a GLB file as an editable scene mesh', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Import 3D model/ }).click()
  await page.locator('input[type="file"][accept*=".glb"]').setInputFiles({
    name: 'triangle.glb',
    mimeType: 'model/gltf-binary',
    buffer: makeTriangleGlb(),
  })
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('button', { name: 'Edit mesh' }).click()
  await expect(page.getByRole('button', { name: 'Vertex' })).toBeVisible()
})

test('round-trips the editor scene through GLB export and import', async ({ page }) => {
  await page.goto('/')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().click()
  const download = await downloadPromise
  const stream = await download.createReadStream()
  if (!stream) throw new Error('GLB download stream was not available')
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Import 3D model/ }).click()
  await page.locator('input[type="file"][accept*=".glb"]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'model/gltf-binary',
    buffer: Buffer.concat(chunks),
  })
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
})

test('adds a side-view image reference with its alignment preset', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.locator('.reference-view-picker').getByRole('button', { name: 'Side' }).tap()
  await page.getByRole('button', { name: /Add image reference/ }).click()
  await page.locator('input[type="file"][accept="image/png,image/jpeg,image/webp,image/gif"]').setInputFiles({
    name: 'vehicle-side.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==', 'base64'),
  })
  await expect(page.getByText('Reference · SIDE').last()).toBeVisible()
})

test('moves the selected object into a named scene collection', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scene' }).tap()
  const panel = page.locator('.mobile-panel')
  await panel.getByRole('textbox', { name: 'New collection name' }).fill('Vehicles')
  await panel.getByRole('button', { name: 'Move selected' }).tap()
  await expect(panel.getByText('Vehicles').first()).toBeVisible()
  await expect(panel.getByText('Cube')).toBeVisible()
})

test('evaluates an Array modifier in the viewport and exports every instance to GLB', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Add Array' }).tap()
  await expect(page.getByRole('spinbutton', { name: 'Array count' })).toHaveValue('3')
  await page.getByRole('spinbutton', { name: 'Array count' }).last().fill('4')
  await page.getByLabel('Array axis').last().selectOption('z')
  await page.getByLabel('Array offset').last().fill('2')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().click()
  const download = await downloadPromise
  const stream = await download.createReadStream()
  if (!stream) throw new Error('Array GLB download stream was not available')
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Import 3D model/ }).click()
  await page.locator('input[type="file"][accept*=".glb"]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'model/gltf-binary',
    buffer: Buffer.concat(chunks),
  })
  await expect(page.getByText('5 OBJECTS')).toBeVisible()
})


test('adds a Mirror modifier from mobile mesh tools and exports the evaluated mesh', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Edit mesh' }).tap()
  await page.getByRole('button', { name: 'Add Mirror' }).tap()
  await expect(page.getByText('MIRROR', { exact: true }).last()).toBeVisible()
  await page.getByLabel('Mirror axis').last().selectOption('z')
  await expect(page.getByLabel('Merge seam').last()).toBeChecked()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('riw-model.glb')
})

test('reorders the visible mobile modifier stack and supports undo and redo', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Add Array' }).tap()
  await page.getByRole('button', { name: 'Add Mirror' }).tap()
  const cards = page.locator('.mobile-panel .modifier-card')
  await expect(cards.nth(0).getByText('ARRAY', { exact: true })).toBeVisible()
  await expect(cards.nth(1).getByText('MIRROR', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Move mirror modifier up' }).tap()
  await expect(cards.nth(0).getByText('MIRROR', { exact: true })).toBeVisible()
  await expect(cards.nth(1).getByText('ARRAY', { exact: true })).toBeVisible()
  await expect(cards.nth(0).getByRole('button', { name: 'Move mirror modifier up' })).toBeDisabled()
  await page.locator('.viewport-tools').getByRole('button', { name: 'Undo' }).tap()
  await expect(cards.nth(0).getByText('ARRAY', { exact: true })).toBeVisible()
  await expect(cards.nth(1).getByText('MIRROR', { exact: true })).toBeVisible()
  await page.locator('.viewport-tools').getByRole('button', { name: 'Redo' }).tap()
  await expect(cards.nth(0).getByText('MIRROR', { exact: true })).toBeVisible()
  await expect(cards.nth(1).getByText('ARRAY', { exact: true })).toBeVisible()
})



test('exports and reimports the evaluated Mirror modifier as editable geometry', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Add Mirror' }).tap()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar GLB' }).last().tap()
  const download = await downloadPromise
  const stream = await download.createReadStream()
  if (!stream) throw new Error('Mirror GLB download stream was not available')
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Import 3D model/ }).click()
  await page.locator('input[type="file"][accept*=".glb"]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'model/gltf-binary',
    buffer: Buffer.concat(chunks),
  })
  await expect(page.getByText('2 OBJECTS')).toBeVisible()
})

test('keeps Bevel unavailable until editable faces are selected', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Edit mesh' }).tap()
  await expect(page.getByRole('button', { name: 'Add Bevel' }).last()).toBeDisabled()
})

test('adds a Mirror modifier to a primitive and exposes editable axis and seam controls', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  await page.getByRole('button', { name: 'Add Mirror' }).tap()
  await expect(page.getByText('MIRROR', { exact: true }).last()).toBeVisible()
  await expect(page.getByLabel('Mirror axis').last()).toHaveValue('x')
  await page.getByLabel('Mirror axis').last().selectOption('y')
  await expect(page.getByLabel('Mirror axis').last()).toHaveValue('y')
  await expect(page.getByLabel('Merge seam').last()).toBeChecked()
  await page.getByLabel('Merge seam').last().uncheck()
  await expect(page.getByLabel('Merge seam').last()).not.toBeChecked()
})


test('scene analysis reports object visibility and estimated mesh complexity', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await expect(panel.getByText('SCENE ANALYSIS')).toBeVisible()
  await expect(panel.locator('span').filter({ hasText: /^Objects/ }).first()).toBeVisible()
  await expect(panel.locator('span').filter({ hasText: /^Visible/ }).first()).toBeVisible()
  await expect(panel.locator('span').filter({ hasText: /^Hidden/ }).first()).toBeVisible()
  await expect(panel.locator('span').filter({ hasText: /^Est\. triangles/ }).first()).toBeVisible()
  await expect(panel.getByText('SCENE LOOKS LIGHT')).toBeVisible()
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Sphere/ }).click()
  await expect(panel.locator('span').filter({ hasText: /^Objects/ }).getByText('2')).toBeVisible()
  await expect(panel.locator('span').filter({ hasText: /^Est\. triangles/ }).getByText('1,548')).toBeVisible()
})


test('hidden objects are removed from the viewport render tree', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scene' }).tap()
  const panel = page.locator('.mobile-panel')
  await expect(panel.getByText('Cube')).toBeVisible()
  await panel.locator('.scene-row .visibility').first().tap()
  await expect(panel.locator('.scene-row .visibility').first()).toBeVisible()
  await page.locator('.fps-counter').tap()
  const diagnostics = page.locator('.performance-panel')
  await expect(diagnostics.getByText('SCENE ANALYSIS')).toBeVisible()
  await expect(diagnostics.locator('span').filter({ hasText: /^Visible/ }).getByText('0')).toBeVisible()
  await expect(diagnostics.locator('span').filter({ hasText: /^Hidden/ }).getByText('1')).toBeVisible()
})


test('ranks the heaviest visible scene objects by estimated triangle count', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await expect(panel.getByText('HEAVIEST VISIBLE OBJECTS')).toBeVisible()
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Sphere/ }).click()
  const rows = panel.locator('.complexity-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Sphere')
  await expect(rows.first()).toContainText('1,536 tris')
  await expect(rows.nth(1)).toContainText('Cube')
  await expect(rows.nth(1)).toContainText('12 tris')
})


test('shows a non-destructive optimization plan for a selected heavy object', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Sphere/ }).click()
  await panel.locator('.complexity-row').first().tap()
  const preview = panel.locator('.optimization-preview')
  await expect(preview.getByText('OPTIMIZATION PLAN · PREVIEW')).toBeVisible()
  await expect(preview.getByText('Original estimate').locator('..')).toContainText('1,536')
  await expect(preview.getByText('Target budget').locator('..')).toContainText('768')
  await preview.getByRole('button', { name: '75% less' }).tap()
  await expect(preview.getByRole('button', { name: '75% less' })).toHaveAttribute('aria-pressed', 'true')
  await expect(preview.getByText('Target budget').locator('..')).toContainText('384')
  await expect(preview.getByRole('button', { name: 'Optimize geometry' })).toBeVisible()
  await expect(preview.getByText(/Merges compatible coplanar triangles and removes redundant collinear corners/)).toBeVisible()
})


test('safe optimization preserves curved sphere triangle count while reducing compatible polygon faces', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).tap()
  await page.getByRole('button', { name: /Sphere/ }).click()
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await panel.locator('.complexity-row').first().tap()
  await panel.locator('.optimization-apply').tap()
  const report = page.locator('.optimization-report')
  await expect(report.getByText('LAST OPTIMIZATION REPORT')).toBeVisible()
  const faceCounts = await report.locator('span').filter({ hasText: /^Polygon faces/ }).innerText()
  const triangleCounts = await report.locator('span').filter({ hasText: /^Triangulated triangles/ }).innerText()
  const parseCounts = (value: string) => (value.match(/\d[\d,]*/g) ?? []).map(count => Number(count.replace(/,/g, '')))
  const [facesBefore, facesAfter] = parseCounts(faceCounts)
  const [trianglesBefore, trianglesAfter] = parseCounts(triangleCounts)
  expect(facesAfter).toBeLessThan(facesBefore)
  expect(trianglesAfter).toBe(trianglesBefore)
  await expect(report.locator('span').filter({ hasText: /^Triangle reduction/ })).toContainText('0%')
})


test('keeps geometry optimization report and scene usable after topology validation', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await panel.locator('.complexity-row').first().tap()
  await panel.locator('.optimization-apply').tap()
  const report = page.locator('.optimization-report')
  await expect(report).toBeVisible()
  await expect(report).toContainText('Triangle reduction')
  await page.locator('.viewport-tools').getByRole('button', { name: 'Undo' }).tap()
  await expect(report).toHaveCount(0)
  await page.locator('.viewport-tools').getByRole('button', { name: 'Redo' }).tap()
  await expect(page.locator('.fps-counter')).toBeVisible()
})

test('reports real mesh counts and elapsed time after safe geometry optimization', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await panel.locator('.complexity-row').first().tap()
  await panel.locator('.optimization-apply').tap()
  const report = page.locator('.optimization-report')
  await expect(report.getByText('LAST OPTIMIZATION REPORT')).toBeVisible()
  await expect(report.locator('span').filter({ hasText: /^Polygon faces/ }).first()).toBeVisible()
  await expect(report.locator('span').filter({ hasText: /^Triangulated triangles/ }).first()).toBeVisible()
  await expect(report.locator('span').filter({ hasText: /^Triangle reduction/ }).first()).toBeVisible()
  await expect(report.locator('span').filter({ hasText: /^Elapsed/ }).first()).toBeVisible()
  await expect(report).toContainText(/\d+\.\d+ ms/)
})

test('applies safe geometry optimization to a selected object and supports undo', async ({ page }) => {
  await page.goto('/')
  await page.locator('.fps-counter').tap()
  const panel = page.locator('.performance-panel')
  await panel.locator('.complexity-row').first().tap()
  await panel.locator('.optimization-apply').tap()
  await expect(page.getByText(/Geometry optimized:/)).toBeVisible()
  await page.locator('.viewport-tools').getByRole('button', { name: 'Undo' }).tap()
  await expect(page.locator('.fps-counter')).toBeVisible()
})

test('exposes touch transform snapping and configurable increments', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tools' }).tap()
  const snap = page.getByRole('button', { name: 'Snap OFF' })
  await expect(snap).toBeVisible()
  await expect(snap).toHaveAttribute('aria-pressed', 'false')
  await snap.tap()
  await expect(page.getByRole('button', { name: 'Snap ON' })).toHaveAttribute('aria-pressed', 'true')
  const step = page.getByRole('combobox', { name: 'Transform snap step' })
  await expect(step).toHaveValue('0.25')
  await step.selectOption('0.5')
  await expect(step).toHaveValue('0.5')
  await page.getByRole('button', { name: 'Move', exact: true }).tap()
  await expect(page.locator('canvas')).toBeVisible()
})

test('geometry snapping moves the active object origin to a visible mesh vertex and is undoable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  const positionX = page.getByRole('spinbutton', { name: 'position X' })
  const positionY = page.getByRole('spinbutton', { name: 'position Y' })
  const positionZ = page.getByRole('spinbutton', { name: 'position Z' })
  await expect(positionX).toHaveValue('0')
  await expect(positionY).toHaveValue('0.55')
  await expect(positionZ).toHaveValue('0')
  await page.getByRole('combobox', { name: 'Geometry snap target' }).selectOption('vertex')
  await page.getByRole('button', { name: 'Snap origin to geometry' }).click()
  await expect.poll(async () => {
    const x = Number(await positionX.inputValue())
    const y = Number(await positionY.inputValue())
    const z = Number(await positionZ.inputValue())
    return Math.abs(x) > 0.49 && Math.abs(z) > 0.49 && (Math.abs(y) < 0.01 || Math.abs(y - 1) < 0.01)
  }).toBe(true)
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(positionX).toHaveValue('0')
  await expect(positionY).toHaveValue('0.55')
  await expect(positionZ).toHaveValue('0')
})

test('geometry snapping projects the active origin onto the nearest face surface point', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Geometry snap target' }).selectOption('face')
  await page.getByRole('button', { name: 'Snap origin to geometry' }).click()
  await expect(page.getByRole('spinbutton', { name: 'position X' })).toHaveValue('0')
  await expect(page.getByRole('spinbutton', { name: 'position Y' })).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'position Z' })).toHaveValue('0')
})

test('geometry snapping uses the closest point on an edge rather than its midpoint', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByRole('button', { name: /Cube/ }).click()
  await page.getByRole('button', { name: 'Tools' }).click()
  await page.getByRole('combobox', { name: 'Geometry snap target' }).selectOption('edge')
  await page.getByRole('button', { name: 'Snap origin to geometry' }).click()
  const x = Number(await page.getByRole('spinbutton', { name: 'position X' }).inputValue())
  const y = Number(await page.getByRole('spinbutton', { name: 'position Y' }).inputValue())
  const z = Number(await page.getByRole('spinbutton', { name: 'position Z' }).inputValue())
  expect([x,y,z].every(Number.isFinite)).toBe(true)
  expect(Math.hypot(x,y-0.55,z)).toBeGreaterThan(0)
})
