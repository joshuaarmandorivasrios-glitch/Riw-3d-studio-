import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import WebSocket from 'ws'

let child: ChildProcess | undefined
let port = 0
const token = 'riw-test-token-with-enough-entropy-for-local-tests'

async function unusedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local test port')
  const selected = address.port
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  return selected
}

async function waitForServer(url: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(url + '/health')
      if (response.ok) return
    } catch {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  throw new Error('MCP test server did not become ready')
}

async function postMcp(url: string, body: unknown, authorization = 'Bearer ' + token): Promise<Response> {
  return fetch(url + '/mcp', {
    method: 'POST',
    headers: {
      authorization,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-03-26',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function parseRpcResponse(raw: string): Record<string, unknown> {
  const data = raw.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n')
  return JSON.parse(data || raw) as Record<string, unknown>
}

describe('RIW 3D Studio MCP HTTP service', () => {
  let baseUrl = ''

  beforeAll(async () => {
    port = await unusedPort()
    baseUrl = 'http://127.0.0.1:' + port
    child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/mcp-server.ts'], {
      cwd: process.cwd(),
      env: { ...process.env, RIW_MCP_HOST: '127.0.0.1', RIW_MCP_PORT: String(port), RIW_MCP_TOKEN: token },
      stdio: 'ignore',
    })
    await waitForServer(baseUrl)
  }, 15000)

  afterAll(async () => {
    if (!child || child.exitCode !== null) return
    child.kill('SIGTERM')
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, 1500)
      child?.once('exit', () => { clearTimeout(timer); resolve() })
    })
  })

  it('rejects requests without a valid Bearer token', async () => {
    const response = await postMcp(baseUrl, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, 'Bearer wrong-token')
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ error: 'Unauthorized' })
  })

  it('rejects malformed JSON without crashing the service', async () => {
    const response = await postMcp(baseUrl, '{')
    expect(response.status).toBe(400)
    expect(await response.json()).toHaveProperty('error')
    const health = await fetch(baseUrl + '/health')
    expect(health.status).toBe(200)
  })

  it('completes MCP initialization and advertises scene, mesh, material, UV, project and history tools', async () => {
    const initialize = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'riw3d-ci-test', version: '1.0.0' },
      },
    })
    expect(initialize.status).toBe(200)
    const initialized = parseRpcResponse(await initialize.text())
    expect(initialized).toMatchObject({ jsonrpc: '2.0', id: 1 })
    expect(initialized.result).toBeTruthy()

    const tools = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    })
    expect(tools.status).toBe(200)
    const listing = parseRpcResponse(await tools.text())
    const result = listing.result as { tools?: Array<{ name: string }> }
    expect(result.tools?.map(tool => tool.name)).toEqual([
      'riw3d_connection_status',
      'riw3d_scene_inspect',
      'riw3d_project_save',
      'riw3d_project_export',
      'riw3d_history_undo',
      'riw3d_history_redo',
      'riw3d_object_create',
      'riw3d_object_rename',
      'riw3d_object_transform',
      'riw3d_object_visibility',
      'riw3d_object_duplicate',
      'riw3d_object_delete',
      'riw3d_material_set',
      'riw3d_mesh_extrude_faces',
      'riw3d_mesh_inset_faces',
      'riw3d_mesh_bevel_faces',
      'riw3d_mesh_move_vertices',
      'riw3d_mesh_dissolve_coplanar_edges',
      'riw3d_mesh_fill_boundary_loop',
      'riw3d_mesh_bridge_boundary_loops',
      'riw3d_mesh_merge_by_distance',
      'riw3d_mesh_subdivide_edges',
      'riw3d_mesh_set_face_uvs',
      'riw3d_mesh_loop_cut',
      'riw3d_mesh_select_edge_loop',
      'riw3d_mesh_select_edge_ring',
      'riw3d_mesh_slide_edges',
    ])
  })

  it('forwards scene inspection requests to the connected editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string }
      if (message.type === 'request' && message.method === 'scene.inspect' && message.id) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { app: 'RIW 3D Studio', objects: 2, selected: 'cube-1', items: [{ id: 'cube-1', name: 'Cube' }] },
        }))
      }
    })
    try {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'riw3d_scene_inspect', arguments: {} },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError).not.toBe(true)
      expect(result.content?.[0]?.text).toContain('"app":"RIW 3D Studio"')
      expect(result.content?.[0]?.text).toContain('"objects":2')
    } finally {
      socket.close()
    }
  })

  it('requires explicit confirmation before exposing object deletion', async () => {
    const response = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'riw3d_object_delete', arguments: { objectId: 'cube-1' } },
    })
    expect(response.status).toBe(200)
    const payload = parseRpcResponse(await response.text())
    const result = payload.result as { isError?: boolean }
    expect(result.isError).toBe(true)
  })

  it('forwards validated object creation to the editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: { kind?: string } }
      if (message.type === 'request' && message.method === 'scene.create' && message.id) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { success: true, object: { id: 'sphere-1', kind: message.params?.kind } },
        }))
      }
    })
    try {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'riw3d_object_create', arguments: { kind: 'sphere' } },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError).not.toBe(true)
      expect(result.content?.[0]?.text).toContain('"kind":"sphere"')
    } finally {
      socket.close()
    }
  })

  it('forwards bounded mesh extrusion parameters to the editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: { faceIndices?: number[]; distance?: number } }
      if (message.type === 'request' && message.method === 'mesh.extrudeFaces' && message.id) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { success: true, faces: message.params?.faceIndices, distance: message.params?.distance },
        }))
      }
    })
    try {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'riw3d_mesh_extrude_faces', arguments: { objectId: 'cube-1', faceIndices: [0], distance: 0.5 } },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError, result.content?.[0]?.text ?? 'MCP extrusion returned no diagnostic content').not.toBe(true)
      expect(result.content?.[0]?.text).toContain('"distance":0.5')
    } finally {
      socket.close()
    }
  })

  it('forwards validated edge slide parameters to the editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: { edgeIndices?: number[]; amount?: number } }
      if (message.type === 'request' && message.method === 'mesh.slideEdges' && message.id) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { success: true, edges: message.params?.edgeIndices, amount: message.params?.amount },
        }))
      }
    })
    try {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: { name: 'riw3d_mesh_slide_edges', arguments: { objectId: 'cube-1', edgeIndices: [1, 4], amount: -0.35 } },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError, result.content?.[0]?.text ?? 'MCP edge slide returned no diagnostic content').not.toBe(true)
      expect(result.content?.[0]?.text).toContain('"amount":-0.35')
      expect(result.content?.[0]?.text).toContain('"edges":[1,4]')
    } finally {
      socket.close()
    }
  })

  it('forwards all boundary topology tools to the editor bridge with validated parameters', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: Record<string, unknown> }
      if (message.type === 'request' && message.id && [
        'mesh.dissolveCoplanarEdges',
        'mesh.fillBoundaryLoop',
        'mesh.bridgeBoundaryLoops',
      ].includes(message.method ?? '')) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { success: true, method: message.method, params: message.params },
        }))
      }
    })
    const operations = [
      { tool: 'riw3d_mesh_dissolve_coplanar_edges', method: 'mesh.dissolveCoplanarEdges', args: { objectId: 'cube-1', edgeIndices: [2], tolerance: 0.00001 } },
      { tool: 'riw3d_mesh_fill_boundary_loop', method: 'mesh.fillBoundaryLoop', args: { objectId: 'cube-1', edgeIndices: [0, 1, 2, 3] } },
      { tool: 'riw3d_mesh_bridge_boundary_loops', method: 'mesh.bridgeBoundaryLoops', args: { objectId: 'cube-1', edgeIndices: [0, 1, 2, 3, 4, 5, 6, 7] } },
    ]
    try {
      for (const [index, operation] of operations.entries()) {
        const response = await postMcp(baseUrl, {
          jsonrpc: '2.0',
          id: 20 + index,
          method: 'tools/call',
          params: { name: operation.tool, arguments: operation.args },
        })
        expect(response.status).toBe(200)
        const payload = parseRpcResponse(await response.text())
        const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
        expect(result.isError, result.content?.[0]?.text ?? operation.tool + ' returned no diagnostic content').not.toBe(true)
        expect(result.content?.[0]?.text).toContain(operation.method)
        expect(result.content?.[0]?.text).toContain('"edgeIndices"')
      }
      const invalid = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 24,
        method: 'tools/call',
        params: { name: 'riw3d_mesh_fill_boundary_loop', arguments: { objectId: 'cube-1', edgeIndices: [0, 1] } },
      })
      const invalidPayload = parseRpcResponse(await invalid.text())
      expect((invalidPayload.result as { isError?: boolean }).isError).toBe(true)
    } finally {
      socket.close()
    }
  })

  it('forwards edge-loop and edge-ring selection seeds to the editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: { edgeIndices?: number[] } }
      if (message.type === 'request' && message.id && (message.method === 'mesh.selectEdgeLoop' || message.method === 'mesh.selectEdgeRing')) {
        socket.send(JSON.stringify({
          type: 'response',
          id: message.id,
          result: { success: true, operation: message.method, selectedEdgeIndices: message.params?.edgeIndices },
        }))
      }
    })
    try {
      for (const [id, name, method] of [
        [14, 'riw3d_mesh_select_edge_loop', 'mesh.selectEdgeLoop'],
        [15, 'riw3d_mesh_select_edge_ring', 'mesh.selectEdgeRing'],
      ] as const) {
        const response = await postMcp(baseUrl, {
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name, arguments: { objectId: 'cube-1', edgeIndices: [1, 4] } },
        })
        expect(response.status).toBe(200)
        const payload = parseRpcResponse(await response.text())
        const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
        expect(result.isError, result.content?.[0]?.text ?? 'MCP edge selection returned no diagnostic content').not.toBe(true)
        expect(result.content?.[0]?.text).toContain('"operation":"' + method + '"')
        expect(result.content?.[0]?.text).toContain('"selectedEdgeIndices":[1,4]')
      }
    } finally {
      socket.close()
    }
  })

  it('rejects empty edge-loop and edge-ring seed lists at the MCP schema boundary', async () => {
    for (const name of ['riw3d_mesh_select_edge_loop', 'riw3d_mesh_select_edge_ring']) {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 16,
        method: 'tools/call',
        params: { name, arguments: { objectId: 'cube-1', edgeIndices: [] } },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { isError?: boolean }
      expect(result.isError).toBe(true)
    }
  })

  it('rejects zero and out-of-range edge slide amounts at the MCP schema boundary', async () => {
    for (const amount of [0, 1.01, -1.01]) {
      const response = await postMcp(baseUrl, {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: { name: 'riw3d_mesh_slide_edges', arguments: { objectId: 'cube-1', edgeIndices: [1], amount } },
      })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      expect((payload.result as { isError?: boolean }).isError).toBe(true)
    }
  })

  it('rejects out-of-range mesh operation parameters at the MCP schema boundary', async () => {
    const response = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'riw3d_mesh_extrude_faces', arguments: { objectId: 'cube-1', faceIndices: [0], distance: 1000 } },
    })
    expect(response.status).toBe(200)
    const payload = parseRpcResponse(await response.text())
    expect((payload.result as { isError?: boolean }).isError).toBe(true)
  })

  it('rejects invalid material values at the MCP schema boundary', async () => {
    const response = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'riw3d_material_set', arguments: { objectId: 'cube-1', roughness: 1.5 } },
    })
    expect(response.status).toBe(200)
    const payload = parseRpcResponse(await response.text())
    expect((payload.result as { isError?: boolean }).isError).toBe(true)
  })

  it('rejects malformed UV coordinates at the MCP schema boundary', async () => {
    const response = await postMcp(baseUrl, {
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'riw3d_mesh_set_face_uvs', arguments: { objectId: 'cube-1', faceIndex: 0, uvs: [[0, 0], [1, 0]] } },
    })
    expect(response.status).toBe(200)
    const payload = parseRpcResponse(await response.text())
    expect((payload.result as { isError?: boolean }).isError).toBe(true)
  })

  it('forwards project save and undo requests to the connected editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string }
      if (message.type !== 'request' || !message.id) return
      if (message.method === 'project.save') socket.send(JSON.stringify({ type: 'response', id: message.id, result: { success: true, storage: 'localStorage', objectCount: 3 } }))
      if (message.method === 'history.undo') socket.send(JSON.stringify({ type: 'response', id: message.id, result: { success: true, direction: 'undo', canRedo: true } }))
    })
    try {
      const saved = await postMcp(baseUrl, {
        jsonrpc: '2.0', id: 10, method: 'tools/call',
        params: { name: 'riw3d_project_save', arguments: {} },
      })
      expect(saved.status).toBe(200)
      const savePayload = parseRpcResponse(await saved.text())
      const saveResult = savePayload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(saveResult.isError).not.toBe(true)
      expect(saveResult.content?.[0]?.text).toContain('"storage":"localStorage"')

      const undone = await postMcp(baseUrl, {
        jsonrpc: '2.0', id: 11, method: 'tools/call',
        params: { name: 'riw3d_history_undo', arguments: {} },
      })
      expect(undone.status).toBe(200)
      const undoPayload = parseRpcResponse(await undone.text())
      const undoResult = undoPayload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(undoResult.isError).not.toBe(true)
      expect(undoResult.content?.[0]?.text).toContain('"direction":"undo"')
    } finally {
      socket.close()
    }
  })

  it('rejects unsupported project export formats at the MCP schema boundary', async () => {
    const response = await postMcp(baseUrl, {
      jsonrpc: '2.0', id: 12, method: 'tools/call',
      params: { name: 'riw3d_project_export', arguments: { format: 'obj' } },
    })
    expect(response.status).toBe(200)
    const payload = parseRpcResponse(await response.text())
    expect((payload.result as { isError?: boolean }).isError).toBe(true)
  })

  it('tracks editor bridge connect and disconnect state', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', reject)
    })
    const connected = await (await fetch(baseUrl + '/health')).json() as { editorConnected: boolean }
    expect(connected.editorConnected).toBe(true)
    socket.close()
    await new Promise<void>(resolve => socket.once('close', () => resolve()))
    let disconnected = false
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const state = await (await fetch(baseUrl + '/health')).json() as { editorConnected: boolean }
      if (!state.editorConnected) {
        disconnected = true
        break
      }
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    expect(disconnected).toBe(true)
  })
  it('forwards bounded merge-by-distance settings to the connected editor bridge', async () => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/bridge')
    await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
    socket.on('message', raw => {
      const message = JSON.parse(raw.toString()) as { type?: string; id?: string; method?: string; params?: { distance?: number } }
      if (message.type === 'request' && message.method === 'mesh.mergeByDistance' && message.id) {
        socket.send(JSON.stringify({ type: 'response', id: message.id, result: { success: true, mergedVertices: 3, distance: message.params?.distance } }))
      }
    })
    try {
      const response = await postMcp(baseUrl, { jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'riw3d_mesh_merge_by_distance', arguments: { objectId: 'cube-1', distance: 0.0025 } } })
      expect(response.status).toBe(200)
      const payload = parseRpcResponse(await response.text())
      const result = payload.result as { content?: Array<{ text?: string }>; isError?: boolean }
      expect(result.isError, result.content?.[0]?.text ?? 'MCP merge-by-distance returned no diagnostic content').not.toBe(true)
      expect(result.content?.[0]?.text).toContain('"mergedVertices":3')
      expect(result.content?.[0]?.text).toContain('"distance":0.0025')
    } finally { socket.close() }
  })

})
